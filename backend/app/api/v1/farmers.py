import uuid
from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.common.errors import conflict_error, not_found_error
from app.core.permissions import get_current_user, require_roles
from app.db.session import get_db
from app.models.domain import Farmer, Field, User, Village
from app.schemas.schemas import FarmerCreate, FarmerOut, FieldCreate, FieldOut, VillageOut

router = APIRouter(tags=["farmers"])


@router.get("/villages", response_model=list[VillageOut])
def list_villages(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return db.scalars(select(Village).order_by(Village.name)).all()


@router.get("/farmers", response_model=list[FarmerOut])
def list_farmers(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    stmt = select(Farmer).options(selectinload(Farmer.fields)).order_by(Farmer.name)
    return db.scalars(stmt).all()


@router.post("/farmers", response_model=FarmerOut, status_code=201)
def create_farmer(
    payload: FarmerCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("owner", "manager")),
):
    existing = db.scalars(select(Farmer).where(Farmer.phone == payload.phone)).first()
    if existing:
        raise conflict_error("DUPLICATE_PHONE", f"Farmer with phone {payload.phone} already exists.")
    village = db.get(Village, payload.village_id)
    if not village:
        raise not_found_error("Village", str(payload.village_id))
    farmer = Farmer(**payload.model_dump())
    db.add(farmer)
    db.commit()
    db.refresh(farmer)
    return farmer


@router.post("/farmers/{farmer_id}/fields", response_model=FieldOut, status_code=201)
def add_field(
    farmer_id: uuid.UUID,
    payload: FieldCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("owner", "manager")),
):
    farmer = db.get(Farmer, farmer_id)
    if not farmer:
        raise not_found_error("Farmer", str(farmer_id))
    field = Field(
        farmer_id=farmer_id,
        label=payload.label,
        area_acres=payload.area_acres,
        original_area=payload.original_area or payload.area_acres,
        original_unit=payload.original_unit,
        crop=payload.crop,
    )
    db.add(field)
    db.commit()
    db.refresh(field)
    return field
