import uuid
from datetime import datetime, timezone
from decimal import Decimal
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.common.errors import conflict_error, not_found_error
from app.core.permissions import get_current_user, require_roles
from app.db.session import get_db
from app.models.domain import AuditLog, Equipment, EquipmentType, Operator, RateCard, User

router = APIRouter(tags=["fleet"])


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
    hour_meter: Decimal = Field(default=Decimal("0.00"), ge=0)
    next_service_hour: Decimal = Field(default=Decimal("250.00"), gt=0)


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

    # Close previous active rate card entry to preserve price history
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


@router.patch("/equipment/{equipment_id}/status")
def update_equipment_status(
    equipment_id: uuid.UUID,
    status_value: str,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("owner", "manager")),
):
    eq = db.get(Equipment, equipment_id)
    if not eq:
        raise not_found_error("Equipment", str(equipment_id))
    eq.status = status_value
    db.commit()
    db.refresh(eq)
    return {"id": eq.id, "asset_code": eq.asset_code, "status": eq.status}


@router.get("/operators")
def list_operators(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    ops = db.scalars(select(Operator).options(selectinload(Operator.user))).all()
    return [
        {
            "id": op.id,
            "user_id": op.user_id,
            "name": op.user.name,
            "phone": op.user.phone,
            "availability_status": op.availability_status,
            "hourly_wage": op.hourly_wage,
        }
        for op in ops
    ]
