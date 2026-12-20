import csv
import io
import math
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.common.errors import bad_request_error, conflict_error, not_found_error
from app.core.permissions import get_current_user, require_roles
from app.db.session import get_db
from app.models.domain import (
    AuditLog,
    Booking,
    Enquiry,
    Equipment,
    Farmer,
    FuelLog,
    Invoice,
    MaintenanceRecord,
    Notification,
    Operator,
    OperatorWorkLog,
    PartMovement,
    Refund,
    SparePart,
    SubsidyClaim,
    ToolInspection,
    ToolLoan,
    ToolSettlement,
    User,
    Village,
)
from app.schemas.schemas import (
    FuelLogCreate,
    MaintenanceCompleteRequest,
    MaintenanceCreate,
    MaintenancePartUse,
    SparePartCreate,
    ToolLoanCreate,
    ToolReturnRequest,
)
from app.services.booking_service import ACTIVE_BOOKING_STATUSES

router = APIRouter(tags=["operations"])


@router.get("/tool-loans")
def list_tool_loans(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    loans = db.scalars(select(ToolLoan).order_by(ToolLoan.issued_at.desc())).all()
    result = []
    for loan in loans:
        result.append(
            {
                "id": loan.id,
                "equipment_id": loan.equipment_id,
                "farmer_id": loan.farmer_id,
                "issued_at": loan.issued_at,
                "due_at": loan.due_at,
                "returned_at": loan.returned_at,
                "deposit_amount": loan.deposit_amount,
                "daily_rate": loan.daily_rate,
                "status": loan.status,
                "settlement": {
                    "rental_charge": loan.settlement.rental_charge,
                    "late_fee": loan.settlement.late_fee,
                    "damage_deduction": loan.settlement.damage_deduction,
                    "refund_amount": loan.settlement.refund_amount,
                }
                if loan.settlement
                else None,
            }
        )
    return result


@router.post("/tool-loans", status_code=201)
def issue_tool(
    payload: ToolLoanCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager")),
):
    eq = db.scalars(select(Equipment).where(Equipment.id == payload.equipment_id).with_for_update()).first()
    if not eq:
        raise not_found_error("Equipment", str(payload.equipment_id))
    if eq.status != "AVAILABLE":
        raise conflict_error("TOOL_UNAVAILABLE", f"Tool {eq.asset_code} is currently {eq.status}.")
    eq.status = "ISSUED"
    loan = ToolLoan(**payload.model_dump(), status="ISSUED")
    db.add(loan)
    db.flush()
    db.add(ToolInspection(tool_loan_id=loan.id, stage="ISSUE", condition="GOOD"))
    db.add(
        AuditLog(
            actor_id=current_user.id,
            entity="tool_loan",
            entity_id=str(loan.id),
            action="ISSUE",
            after_state={"equipment": eq.asset_code, "deposit": str(payload.deposit_amount)},
        )
    )
    db.commit()
    db.refresh(loan)
    return loan


@router.post("/tool-loans/{loan_id}/return")
def return_and_settle_tool(
    loan_id: uuid.UUID,
    payload: ToolReturnRequest,
    late_fee_per_day: Decimal = Query(default=Decimal("100.00"), ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager")),
):
    loan = db.scalars(select(ToolLoan).where(ToolLoan.id == loan_id).with_for_update()).first()
    if not loan:
        raise not_found_error("ToolLoan", str(loan_id))
    if loan.status == "SETTLED":
        raise conflict_error("TOOL_ALREADY_SETTLED", "This tool loan has already been returned and settled.")

    if payload.condition == "DAMAGED" and not payload.damage_notes:
        raise bad_request_error("DAMAGE_NOTES_REQUIRED", "Damage notes are required when returning a damaged tool.")

    now = datetime.now(timezone.utc)
    loan.returned_at = now
    loan.status = "SETTLED"

    eq = db.scalars(select(Equipment).where(Equipment.id == loan.equipment_id).with_for_update()).first()
    if eq:
        eq.status = "MAINTENANCE" if payload.condition == "DAMAGED" else "AVAILABLE"

    db.add(
        ToolInspection(
            tool_loan_id=loan.id,
            stage="RETURN",
            condition=payload.condition,
            damage_notes=payload.damage_notes,
        )
    )

    days_used = max(1, math.ceil((now - loan.issued_at).total_seconds() / 86400))
    rental_charge = Decimal(days_used) * loan.daily_rate
    late_days = max(0, math.ceil((now - loan.due_at).total_seconds() / 86400)) if now > loan.due_at else 0
    late_fee = Decimal(late_days) * late_fee_per_day
    total_deduction = rental_charge + late_fee + payload.damage_deduction
    refund_amount = max(Decimal("0.00"), loan.deposit_amount - total_deduction)

    settlement = ToolSettlement(
        tool_loan_id=loan.id,
        rental_charge=rental_charge,
        late_fee=late_fee,
        damage_deduction=payload.damage_deduction,
        refund_amount=refund_amount,
    )
    db.add(settlement)
    if refund_amount > 0:
        db.add(
            Refund(
                source_type="TOOL_DEPOSIT",
                source_id=str(loan.id),
                farmer_id=loan.farmer_id,
                amount=refund_amount,
                method="UPI",
                status="PENDING",
            )
        )
    db.add(
        AuditLog(
            actor_id=current_user.id,
            entity="tool_loan",
            entity_id=str(loan.id),
            action="SETTLE",
            after_state={
                "late_days": late_days,
                "late_fee": str(late_fee),
                "damage_deduction": str(payload.damage_deduction),
                "refund_amount": str(refund_amount),
            },
        )
    )
    db.commit()
    db.refresh(settlement)
    return {
        "loan_id": loan.id,
        "status": loan.status,
        "late_days": late_days,
        "rental_charge": rental_charge,
        "late_fee": late_fee,
        "damage_deduction": payload.damage_deduction,
        "refund_amount": refund_amount,
    }


@router.get("/maintenance")
def list_maintenance(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return db.scalars(select(MaintenanceRecord).order_by(MaintenanceRecord.opened_at.desc())).all()


@router.get("/maintenance/due")
def maintenance_due(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    items = db.scalars(select(Equipment).order_by(Equipment.asset_code)).all()
    due = []
    for eq in items:
        hours_remaining = eq.next_service_hour - eq.hour_meter
        if hours_remaining <= Decimal("25"):
            due.append(
                {
                    "equipment_id": eq.id,
                    "asset_code": eq.asset_code,
                    "name": eq.name,
                    "hour_meter": eq.hour_meter,
                    "next_service_hour": eq.next_service_hour,
                    "hours_remaining": hours_remaining,
                    "urgency": "OVERDUE" if hours_remaining <= 0 else "DUE_SOON",
                }
            )
    return due


@router.post("/maintenance", status_code=201)
def report_maintenance(
    payload: MaintenanceCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager", "operator")),
):
    eq = db.get(Equipment, payload.equipment_id)
    if not eq:
        raise not_found_error("Equipment", str(payload.equipment_id))
    if payload.mark_unavailable:
        eq.status = "MAINTENANCE"
    rec = MaintenanceRecord(
        equipment_id=eq.id,
        service_hour=eq.hour_meter,
        description=payload.description,
        cost=payload.cost,
        mechanic_name=payload.mechanic_name,
        status="OPEN",
    )
    db.add(rec)

    # Notify farmers who have waiting bookings on this machine
    waiting_bookings = db.scalars(
        select(Booking).where(
            Booking.equipment_id == eq.id,
            Booking.status.in_(ACTIVE_BOOKING_STATUSES),
        )
    ).all()
    notified = 0
    for bk in waiting_bookings:
        farmer = db.get(Farmer, bk.farmer_id)
        if farmer:
            db.add(
                Notification(
                    recipient_phone=farmer.phone,
                    channel="IN_APP",
                    message_hi=f"सूचना: मशीन {eq.asset_code} ({eq.name}) में खराबी आई है। हम जल्द ही आपकी बुकिंग का नया समय बताएंगे।",
                    message_en=f"Alert: Machine {eq.asset_code} ({eq.name}) is under maintenance. We will reschedule your booking shortly.",
                    status="SENT",
                )
            )
            notified += 1

    db.add(
        AuditLog(
            actor_id=current_user.id,
            entity="maintenance",
            entity_id=str(eq.id),
            action="REPORT_BREAKDOWN",
            after_state={"description": payload.description, "waiting_farmers_notified": notified},
        )
    )
    db.commit()
    db.refresh(rec)
    return {
        "id": rec.id,
        "equipment_id": rec.equipment_id,
        "description": rec.description,
        "status": rec.status,
        "cost": rec.cost,
        "mechanic_name": rec.mechanic_name,
        "waiting_farmers_notified": notified,
    }


@router.post("/maintenance/{maintenance_id}/complete")
def complete_maintenance(
    maintenance_id: uuid.UUID,
    payload: MaintenanceCompleteRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager")),
):
    rec = db.get(MaintenanceRecord, maintenance_id)
    if not rec:
        raise not_found_error("MaintenanceRecord", str(maintenance_id))
    rec.status = "COMPLETED"
    rec.completed_at = datetime.now(timezone.utc)
    if payload.cost is not None:
        rec.cost = payload.cost

    eq = db.get(Equipment, rec.equipment_id)
    if eq:
        eq.status = "AVAILABLE"
        eq.next_service_hour = eq.hour_meter + payload.next_service_interval_hours

    db.add(
        AuditLog(
            actor_id=current_user.id,
            entity="maintenance",
            entity_id=str(rec.id),
            action="COMPLETE",
            after_state={"cost": str(rec.cost), "equipment_status": "AVAILABLE"},
        )
    )
    db.commit()
    db.refresh(rec)
    return rec


@router.get("/spare-parts")
def list_spare_parts(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    parts = db.scalars(select(SparePart).order_by(SparePart.name)).all()
    return [
        {
            "id": p.id,
            "name": p.name,
            "sku": p.sku,
            "stock_qty": p.stock_qty,
            "reorder_level": p.reorder_level,
            "unit_cost": p.unit_cost,
            "low_stock": p.stock_qty <= p.reorder_level,
        }
        for p in parts
    ]


@router.post("/spare-parts", status_code=201)
def create_spare_part(
    payload: SparePartCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("owner", "manager")),
):
    part = SparePart(**payload.model_dump())
    db.add(part)
    db.commit()
    db.refresh(part)
    return part


@router.post("/maintenance/{maintenance_id}/parts")
def use_spare_part(
    maintenance_id: uuid.UUID,
    payload: MaintenancePartUse,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("owner", "manager")),
):
    rec = db.get(MaintenanceRecord, maintenance_id)
    if not rec:
        raise not_found_error("MaintenanceRecord", str(maintenance_id))
    part = db.scalars(select(SparePart).where(SparePart.id == payload.spare_part_id).with_for_update()).first()
    if not part:
        raise not_found_error("SparePart", str(payload.spare_part_id))
    if part.stock_qty < payload.quantity:
        raise bad_request_error("INSUFFICIENT_STOCK", f"Only {part.stock_qty} units of {part.name} in stock.")

    part.stock_qty -= payload.quantity
    rec.cost += part.unit_cost * Decimal(payload.quantity)
    db.add(PartMovement(spare_part_id=part.id, maintenance_id=rec.id, quantity_delta=-payload.quantity))
    db.commit()
    return {
        "part_id": part.id,
        "remaining_stock": part.stock_qty,
        "low_stock": part.stock_qty <= part.reorder_level,
        "updated_maintenance_cost": rec.cost,
    }


@router.get("/fuel-logs")
def list_fuel_logs(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return db.scalars(select(FuelLog).order_by(FuelLog.filled_at.desc())).all()


@router.post("/fuel-logs", status_code=201)
def create_fuel_log(
    payload: FuelLogCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("owner", "manager", "operator")),
):
    log = FuelLog(**payload.model_dump())
    db.add(log)
    db.commit()
    db.refresh(log)
    return log


@router.get("/notifications")
def list_notifications(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return db.scalars(select(Notification).order_by(Notification.created_at.desc()).limit(50)).all()


@router.patch("/notifications/{notification_id}/status")
def update_notification_status(
    notification_id: uuid.UUID,
    status_value: str = Query(..., pattern="^(QUEUED|SENT|DELIVERED|FAILED)$"),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("owner", "manager")),
):
    note = db.get(Notification, notification_id)
    if not note:
        raise not_found_error("Notification", str(notification_id))
    note.status = status_value
    db.commit()
    db.refresh(note)
    return note


class RefundCompleteRequest(BaseModel):
    method: str = Field(default="UPI", pattern="^(CASH|UPI|BANK)$")
    reference: str | None = Field(default=None, max_length=120)


@router.get("/refunds")
def list_refunds(db: Session = Depends(get_db), _: User = Depends(require_roles("owner", "manager", "finance"))):
    items = db.scalars(select(Refund).order_by(Refund.created_at.desc())).all()
    farmers_map = {f.id: f.name for f in db.scalars(select(Farmer)).all()}
    return [
        {
            "id": r.id,
            "source_type": r.source_type,
            "source_id": r.source_id,
            "farmer_id": r.farmer_id,
            "farmer_name": farmers_map.get(r.farmer_id, "Unknown"),
            "amount": r.amount,
            "method": r.method,
            "reference": r.reference,
            "status": r.status,
            "created_at": r.created_at,
        }
        for r in items
    ]


@router.post("/refunds/{refund_id}/complete")
def complete_refund(
    refund_id: uuid.UUID,
    payload: RefundCompleteRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager", "finance")),
):
    ref = db.scalars(select(Refund).where(Refund.id == refund_id).with_for_update()).first()
    if not ref:
        raise not_found_error("Refund", str(refund_id))
    if ref.status == "COMPLETED":
        raise conflict_error("REFUND_ALREADY_COMPLETED", "This refund has already been processed.")

    ref.method = payload.method
    ref.reference = payload.reference
    ref.status = "COMPLETED"
    ref.processed_by = current_user.id

    if ref.source_type == "BOOKING_ADVANCE":
        try:
            bk = db.get(Booking, uuid.UUID(ref.source_id))
            if bk:
                bk.advance_status = "REFUNDED"
        except ValueError:
            pass

    db.add(
        AuditLog(
            actor_id=current_user.id,
            entity="refund",
            entity_id=str(ref.id),
            action="COMPLETE",
            after_state={"amount": str(ref.amount), "method": ref.method, "reference": ref.reference},
        )
    )
    db.commit()
    db.refresh(ref)
    return ref


@router.get("/reports/revenue")
def revenue_by_period(
    period: str = Query(default="daily", pattern="^(daily|weekly|monthly)$"),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    now = datetime.now(timezone.utc)
    if period == "daily":
        since = now - timedelta(days=1)
    elif period == "weekly":
        since = now - timedelta(days=7)
    else:
        since = now - timedelta(days=30)

    total_invoiced = db.scalar(
        select(func.coalesce(func.sum(Invoice.total_amount), 0)).where(Invoice.issued_at >= since)
    ) or Decimal("0")
    total_collected = db.scalar(
        select(func.coalesce(func.sum(Invoice.paid_amount), 0)).where(Invoice.issued_at >= since)
    ) or Decimal("0")
    fuel_cost = db.scalar(
        select(func.coalesce(func.sum(FuelLog.cost), 0)).where(FuelLog.filled_at >= since)
    ) or Decimal("0")
    maint_cost = db.scalar(
        select(func.coalesce(func.sum(MaintenanceRecord.cost), 0)).where(MaintenanceRecord.opened_at >= since)
    ) or Decimal("0")

    return {
        "period": period,
        "since": since.isoformat(),
        "total_invoiced": total_invoiced,
        "total_collected": total_collected,
        "total_expenses": fuel_cost + maint_cost,
        "net_profit": total_collected - (fuel_cost + maint_cost),
    }


@router.get("/reports/export")
def export_financial_report_csv(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("owner", "manager", "finance")),
):
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Invoice Number", "Status", "Subtotal", "Discount", "Total", "Paid", "Balance", "Issued At"])
    invoices = db.scalars(select(Invoice).order_by(Invoice.issued_at.desc())).all()
    for inv in invoices:
        balance = inv.total_amount - inv.paid_amount
        writer.writerow([
            inv.invoice_number,
            inv.status,
            str(inv.subtotal),
            str(inv.discount_amount),
            str(inv.total_amount),
            str(inv.paid_amount),
            str(balance),
            inv.issued_at.isoformat(),
        ])
    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=dharti_financial_report.csv"},
    )


@router.get("/reports/overview")
def reports_overview(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    total_revenue = db.scalar(select(func.coalesce(func.sum(Invoice.total_amount), 0))) or Decimal("0")
    total_collected = db.scalar(select(func.coalesce(func.sum(Invoice.paid_amount), 0))) or Decimal("0")
    total_fuel_cost = db.scalar(select(func.coalesce(func.sum(FuelLog.cost), 0))) or Decimal("0")
    total_maint_cost = db.scalar(select(func.coalesce(func.sum(MaintenanceRecord.cost), 0))) or Decimal("0")
    total_operator_pay = db.scalar(select(func.coalesce(func.sum(OperatorWorkLog.amount), 0))) or Decimal("0")
    pending_enquiries = db.scalar(select(func.count(Enquiry.id)).where(Enquiry.status == "ENQUIRY")) or 0
    active_bookings = db.scalar(
        select(func.count(Booking.id)).where(Booking.status.in_(ACTIVE_BOOKING_STATUSES))
    ) or 0
    available_equipment = db.scalar(
        select(func.count(Equipment.id)).where(Equipment.status == "AVAILABLE")
    ) or 0
    total_equipment = db.scalar(select(func.count(Equipment.id))) or 0

    village_rows = db.execute(
        select(
            Village.name,
            func.coalesce(func.sum(Invoice.total_amount - Invoice.paid_amount), 0).label("due_amount"),
        )
        .join(Farmer, Farmer.village_id == Village.id)
        .join(Invoice, Invoice.farmer_id == Farmer.id)
        .group_by(Village.name)
    ).all()

    equipments = db.scalars(select(Equipment).order_by(Equipment.asset_code)).all()
    machine_perf = []
    maint_due_count = 0
    for eq in equipments:
        fuel_sum = db.scalar(select(func.coalesce(func.sum(FuelLog.cost), 0)).where(FuelLog.equipment_id == eq.id)) or Decimal("0")
        maint_sum = db.scalar(select(func.coalesce(func.sum(MaintenanceRecord.cost), 0)).where(MaintenanceRecord.equipment_id == eq.id)) or Decimal("0")
        bookings_count = db.scalar(select(func.count(Booking.id)).where(Booking.equipment_id == eq.id)) or 0
        if eq.next_service_hour - eq.hour_meter <= Decimal("25"):
            maint_due_count += 1
        machine_perf.append(
            {
                "asset_code": eq.asset_code,
                "name": eq.name,
                "status": eq.status,
                "hour_meter": eq.hour_meter,
                "bookings_count": bookings_count,
                "fuel_cost": fuel_sum,
                "maintenance_cost": maint_sum,
                "total_cost": fuel_sum + maint_sum,
            }
        )

    op_rows = db.execute(
        select(
            User.name,
            func.coalesce(func.sum(OperatorWorkLog.hours), 0).label("hours"),
            func.coalesce(func.sum(OperatorWorkLog.amount), 0).label("payable"),
        )
        .join(Operator, Operator.user_id == User.id)
        .outerjoin(OperatorWorkLog, OperatorWorkLog.operator_id == Operator.id)
        .group_by(User.name)
    ).all()

    subsidies = db.scalars(select(SubsidyClaim)).all()

    return {
        "total_revenue": total_revenue,
        "total_collected": total_collected,
        "outstanding_dues": total_revenue - total_collected,
        "total_running_cost": total_fuel_cost + total_maint_cost + total_operator_pay,
        "total_fuel_cost": total_fuel_cost,
        "total_maintenance_cost": total_maint_cost,
        "total_operator_pay": total_operator_pay,
        "pending_enquiries": pending_enquiries,
        "active_bookings": active_bookings,
        "available_equipment": available_equipment,
        "total_equipment": total_equipment,
        "maintenance_due_count": maint_due_count,
        "village_dues": [{"village": r.name, "due_amount": r.due_amount} for r in village_rows],
        "machine_performance": machine_perf,
        "operator_payroll": [{"operator": r.name, "hours": r.hours, "payable": r.payable} for r in op_rows],
        "subsidy_claims": [
            {
                "id": s.id,
                "equipment_id": s.equipment_id,
                "claim_percent": s.claim_percent,
                "claim_amount": s.claim_amount,
                "status": s.status,
            }
            for s in subsidies
        ],
    }
