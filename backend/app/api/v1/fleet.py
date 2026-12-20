import csv
import io
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.common.errors import bad_request_error, conflict_error, not_found_error
from app.core.permissions import get_current_user, require_roles
from app.core.security import get_password_hash
from app.db.session import get_db
from app.models.domain import (
    AuditLog,
    Booking,
    Equipment,
    EquipmentType,
    Farmer,
    FuelLog,
    Invoice,
    Job,
    MaintenanceRecord,
    Operator,
    OperatorPayment,
    OperatorPaymentAllocation,
    OperatorSkill,
    OperatorWorkLog,
    RateCard,
    Role,
    User,
)

router = APIRouter(tags=["fleet"])

VALID_EQUIPMENT_STATUS_TRANSITIONS: dict[str, set[str]] = {
    "AVAILABLE": {"BOOKED", "WORKING", "ISSUED", "MAINTENANCE", "OUT_OF_SERVICE"},
    "BOOKED": {"AVAILABLE", "WORKING", "MAINTENANCE", "OUT_OF_SERVICE"},
    "WORKING": {"AVAILABLE", "MAINTENANCE", "OUT_OF_SERVICE"},
    "ISSUED": {"AVAILABLE", "MAINTENANCE", "OUT_OF_SERVICE"},
    "MAINTENANCE": {"AVAILABLE", "OUT_OF_SERVICE"},
    "OUT_OF_SERVICE": {"AVAILABLE", "MAINTENANCE"},
}


class EquipmentTypeCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    billing_basis: str = Field(..., pattern="^(hour|acre|day)$")
    default_rate: Decimal = Field(..., gt=0)
    is_small_tool: bool = False


class EquipmentTypeRateUpdate(BaseModel):
    default_rate: Decimal = Field(..., gt=0)
    billing_basis: str | None = Field(default=None, pattern="^(hour|acre|day)$")
    is_group_rate: bool = False


class EquipmentCreate(BaseModel):
    equipment_type_id: uuid.UUID
    asset_code: str = Field(..., min_length=2, max_length=40)
    name: str = Field(..., min_length=2, max_length=120)
    brand: str | None = Field(default=None, max_length=80)
    model_name: str | None = Field(default=None, max_length=80)
    purchase_date: datetime | None = None
    purchase_cost: Decimal | None = Field(default=None, ge=0)
    condition: str = Field(default="GOOD", pattern="^(NEW|GOOD|FAIR|NEEDS_REPAIR)$")
    hour_meter: Decimal = Field(default=Decimal("0.00"), ge=0)
    next_service_hour: Decimal = Field(default=Decimal("250.00"), gt=0)


class EquipmentUpdate(BaseModel):
    asset_code: str | None = Field(default=None, min_length=2, max_length=40)
    name: str | None = Field(default=None, min_length=2, max_length=120)
    brand: str | None = Field(default=None, max_length=80)
    model_name: str | None = Field(default=None, max_length=80)
    purchase_date: datetime | None = None
    purchase_cost: Decimal | None = Field(default=None, ge=0)
    condition: str | None = Field(default=None, pattern="^(NEW|GOOD|FAIR|NEEDS_REPAIR)$")
    hour_meter: Decimal | None = Field(default=None, ge=0)
    next_service_hour: Decimal | None = Field(default=None, gt=0)


