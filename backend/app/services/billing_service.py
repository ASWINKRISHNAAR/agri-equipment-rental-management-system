import uuid
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.common.errors import bad_request_error, conflict_error, not_found_error
from app.models.domain import (
    AuditLog,
    Booking,
    Invoice,
    InvoiceLine,
    Job,
    Payment,
)


def _quantize(val: Decimal) -> Decimal:
    return val.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def generate_invoice_from_job(db: Session, *, job_id: uuid.UUID, actor_id: uuid.UUID) -> Invoice:
    job = db.get(Job, job_id)
    if not job:
        raise not_found_error("Job", str(job_id))

    existing = db.scalars(select(Invoice).where(Invoice.job_id == job_id)).first()
    if existing:
        return existing

    booking = db.get(Booking, job.booking_id)
    if not booking:
        raise not_found_error("Booking", str(job.booking_id))
    if booking.status not in ("COMPLETED", "INVOICED"):
        raise bad_request_error("JOB_NOT_COMPLETED", "Job must be completed before invoicing.")

    if booking.billing_basis == "hour":
        if job.start_meter is None or job.end_meter is None:
            raise bad_request_error("MISSING_METER", "Start and end meter readings are required.")
        quantity = _quantize(job.end_meter - job.start_meter)
        if quantity <= 0:
            raise bad_request_error(
                "INVALID_BILLABLE_HOURS",
                "Meter difference must be greater than 0 hours to generate an hourly invoice.",
            )
        unit = "hour"
    elif booking.billing_basis == "acre":
        if job.measured_area_acres is None:
            raise bad_request_error("MISSING_AREA", "Measured area in acres is required.")
        quantity = _quantize(job.measured_area_acres)
        unit = "acre"
    else:
        quantity = Decimal("1.00")
        unit = "day"

    unit_rate = _quantize(booking.quoted_rate)
    subtotal = _quantize(quantity * unit_rate)
    discount_amount = _quantize(subtotal * (booking.group_discount_percent / Decimal("100")))
    total_amount = _quantize(subtotal - discount_amount)

    inv_number = f"INV-{datetime.now(timezone.utc).strftime('%Y%m%d')}-{str(job.id)[:6].upper()}"

    invoice = Invoice(
        invoice_number=inv_number,
        job_id=job.id,
        farmer_id=booking.farmer_id,
        subtotal=subtotal,
        discount_amount=discount_amount,
        total_amount=total_amount,
        paid_amount=Decimal("0.00"),
        status="ISSUED",
    )
    db.add(invoice)
    db.flush()

    db.add(
        InvoiceLine(
            invoice_id=invoice.id,
            description=f"{booking.equipment_type.name} ({quantity} {unit} @ ₹{unit_rate}/{unit})",
            quantity=quantity,
            unit=unit,
            unit_rate=unit_rate,
            line_total=subtotal,
        )
    )
    # Automatically adjust any collected booking advance against the final invoice
    if booking.advance_amount and booking.advance_amount > 0 and booking.advance_status == "COLLECTED":
        applied = _quantize(min(booking.advance_amount, total_amount))
        if applied > 0:
            db.add(
                Payment(
                    invoice_id=invoice.id,
                    amount=applied,
                    method=booking.advance_method or "CASH",
                    reference=f"ADV-ADJ-{str(booking.id)[:8].upper()}",
                    idempotency_key=f"adv-adj-{booking.id}",
                    received_by=actor_id,
                )
            )
            invoice.paid_amount = applied
            invoice.status = "PAID" if applied >= total_amount else "PARTIALLY_PAID"
            booking.advance_status = "ADJUSTED"

    booking.status = "INVOICED"
    db.add(
        AuditLog(
            actor_id=actor_id,
            entity="invoice",
            entity_id=str(invoice.id),
            action="GENERATE",
            after_state={"total_amount": str(total_amount), "invoice_number": inv_number},
        )
    )
    db.commit()
    db.refresh(invoice)
    return invoice


def record_payment(
    db: Session,
    *,
    invoice_id: uuid.UUID,
    amount: Decimal,
    method: str,
    reference: str | None,
    idempotency_key: str | None,
    actor_id: uuid.UUID,
) -> Payment:
    if idempotency_key:
        existing = db.scalars(
            select(Payment).where(Payment.idempotency_key == idempotency_key)
        ).first()
        if existing:
            return existing

    invoice = db.scalars(
        select(Invoice).where(Invoice.id == invoice_id).with_for_update()
    ).first()
    if not invoice:
        raise not_found_error("Invoice", str(invoice_id))

    balance = _quantize(invoice.total_amount - invoice.paid_amount)
    if amount > balance:
        raise conflict_error(
            "PAYMENT_EXCEEDS_BALANCE",
            f"Payment ₹{amount} exceeds remaining balance ₹{balance}.",
            {"balance": str(balance)},
        )

    payment = Payment(
        invoice_id=invoice.id,
        amount=_quantize(amount),
        method=method,
        reference=reference,
        idempotency_key=idempotency_key,
        received_by=actor_id,
    )
    db.add(payment)

    invoice.paid_amount = _quantize(invoice.paid_amount + amount)
    if invoice.paid_amount >= invoice.total_amount:
        invoice.status = "PAID"
    else:
        invoice.status = "PARTIALLY_PAID"

    db.add(
        AuditLog(
            actor_id=actor_id,
            entity="payment",
            entity_id=str(invoice.id),
            action="RECORD_PAYMENT",
            after_state={"amount": str(amount), "method": method, "invoice_status": invoice.status},
        )
    )
    db.commit()
    db.refresh(payment)
    return payment
