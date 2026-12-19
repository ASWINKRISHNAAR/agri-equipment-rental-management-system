import uuid
from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.common.errors import not_found_error
from app.core.permissions import get_current_user, require_roles
from app.db.session import get_db
from app.models.domain import Equipment, EquipmentType, Operator, User

router = APIRouter(tags=["fleet"])


@router.get("/equipment-types")
def list_equipment_types(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return db.scalars(select(EquipmentType).order_by(EquipmentType.name)).all()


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
