import uuid
from datetime import datetime, timezone
from decimal import Decimal
from fastapi import APIRouter, Depends
from fastapi.responses import HTMLResponse
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.common.errors import not_found_error
from app.core.permissions import get_current_user, require_roles
from app.db.session import get_db
from app.models.domain import EquipmentType, Farmer, Invoice, Payment, User
from app.schemas.schemas import InvoiceOut, PaymentCreate, PaymentOut, RateCardUpdate
from app.services.billing_service import generate_invoice_from_job, record_payment

router = APIRouter(prefix="/invoices", tags=["billing"])


@router.get("", response_model=list[InvoiceOut])
def list_invoices(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    stmt = (
        select(Invoice)
        .options(selectinload(Invoice.lines), selectinload(Invoice.payments))
        .order_by(Invoice.issued_at.desc())
    )
    return db.scalars(stmt).all()


@router.get("/ageing")
def dues_ageing(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    now = datetime.now(timezone.utc)
    buckets = {"0_30": Decimal("0"), "31_60": Decimal("0"), "61_90": Decimal("0"), "90_plus": Decimal("0")}
    invoices = db.scalars(select(Invoice).where(Invoice.status != "PAID")).all()
    for inv in invoices:
        balance = inv.total_amount - inv.paid_amount
        if balance <= 0:
            continue
        days = (now - inv.issued_at).days
        if days <= 30:
            buckets["0_30"] += balance
        elif days <= 60:
            buckets["31_60"] += balance
        elif days <= 90:
            buckets["61_90"] += balance
        else:
            buckets["90_plus"] += balance
    return buckets


@router.get("/farmers/{farmer_id}/payments", response_model=list[PaymentOut])
def farmer_payments(farmer_id: uuid.UUID, db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    stmt = (
        select(Payment)
        .join(Invoice, Invoice.id == Payment.invoice_id)
        .where(Invoice.farmer_id == farmer_id)
        .order_by(Payment.received_at.desc())
    )
    return db.scalars(stmt).all()


@router.post("/from-job/{job_id}", response_model=InvoiceOut, status_code=201)
def create_invoice(
    job_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager", "finance")),
):
    return generate_invoice_from_job(db, job_id=job_id, actor_id=current_user.id)


@router.post("/{invoice_id}/payments", response_model=PaymentOut, status_code=201)
def add_payment(
    invoice_id: uuid.UUID,
    payload: PaymentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager", "finance")),
):
    return record_payment(
        db,
        invoice_id=invoice_id,
        amount=payload.amount,
        method=payload.method,
        reference=payload.reference,
        idempotency_key=payload.idempotency_key,
        actor_id=current_user.id,
    )


@router.get("/{invoice_id}/receipt", response_class=HTMLResponse)
def printable_receipt(invoice_id: uuid.UUID, db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    inv = db.scalars(
        select(Invoice)
        .where(Invoice.id == invoice_id)
        .options(selectinload(Invoice.lines), selectinload(Invoice.payments))
    ).first()
    if not inv:
        raise not_found_error("Invoice", str(invoice_id))
    farmer = db.get(Farmer, inv.farmer_id)
    balance = inv.total_amount - inv.paid_amount
    lines_html = "".join(
        f"<tr><td>{l.description}</td><td>{l.quantity} {l.unit}</td><td>₹{l.unit_rate}</td><td>₹{l.line_total}</td></tr>"
        for l in inv.lines
    )
    pays_html = "".join(
        f"<tr><td>{p.received_at.strftime('%d-%m-%Y %H:%M')}</td><td>{p.method}</td><td>{p.reference or '-'}</td><td>₹{p.amount}</td></tr>"
        for p in inv.payments
    )
    html = f"""<!doctype html>
<html><head><meta charset='utf-8'><title>{inv.invoice_number}</title>
<style>body{{font-family:sans-serif;max-width:720px;margin:24px auto;padding:16px}}table{{width:100%;border-collapse:collapse;margin:12px 0}}th,td{{border:1px solid #ddd;padding:8px;text-align:left}}.total{{font-weight:bold}}</style>
</head><body>
<h2>Dharti Agri Rentals — Invoice / Receipt</h2>
<p><strong>Invoice:</strong> {inv.invoice_number} | <strong>Status:</strong> {inv.status}</p>
<p><strong>Farmer:</strong> {farmer.name if farmer else ''} ({farmer.phone if farmer else ''})</p>
<table><tr><th>Description</th><th>Qty</th><th>Rate</th><th>Total</th></tr>{lines_html}</table>
<p>Subtotal: ₹{inv.subtotal} | Discount: ₹{inv.discount_amount} | <strong>Total: ₹{inv.total_amount}</strong></p>
<p>Paid: ₹{inv.paid_amount} | <strong>Balance Due: ₹{balance}</strong></p>
<h3>Payments</h3>
<table><tr><th>Date</th><th>Method</th><th>Ref</th><th>Amount</th></tr>{pays_html or '<tr><td colspan="4">No payments yet</td></tr>'}</table>
<button onclick='window.print()'>Print Receipt</button>
</body></html>"""
    return HTMLResponse(content=html)


@router.patch("/rate-cards/{equipment_type_id}")
def update_rate_card(
    equipment_type_id: uuid.UUID,
    payload: RateCardUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("owner", "manager", "finance")),
):
    eq_type = db.get(EquipmentType, equipment_type_id)
    if not eq_type:
        raise not_found_error("EquipmentType", str(equipment_type_id))
    eq_type.default_rate = payload.default_rate
    db.commit()
    db.refresh(eq_type)
    return {"id": eq_type.id, "name": eq_type.name, "default_rate": eq_type.default_rate, "billing_basis": eq_type.billing_basis}