@router.get("/equipment-types")
def list_equipment_types(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return db.scalars(select(EquipmentType).order_by(EquipmentType.name)).all()


@router.post("/equipment-types", status_code=201)
def create_equipment_type(
    payload: EquipmentTypeCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager")),
):
    existing = db.scalars(select(EquipmentType).where(EquipmentType.name == payload.name)).first()
    if existing:
        raise conflict_error("DUPLICATE_SERVICE", f"Service '{payload.name}' already exists.")
    eq_type = EquipmentType(**payload.model_dump())
    db.add(eq_type)
    db.flush()
    db.add(
        RateCard(
            equipment_type_id=eq_type.id,
            billing_basis=eq_type.billing_basis,
            rate_amount=eq_type.default_rate,
            is_group_rate=False,
        )
    )
    db.add(
        AuditLog(
            actor_id=current_user.id,
            entity="equipment_type",
            entity_id=str(eq_type.id),
            action="CREATE",
            after_state={"name": eq_type.name, "rate": str(eq_type.default_rate), "basis": eq_type.billing_basis},
        )
    )
    db.commit()
    db.refresh(eq_type)
    return eq_type


@router.patch("/equipment-types/{equipment_type_id}/rate")
def update_equipment_type_rate(
    equipment_type_id: uuid.UUID,
    payload: EquipmentTypeRateUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager", "finance")),
):
    eq_type = db.get(EquipmentType, equipment_type_id)
    if not eq_type:
        raise not_found_error("EquipmentType", str(equipment_type_id))

    now = datetime.now(timezone.utc)
    before = {"default_rate": str(eq_type.default_rate), "billing_basis": eq_type.billing_basis}

    prev_cards = db.scalars(
        select(RateCard).where(
            RateCard.equipment_type_id == eq_type.id,
            RateCard.effective_to.is_(None),
            RateCard.is_group_rate == payload.is_group_rate,
        )
    ).all()
    for card in prev_cards:
        card.effective_to = now

    new_basis = payload.billing_basis or eq_type.billing_basis
    if not payload.is_group_rate:
        eq_type.default_rate = payload.default_rate
        eq_type.billing_basis = new_basis

    new_card = RateCard(
        equipment_type_id=eq_type.id,
        billing_basis=new_basis,
        rate_amount=payload.default_rate,
        effective_from=now,
        is_group_rate=payload.is_group_rate,
    )
    db.add(new_card)
    db.add(
        AuditLog(
            actor_id=current_user.id,
            entity="rate_card",
            entity_id=str(eq_type.id),
            action="UPDATE_RATE",
            before_state=before,
            after_state={"rate_amount": str(payload.default_rate), "billing_basis": new_basis, "is_group_rate": payload.is_group_rate},
        )
    )
    db.commit()
    db.refresh(eq_type)
    return {
        "id": eq_type.id,
        "name": eq_type.name,
        "default_rate": eq_type.default_rate,
        "billing_basis": eq_type.billing_basis,
        "is_group_rate": payload.is_group_rate,
    }


@router.get("/rate-cards")
def list_rate_cards(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    cards = db.scalars(select(RateCard).order_by(RateCard.effective_from.desc())).all()
    types_map = {t.id: t.name for t in db.scalars(select(EquipmentType)).all()}
    return [
        {
            "id": c.id,
            "equipment_type_id": c.equipment_type_id,
            "equipment_type_name": types_map.get(c.equipment_type_id, "Unknown"),
            "billing_basis": c.billing_basis,
            "rate_amount": c.rate_amount,
            "is_group_rate": c.is_group_rate,
            "effective_from": c.effective_from,
            "effective_to": c.effective_to,
        }
        for c in cards
    ]


@router.get("/equipment")
def list_equipment(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    items = db.scalars(
        select(Equipment).options(selectinload(Equipment.equipment_type)).order_by(Equipment.asset_code)
    ).all()
    return [
        {
            "id": e.id,
            "asset_code": e.asset_code,
            "name": e.name,
            "brand": e.brand,
            "model_name": e.model_name,
            "purchase_date": e.purchase_date,
            "purchase_cost": e.purchase_cost,
            "condition": e.condition,
            "status": e.status,
            "hour_meter": e.hour_meter,
            "next_service_hour": e.next_service_hour,
            "equipment_type_id": e.equipment_type_id,
            "equipment_type_name": e.equipment_type.name,
            "billing_basis": e.equipment_type.billing_basis,
            "default_rate": e.equipment_type.default_rate,
            "is_small_tool": e.equipment_type.is_small_tool,
        }
        for e in items
    ]


@router.post("/equipment", status_code=201)
def create_equipment(
    payload: EquipmentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager")),
):
    eq_type = db.get(EquipmentType, payload.equipment_type_id)
    if not eq_type:
        raise not_found_error("EquipmentType", str(payload.equipment_type_id))
    existing = db.scalars(select(Equipment).where(Equipment.asset_code == payload.asset_code)).first()
    if existing:
        raise conflict_error("DUPLICATE_ASSET_CODE", f"Asset code '{payload.asset_code}' already exists.")
    eq = Equipment(**payload.model_dump(), status="AVAILABLE")
    db.add(eq)
    db.flush()
    db.add(
        AuditLog(
            actor_id=current_user.id,
            entity="equipment",
            entity_id=str(eq.id),
            action="CREATE",
            after_state={"asset_code": eq.asset_code, "name": eq.name},
        )
    )
    db.commit()
    db.refresh(eq)
    return eq


@router.patch("/equipment/{equipment_id}")
def update_equipment(
    equipment_id: uuid.UUID,
    payload: EquipmentUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager")),
):
    eq = db.get(Equipment, equipment_id)
    if not eq:
        raise not_found_error("Equipment", str(equipment_id))

    data = payload.model_dump(exclude_unset=True)
    if "asset_code" in data and data["asset_code"] != eq.asset_code:
        existing = db.scalars(select(Equipment).where(Equipment.asset_code == data["asset_code"])).first()
        if existing:
            raise conflict_error("DUPLICATE_ASSET_CODE", f"Asset code '{data['asset_code']}' already exists.")

    if "hour_meter" in data and data["hour_meter"] is not None and data["hour_meter"] < eq.hour_meter:
        raise bad_request_error(
            "INVALID_HOUR_METER",
            f"New hour meter ({data['hour_meter']}h) cannot be lower than current reading ({eq.hour_meter}h).",
        )

    before = {
        "asset_code": eq.asset_code,
        "name": eq.name,
        "hour_meter": str(eq.hour_meter),
        "next_service_hour": str(eq.next_service_hour),
    }
    for k, v in data.items():
        setattr(eq, k, v)

    db.add(
        AuditLog(
            actor_id=current_user.id,
            entity="equipment",
            entity_id=str(eq.id),
            action="UPDATE",
            before_state=before,
            after_state={k: str(v) if v is not None else None for k, v in data.items()},
        )
    )
    db.commit()
    db.refresh(eq)
    return eq


@router.patch("/equipment/{equipment_id}/status")
def update_equipment_status(
    equipment_id: uuid.UUID,
    status_value: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager")),
):
    eq = db.get(Equipment, equipment_id)
    if not eq:
        raise not_found_error("Equipment", str(equipment_id))

    target = status_value.upper()
    if target not in VALID_EQUIPMENT_STATUS_TRANSITIONS:
        raise bad_request_error("INVALID_STATUS", f"Unknown equipment status '{status_value}'.")
    if target != eq.status and target not in VALID_EQUIPMENT_STATUS_TRANSITIONS.get(eq.status, set()):
        raise conflict_error(
            "INVALID_STATUS_TRANSITION",
            f"Cannot transition equipment from {eq.status} to {target}.",
            {"allowed": sorted(VALID_EQUIPMENT_STATUS_TRANSITIONS.get(eq.status, set()))},
        )

    before_status = eq.status
    eq.status = target
    db.add(
        AuditLog(
            actor_id=current_user.id,
            entity="equipment",
            entity_id=str(eq.id),
            action="STATUS_CHANGE",
            before_state={"status": before_status},
            after_state={"status": target},
        )
    )
    db.commit()
    db.refresh(eq)
    return {"id": eq.id, "asset_code": eq.asset_code, "status": eq.status}


@router.get("/equipment/{equipment_id}/summary")
def equipment_summary(
    equipment_id: uuid.UUID,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    eq = db.scalars(
        select(Equipment).where(Equipment.id == equipment_id).options(selectinload(Equipment.equipment_type))
    ).first()
    if not eq:
        raise not_found_error("Equipment", str(equipment_id))

    bookings = db.scalars(
        select(Booking).where(Booking.equipment_id == eq.id).order_by(Booking.start_at.desc())
    ).all()
    farmer_ids = {b.farmer_id for b in bookings}
    farmers_map = {
        f.id: f.name for f in db.scalars(select(Farmer).where(Farmer.id.in_(farmer_ids))).all()
    } if farmer_ids else {}

    total_revenue = db.scalar(
        select(func.coalesce(func.sum(Invoice.total_amount), 0))
        .join(Job, Job.id == Invoice.job_id)
        .join(Booking, Booking.id == Job.booking_id)
        .where(Booking.equipment_id == eq.id)
    ) or Decimal("0")
    total_fuel_cost = db.scalar(
        select(func.coalesce(func.sum(FuelLog.cost), 0)).where(FuelLog.equipment_id == eq.id)
    ) or Decimal("0")
    total_maint_cost = db.scalar(
        select(func.coalesce(func.sum(MaintenanceRecord.cost), 0)).where(MaintenanceRecord.equipment_id == eq.id)
    ) or Decimal("0")

    return {
        "id": eq.id,
        "asset_code": eq.asset_code,
        "name": eq.name,
        "brand": eq.brand,
        "model_name": eq.model_name,
        "condition": eq.condition,
        "purchase_date": eq.purchase_date,
        "purchase_cost": eq.purchase_cost,
        "status": eq.status,
        "hour_meter": eq.hour_meter,
        "next_service_hour": eq.next_service_hour,
        "total_revenue": total_revenue,
        "total_fuel_cost": total_fuel_cost,
        "total_maintenance_cost": total_maint_cost,
        "net_contribution": total_revenue - total_fuel_cost - total_maint_cost,
        "allowed_next_statuses": sorted(VALID_EQUIPMENT_STATUS_TRANSITIONS.get(eq.status, set())),
        "bookings": [
            {
                "id": b.id,
                "farmer_name": farmers_map.get(b.farmer_id, "Unknown"),
                "start_at": b.start_at,
                "end_at": b.end_at,
                "status": b.status,
                "quoted_rate": b.quoted_rate,
                "billing_basis": b.billing_basis,
            }
            for b in bookings
        ],
    }


class OperatorCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    phone: str = Field(..., min_length=10, max_length=20)
    password: str | None = Field(default=None, min_length=8, max_length=100)
    hourly_wage: Decimal = Field(default=Decimal("150.00"), gt=0)
    availability_status: str = Field(default="AVAILABLE", pattern="^(AVAILABLE|ON_JOB|ON_LEAVE|INACTIVE)$")
    assigned_equipment_id: uuid.UUID | None = None


class OperatorUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    phone: str | None = Field(default=None, min_length=10, max_length=20)
    hourly_wage: Decimal | None = Field(default=None, gt=0)
    availability_status: str | None = Field(default=None, pattern="^(AVAILABLE|ON_JOB|ON_LEAVE|INACTIVE)$")
    assigned_equipment_id: uuid.UUID | None = None


@router.get("/operators")
def list_operators(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager", "finance", "operator")),
):
    role_name = current_user.role.name if current_user.role else ""
    ops = db.scalars(select(Operator).options(selectinload(Operator.user))).all()
    if role_name == "operator":
        ops = [op for op in ops if op.user_id == current_user.id]

    eq_map = {e.id: f"{e.asset_code} — {e.name}" for e in db.scalars(select(Equipment)).all()}
    result = []
    for op in ops:
        total_hours = db.scalar(
            select(func.coalesce(func.sum(OperatorWorkLog.hours), 0)).where(OperatorWorkLog.operator_id == op.id)
        ) or Decimal("0")
        gross_payable = db.scalar(
            select(func.coalesce(func.sum(OperatorWorkLog.amount), 0)).where(OperatorWorkLog.operator_id == op.id)
        ) or Decimal("0")
        paid_amount = db.scalar(
            select(func.coalesce(func.sum(OperatorPayment.amount), 0)).where(OperatorPayment.operator_id == op.id)
        ) or Decimal("0")
        pending_amount = max(Decimal("0.00"), gross_payable - paid_amount)
        result.append(
            {
                "id": op.id,
                "user_id": op.user_id,
                "name": op.user.name,
                "phone": op.user.phone,
                "availability_status": op.availability_status,
                "hourly_wage": op.hourly_wage,
                "assigned_equipment_id": op.assigned_equipment_id,
                "assigned_equipment_label": eq_map.get(op.assigned_equipment_id) if op.assigned_equipment_id else None,
                "total_hours": total_hours,
                "salary_paid": paid_amount,
                "salary_pending": pending_amount,
            }
        )
    return result


@router.post("/operators", status_code=201)
def create_operator(
    payload: OperatorCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager")),
):
    existing = db.scalars(select(User).where(User.phone == payload.phone)).first()
    if existing:
        raise conflict_error("DUPLICATE_PHONE", f"User with phone '{payload.phone}' already exists.")
    op_role = db.scalars(select(Role).where(Role.name == "operator")).first()
    if not op_role:
        op_role = Role(name="operator")
        db.add(op_role)
        db.flush()

    if payload.assigned_equipment_id and not db.get(Equipment, payload.assigned_equipment_id):
        raise not_found_error("Equipment", str(payload.assigned_equipment_id))

    temp_password = payload.password or secrets.token_urlsafe(12)
    user = User(
        name=payload.name,
        phone=payload.phone,
        password_hash=get_password_hash(temp_password),
        role_id=op_role.id,
        must_change_password=True,
    )
    db.add(user)
    db.flush()

    op = Operator(
        user_id=user.id,
        hourly_wage=payload.hourly_wage,
        availability_status=payload.availability_status,
        assigned_equipment_id=payload.assigned_equipment_id,
    )
    db.add(op)
    db.flush()
    db.add(
        AuditLog(
            actor_id=current_user.id,
            entity="operator",
            entity_id=str(op.id),
            action="CREATE",
            after_state={"name": user.name, "phone": user.phone, "hourly_wage": str(op.hourly_wage)},
        )
    )
    db.commit()
    db.refresh(op)
    return {
        "id": op.id,
        "user_id": user.id,
        "name": user.name,
        "phone": user.phone,
        "hourly_wage": op.hourly_wage,
        "availability_status": op.availability_status,
        "assigned_equipment_id": op.assigned_equipment_id,
        "temporary_password": temp_password if not payload.password else None,
    }


@router.patch("/operators/{operator_id}")
def update_operator(
    operator_id: uuid.UUID,
    payload: OperatorUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager")),
):
    op = db.scalars(
        select(Operator).where(Operator.id == operator_id).options(selectinload(Operator.user))
    ).first()
    if not op:
        raise not_found_error("Operator", str(operator_id))

    data = payload.model_dump(exclude_unset=True)
    if "phone" in data and data["phone"] and data["phone"] != op.user.phone:
        dup = db.scalars(select(User).where(User.phone == data["phone"])).first()
        if dup:
            raise conflict_error("DUPLICATE_PHONE", f"Phone '{data['phone']}' is already in use.")
        op.user.phone = data["phone"]
    if "name" in data and data["name"]:
        op.user.name = data["name"]
    if "hourly_wage" in data and data["hourly_wage"] is not None:
        op.hourly_wage = data["hourly_wage"]
    if "availability_status" in data and data["availability_status"]:
        op.availability_status = data["availability_status"]
    if "assigned_equipment_id" in data:
        if data["assigned_equipment_id"] is not None and not db.get(Equipment, data["assigned_equipment_id"]):
            raise not_found_error("Equipment", str(data["assigned_equipment_id"]))
        op.assigned_equipment_id = data["assigned_equipment_id"]

    db.add(
        AuditLog(
            actor_id=current_user.id,
            entity="operator",
            entity_id=str(op.id),
            action="UPDATE",
            after_state={k: str(v) if v is not None else None for k, v in data.items()},
        )
    )
    db.commit()
    db.refresh(op)
    return {
        "id": op.id,
        "name": op.user.name,
        "phone": op.user.phone,
        "hourly_wage": op.hourly_wage,
        "availability_status": op.availability_status,
        "assigned_equipment_id": op.assigned_equipment_id,
    }


def _allocate_payment_fifo(db: Session, *, operator_id: uuid.UUID, payment: OperatorPayment, now: datetime) -> int:
    logs = db.scalars(
        select(OperatorWorkLog)
        .where(OperatorWorkLog.operator_id == operator_id)
        .order_by(OperatorWorkLog.created_at.asc(), OperatorWorkLog.id.asc())
        .with_for_update()
    ).all()
    if payment.operator_id != operator_id:
        raise bad_request_error("OPERATOR_MISMATCH", "Payment operator does not match target work logs.")
    left = payment.amount
    touched = 0
    for log in logs:
        if left <= 0:
            break
        allocated = db.scalar(
            select(func.coalesce(func.sum(OperatorPaymentAllocation.amount), 0)).where(
                OperatorPaymentAllocation.work_log_id == log.id
            )
        ) or Decimal("0")
        remaining = max(Decimal("0.00"), log.amount - allocated)
        if remaining <= 0:
            continue
        alloc_amt = min(left, remaining)
        db.add(OperatorPaymentAllocation(payment_id=payment.id, work_log_id=log.id, amount=alloc_amt))
        left -= alloc_amt
        touched += 1
        if allocated + alloc_amt >= log.amount:
            log.paid = True
            log.paid_at = now
    return touched


@router.get("/operators/{operator_id}/work-logs")
def operator_work_logs(
    operator_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    op = db.scalars(
        select(Operator).where(Operator.id == operator_id).options(selectinload(Operator.user))
    ).first()
    if not op:
        raise not_found_error("Operator", str(operator_id))
    role_name = current_user.role.name if current_user.role else ""
    if role_name not in ("owner", "manager", "finance") and op.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"error": {"code": "FORBIDDEN", "message": "You do not have permission to view these work logs."}},
        )

    logs = db.scalars(
        select(OperatorWorkLog)
        .where(OperatorWorkLog.operator_id == op.id)
        .order_by(OperatorWorkLog.created_at.asc(), OperatorWorkLog.id.asc())
    ).all()
    items = []
    for l in logs:
        allocated = db.scalar(
            select(func.coalesce(func.sum(OperatorPaymentAllocation.amount), 0)).where(
                OperatorPaymentAllocation.work_log_id == l.id
            )
        ) or Decimal("0")
        remaining = max(Decimal("0.00"), l.amount - allocated)
        if allocated >= l.amount or l.paid:
            pay_status = "PAID"
        elif allocated > 0:
            pay_status = "PARTIAL"
        else:
            pay_status = "OPEN"
        items.append(
            {
                "id": l.id,
                "job_id": l.job_id,
                "hours": l.hours,
                "pay_rate": l.pay_rate,
                "amount": l.amount,
                "allocated_amount": allocated,
                "remaining_amount": remaining,
                "payment_status": pay_status,
                "paid": l.paid,
                "paid_at": l.paid_at,
            }
        )
    return {"operator_id": op.id, "name": op.user.name, "logs": items}


@router.post("/operators/{operator_id}/pay")
def pay_operator_pending(
    operator_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager", "finance")),
):
    op = db.scalars(select(Operator).where(Operator.id == operator_id).with_for_update()).first()
    if not op:
        raise not_found_error("Operator", str(operator_id))

    gross_payable = db.scalar(
        select(func.coalesce(func.sum(OperatorWorkLog.amount), 0)).where(OperatorWorkLog.operator_id == op.id)
    ) or Decimal("0")
    already_paid = db.scalar(
        select(func.coalesce(func.sum(OperatorPayment.amount), 0)).where(OperatorPayment.operator_id == op.id)
    ) or Decimal("0")
    remaining = max(Decimal("0.00"), gross_payable - already_paid)
    if remaining <= 0:
        return {"operator_id": op.id, "paid_count": 0, "amount_paid": Decimal("0.00")}

    now = datetime.now(timezone.utc)
    payment = OperatorPayment(
        operator_id=op.id,
        amount=remaining,
        payment_method="BANK",
        reference_number=f"SETTLE-{now.strftime('%Y%m%d%H%M%S')}",
        idempotency_key=f"settle-{op.id}-{now.isoformat()}",
        paid_by=current_user.id,
    )
    db.add(payment)
    db.flush()
    touched = _allocate_payment_fifo(db, operator_id=op.id, payment=payment, now=now)

    db.add(
        AuditLog(
            actor_id=current_user.id,
            entity="operator_payment",
            entity_id=str(op.id),
            action="SETTLE_PENDING",
            after_state={"amount_paid": str(remaining), "payment_id": str(payment.id), "logs_allocated": touched},
        )
    )
    db.commit()
    return {"operator_id": op.id, "paid_count": touched, "amount_paid": remaining}


class OperatorSkillCreate(BaseModel):
    equipment_type_id: uuid.UUID
    verified: bool = False


class OperatorPaymentCreate(BaseModel):
    operator_id: uuid.UUID
    amount: Decimal = Field(..., gt=0)
    payment_method: str = Field(default="UPI", pattern="^(CASH|UPI|BANK)$")
    reference_number: str | None = Field(default=None, max_length=120)
    idempotency_key: str | None = Field(default=None, max_length=120)


@router.post("/operators/{operator_id}/skills", status_code=201)
def add_operator_skill(
    operator_id: uuid.UUID,
    payload: OperatorSkillCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager")),
):
    op = db.get(Operator, operator_id)
    if not op:
        raise not_found_error("Operator", str(operator_id))
    eq_type = db.get(EquipmentType, payload.equipment_type_id)
    if not eq_type:
        raise not_found_error("EquipmentType", str(payload.equipment_type_id))

    existing = db.scalars(
        select(OperatorSkill).where(
            OperatorSkill.operator_id == operator_id,
            OperatorSkill.equipment_type_id == payload.equipment_type_id,
        )
    ).first()
    if existing:
        existing.verified = payload.verified
        db.commit()
        db.refresh(existing)
        return {"id": existing.id, "operator_id": operator_id, "equipment_type_name": eq_type.name, "verified": existing.verified}

    skill = OperatorSkill(
        operator_id=operator_id,
        equipment_type_id=payload.equipment_type_id,
        verified=payload.verified,
    )
    db.add(skill)
    db.add(
        AuditLog(
            actor_id=current_user.id,
            entity="operator_skill",
            entity_id=str(operator_id),
            action="ADD_SKILL",
            after_state={"equipment_type": eq_type.name, "verified": payload.verified},
        )
    )
    db.commit()
    db.refresh(skill)
    return {"id": skill.id, "operator_id": operator_id, "equipment_type_name": eq_type.name, "verified": skill.verified}


@router.get("/operators/{operator_id}/payroll")
def operator_payroll_statement(
    operator_id: uuid.UUID,
    period: str = Query(default="all", pattern="^(all|week|month|prev_month)$"),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("owner", "manager", "finance")),
):
    op = db.scalars(
        select(Operator).where(Operator.id == operator_id).options(selectinload(Operator.user))
    ).first()
    if not op:
        raise not_found_error("Operator", str(operator_id))

    now = datetime.now(timezone.utc)
    start_filter = None
    end_filter = None
    if period == "week":
        start_filter = now - timedelta(days=7)
    elif period == "month":
        start_filter = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    elif period == "prev_month":
        this_month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        end_filter = this_month_start
        last_month_end = this_month_start - timedelta(days=1)
        start_filter = last_month_end.replace(day=1, hour=0, minute=0, second=0, microsecond=0)

    log_q = select(func.coalesce(func.sum(OperatorWorkLog.hours), 0)).where(OperatorWorkLog.operator_id == op.id)
    amt_q = select(func.coalesce(func.sum(OperatorWorkLog.amount), 0)).where(OperatorWorkLog.operator_id == op.id)
    pay_sum_q = select(func.coalesce(func.sum(OperatorPayment.amount), 0)).where(OperatorPayment.operator_id == op.id)
    pay_list_q = select(OperatorPayment).where(OperatorPayment.operator_id == op.id)

    if start_filter is not None:
        log_q = log_q.where(OperatorWorkLog.created_at >= start_filter)
        amt_q = amt_q.where(OperatorWorkLog.created_at >= start_filter)
        pay_sum_q = pay_sum_q.where(OperatorPayment.payment_date >= start_filter)
        pay_list_q = pay_list_q.where(OperatorPayment.payment_date >= start_filter)
    if end_filter is not None:
        log_q = log_q.where(OperatorWorkLog.created_at < end_filter)
        amt_q = amt_q.where(OperatorWorkLog.created_at < end_filter)
        pay_sum_q = pay_sum_q.where(OperatorPayment.payment_date < end_filter)
        pay_list_q = pay_list_q.where(OperatorPayment.payment_date < end_filter)

    total_hours = db.scalar(log_q) or Decimal("0")
    gross_payable = db.scalar(amt_q) or Decimal("0")
    payments_total = db.scalar(pay_sum_q) or Decimal("0")
    payments = db.scalars(pay_list_q.order_by(OperatorPayment.payment_date.desc())).all()
    skills = db.scalars(select(OperatorSkill).where(OperatorSkill.operator_id == op.id)).all()
    types_map = {t.id: t.name for t in db.scalars(select(EquipmentType)).all()}

    return {
        "operator_id": op.id,
        "name": op.user.name,
        "phone": op.user.phone,
        "period": period,
        "hourly_wage": op.hourly_wage,
        "total_hours": total_hours,
        "gross_payable": gross_payable,
        "already_paid": payments_total,
        "remaining_salary": max(Decimal("0.00"), gross_payable - payments_total),
        "skills": [
            {
                "id": s.id,
                "equipment_type_id": s.equipment_type_id,
                "equipment_type_name": types_map.get(s.equipment_type_id, "Unknown"),
                "verified": s.verified,
            }
            for s in skills
        ],
        "payments": [
            {
                "id": p.id,
                "amount": p.amount,
                "payment_method": p.payment_method,
                "reference_number": p.reference_number,
                "payment_date": p.payment_date,
            }
            for p in payments
        ],
    }


@router.get("/operators/{operator_id}/payroll/csv")
def export_operator_payroll_csv(
    operator_id: uuid.UUID,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("owner", "manager", "finance")),
):
    op = db.scalars(
        select(Operator).where(Operator.id == operator_id).options(selectinload(Operator.user))
    ).first()
    if not op:
        raise not_found_error("Operator", str(operator_id))

    logs = db.scalars(
        select(OperatorWorkLog)
        .where(OperatorWorkLog.operator_id == op.id)
        .order_by(OperatorWorkLog.created_at.asc(), OperatorWorkLog.id.asc())
    ).all()

    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["Operator", "Job ID", "Hours", "Pay Rate", "Amount", "Allocated", "Remaining", "Status"])
    for l in logs:
        allocated = db.scalar(
            select(func.coalesce(func.sum(OperatorPaymentAllocation.amount), 0)).where(
                OperatorPaymentAllocation.work_log_id == l.id
            )
        ) or Decimal("0")
        remaining = max(Decimal("0.00"), l.amount - allocated)
        pay_status = "PAID" if (allocated >= l.amount or l.paid) else ("PARTIAL" if allocated > 0 else "OPEN")
        writer.writerow([op.user.name, str(l.job_id), str(l.hours), str(l.pay_rate), str(l.amount), str(allocated), str(remaining), pay_status])
    out.seek(0)
    return StreamingResponse(
        iter([out.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=payroll_{op.user.name.replace(' ', '_')}.csv"},
    )


@router.post("/operator-payments", status_code=201)
def record_operator_payment(
    payload: OperatorPaymentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager", "finance")),
):
    if payload.idempotency_key:
        existing = db.scalars(
            select(OperatorPayment).where(OperatorPayment.idempotency_key == payload.idempotency_key)
        ).first()
        if existing:
            if (
                existing.operator_id != payload.operator_id
                or existing.amount != payload.amount
                or existing.payment_method != payload.payment_method
                or (existing.reference_number or None) != (payload.reference_number or None)
            ):
                raise conflict_error(
                    "IDEMPOTENCY_KEY_REUSED",
                    "Idempotency key was already used for a different payment request.",
                )
            return existing

    op = db.scalars(select(Operator).where(Operator.id == payload.operator_id).with_for_update()).first()
    if not op:
        raise not_found_error("Operator", str(payload.operator_id))

    gross_payable = db.scalar(
        select(func.coalesce(func.sum(OperatorWorkLog.amount), 0)).where(OperatorWorkLog.operator_id == op.id)
    ) or Decimal("0")
    already_paid = db.scalar(
        select(func.coalesce(func.sum(OperatorPayment.amount), 0)).where(OperatorPayment.operator_id == op.id)
    ) or Decimal("0")
    remaining = max(Decimal("0.00"), gross_payable - already_paid)
    if payload.amount > remaining:
        raise conflict_error(
            "SALARY_EXCEEDS_DUE",
            f"Payment ₹{payload.amount} exceeds remaining payable salary ₹{remaining}.",
            {"remaining_salary": str(remaining)},
        )

    payment = OperatorPayment(
        operator_id=op.id,
        amount=payload.amount,
        payment_method=payload.payment_method,
        reference_number=payload.reference_number,
        idempotency_key=payload.idempotency_key,
        paid_by=current_user.id,
    )
    db.add(payment)
    db.flush()
    touched = _allocate_payment_fifo(db, operator_id=op.id, payment=payment, now=datetime.now(timezone.utc))
    db.add(
        AuditLog(
            actor_id=current_user.id,
            entity="operator_payment",
            entity_id=str(op.id),
            action="RECORD_SALARY_PAYMENT",
            after_state={"amount": str(payload.amount), "method": payload.payment_method, "logs_allocated": touched},
        )
    )
    db.commit()
    db.refresh(payment)
    return payment
