import math
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.common.errors import not_found_error
from app.core.permissions import get_current_user, require_roles
from app.db.session import get_db
from app.models.domain import (
    Booking,
    Enquiry,
    Equipment,
    Farmer,
    FuelLog,
    Invoice,
    MaintenanceRecord,
    Notification,
    SubsidyClaim,
    ToolInspection,
    ToolLoan,
    ToolSettlement,
    User,
    Village,
)
from app.schemas.schemas import MaintenanceCreate, ToolLoanCreate, ToolReturnRequest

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
    _: User = Depends(require_roles("owner", "manager")),
):
    eq = db.get(Equipment, payload.equipment_id)
    if not eq:
        raise not_found_error("Equipment", str(payload.equipment_id))
    eq.status = "ISSUED"
    loan = ToolLoan(**payload.model_dump(), status="ISSUED")
    db.add(loan)
    db.flush()
    db.add(ToolInspection(tool_loan_id=loan.id, stage="ISSUE", condition="GOOD"))
    db.commit()
    db.refresh(loan)
    return loan


@router.post("/tool-loans/{loan_id}/return")
def return_and_settle_tool(
    loan_id: uuid.UUID,
    payload: ToolReturnRequest,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("owner", "manager")),
):
    loan = db.get(ToolLoan, loan_id)
    if not loan:
        raise not_found_error("ToolLoan", str(loan_id))
    now = datetime.now(timezone.utc)
    loan.returned_at = now
    loan.status = "SETTLED"

    eq = db.get(Equipment, loan.equipment_id)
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
    late_fee = Decimal(late_days) * Decimal("100.00")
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


@router.post("/maintenance", status_code=201)
def report_maintenance(
    payload: MaintenanceCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("owner", "manager", "operator")),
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
        status="OPEN",
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return rec


@router.get("/notifications")
def list_notifications(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return db.scalars(select(Notification).order_by(Notification.created_at.desc()).limit(50)).all()


@router.get("/reports/overview")
def reports_overview(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    total_revenue = db.scalar(select(func.coalesce(func.sum(Invoice.total_amount), 0))) or Decimal("0")
    total_collected = db.scalar(select(func.coalesce(func.sum(Invoice.paid_amount), 0))) or Decimal("0")
    total_fuel_cost = db.scalar(select(func.coalesce(func.sum(FuelLog.cost), 0))) or Decimal("0")
    total_maint_cost = db.scalar(select(func.coalesce(func.sum(MaintenanceRecord.cost), 0))) or Decimal("0")
    pending_enquiries = db.scalar(select(func.count(Enquiry.id)).where(Enquiry.status == "ENQUIRY")) or 0
    active_bookings = db.scalar(
        select(func.count(Booking.id)).where(Booking.status.in_(("CONFIRMED", "ASSIGNED", "IN_PROGRESS")))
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

    subsidies = db.scalars(select(SubsidyClaim)).all()

    return {
        "total_revenue": total_revenue,
        "total_collected": total_collected,
        "outstanding_dues": total_revenue - total_collected,
        "total_running_cost": total_fuel_cost + total_maint_cost,
        "pending_enquiries": pending_enquiries,
        "active_bookings": active_bookings,
        "available_equipment": available_equipment,
        "total_equipment": total_equipment,
        "village_dues": [{"village": r.name, "due_amount": r.due_amount} for r in village_rows],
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
