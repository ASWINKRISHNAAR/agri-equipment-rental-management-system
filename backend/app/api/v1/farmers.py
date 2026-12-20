import uuid
from decimal import Decimal
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.common.errors import conflict_error, not_found_error
from app.core.permissions import get_current_user, require_roles
from app.db.session import get_db
from app.models.domain import (
    AuditLog,
    Booking,
    Farmer,
    Field as FieldModel,
    Invoice,
    Payment,
    User,
    Village,
)
from app.schemas.schemas import FarmerCreate, FarmerOut, FieldCreate, FieldOut, VillageOut

router = APIRouter(tags=["farmers"])


class FarmerUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    phone: str | None = Field(default=None, min_length=10, max_length=20)
    village_id: uuid.UUID | None = None
    preferred_language: str | None = Field(default=None, pattern="^(hi|en)$")


class FieldUpdate(BaseModel):
    label: str | None = Field(default=None, min_length=1, max_length=120)
    area_acres: Decimal | None = Field(default=None, gt=0)
    crop: str | None = Field(default=None, max_length=80)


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


@router.patch("/farmers/{farmer_id}", response_model=FarmerOut)
def update_farmer(
    farmer_id: uuid.UUID,
    payload: FarmerUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager")),
):
    farmer = db.scalars(
        select(Farmer).where(Farmer.id == farmer_id).options(selectinload(Farmer.fields))
    ).first()
    if not farmer:
        raise not_found_error("Farmer", str(farmer_id))

    data = payload.model_dump(exclude_unset=True)
    if "phone" in data and data["phone"] and data["phone"] != farmer.phone:
        dup = db.scalars(select(Farmer).where(Farmer.phone == data["phone"])).first()
        if dup:
            raise conflict_error("DUPLICATE_PHONE", f"Farmer with phone {data['phone']} already exists.")
    if "village_id" in data and data["village_id"] and not db.get(Village, data["village_id"]):
        raise not_found_error("Village", str(data["village_id"]))

    for k, v in data.items():
        setattr(farmer, k, v)

    db.add(
        AuditLog(
            actor_id=current_user.id,
            entity="farmer",
            entity_id=str(farmer.id),
            action="UPDATE",
            after_state={k: str(v) if v is not None else None for k, v in data.items()},
        )
    )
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
    field = FieldModel(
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


@router.patch("/fields/{field_id}", response_model=FieldOut)
def update_field(
    field_id: uuid.UUID,
    payload: FieldUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("owner", "manager")),
):
    field = db.get(FieldModel, field_id)
    if not field:
        raise not_found_error("Field", str(field_id))
    data = payload.model_dump(exclude_unset=True)
    for k, v in data.items():
        setattr(field, k, v)
    db.commit()
    db.refresh(field)
    return field


@router.get("/farmers/{farmer_id}/summary")
def farmer_summary(
    farmer_id: uuid.UUID,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    farmer = db.scalars(
        select(Farmer).where(Farmer.id == farmer_id).options(selectinload(Farmer.fields))
    ).first()
    if not farmer:
        raise not_found_error("Farmer", str(farmer_id))

    bookings = db.scalars(
        select(Booking).where(Booking.farmer_id == farmer.id).order_by(Booking.start_at.desc())
    ).all()
    invoices = db.scalars(
        select(Invoice).where(Invoice.farmer_id == farmer.id).order_by(Invoice.issued_at.desc())
    ).all()
    payments = db.scalars(
        select(Payment)
        .join(Invoice, Invoice.id == Payment.invoice_id)
        .where(Invoice.farmer_id == farmer.id)
        .order_by(Payment.received_at.desc())
    ).all()

    total_billed = db.scalar(
        select(func.coalesce(func.sum(Invoice.total_amount), 0)).where(Invoice.farmer_id == farmer.id)
    ) or Decimal("0")
    total_paid = db.scalar(
        select(func.coalesce(func.sum(Invoice.paid_amount), 0)).where(Invoice.farmer_id == farmer.id)
    ) or Decimal("0")

    return {
        "farmer_id": farmer.id,
        "name": farmer.name,
        "phone": farmer.phone,
        "total_billed": total_billed,
        "total_paid": total_paid,
        "outstanding_dues": total_billed - total_paid,
        "bookings": [
            {
                "id": b.id,
                "start_at": b.start_at,
                "end_at": b.end_at,
                "status": b.status,
                "quoted_rate": b.quoted_rate,
                "billing_basis": b.billing_basis,
            }
            for b in bookings
        ],
        "invoices": [
            {
                "id": i.id,
                "invoice_number": i.invoice_number,
                "total_amount": i.total_amount,
                "paid_amount": i.paid_amount,
                "status": i.status,
                "issued_at": i.issued_at,
            }
            for i in invoices
        ],
        "payments": [
            {
                "id": p.id,
                "amount": p.amount,
                "method": p.method,
                "reference": p.reference,
                "received_at": p.received_at,
            }
            for p in payments
        ],
    }
