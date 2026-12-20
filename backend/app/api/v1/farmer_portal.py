import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.common.errors import bad_request_error, conflict_error, not_found_error
from app.core.config import get_settings
from app.core.permissions import get_current_user, require_roles
from app.core.security import create_access_token, create_refresh_token, get_password_hash
from app.db.session import get_db
from app.models.domain import (
    Booking,
    Complaint,
    EquipmentType,
    Farmer,
    Field as FieldModel,
    Invoice,
    Job,
    JobFeedback,
    Notification,
    Refund,
    Role,
    User,
    Village,
)
from app.schemas.schemas import TokenResponse
from app.services.booking_service import create_booking

router = APIRouter(prefix="/farmer-portal", tags=["farmer-portal"])


class FarmerRegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    phone: str = Field(..., min_length=10, max_length=20)
    password: str = Field(..., min_length=6, max_length=100)
    village_id: uuid.UUID
    preferred_language: str = Field(default="hi", pattern="^(hi|en)$")


class FarmerBookingRequest(BaseModel):
    field_id: uuid.UUID
    equipment_type_id: uuid.UUID
    start_at: datetime
    end_at: datetime
    advance_amount: Decimal = Field(default=Decimal("0.00"), ge=0)
    advance_method: str | None = Field(default=None, pattern="^(CASH|UPI|CREDIT)$")


class FarmerFieldCreate(BaseModel):
    label: str = Field(..., min_length=1, max_length=120)
    area_acres: Decimal = Field(..., gt=0)
    crop: str | None = Field(default=None, max_length=80)


class ComplaintCreate(BaseModel):
    booking_id: uuid.UUID | None = None
    category: str = Field(default="OTHER", max_length=40)
    description: str = Field(..., min_length=5, max_length=1000)


class ComplaintUpdate(BaseModel):
    status: str = Field(..., pattern="^(SUBMITTED|UNDER_REVIEW|IN_PROGRESS|RESOLVED|REJECTED|REOPENED)$")
    staff_response: str | None = Field(default=None, max_length=1000)


class FeedbackCreate(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    comment: str | None = Field(default=None, max_length=500)


class FarmerProfileUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    village_id: uuid.UUID | None = None
    preferred_language: str | None = Field(default=None, pattern="^(hi|en)$")


class FarmerRefundRequest(BaseModel):
    source_type: str = Field(..., pattern="^(BOOKING_ADVANCE|TOOL_DEPOSIT|BILLING_CORRECTION|DUPLICATE_PAYMENT)$")
    source_id: str = Field(..., min_length=1, max_length=60)
    amount: Decimal = Field(..., gt=0)
    method: str = Field(default="UPI", pattern="^(CASH|UPI|BANK)$")


class OtpSendRequest(BaseModel):
    phone: str = Field(..., min_length=10, max_length=20)


class OtpVerifyRequest(BaseModel):
    phone: str = Field(..., min_length=10, max_length=20)
    otp: str = Field(..., min_length=4, max_length=8)


_DEV_OTP_STORE: dict[str, dict] = {}
ALLOWED_IMAGE_TYPES = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
MAX_UPLOAD_BYTES = 5 * 1024 * 1024


def _is_valid_image_bytes(data: bytes, content_type: str) -> bool:
    if content_type == "image/jpeg":
        return data.startswith(b"\xff\xd8\xff")
    if content_type == "image/png":
        return data.startswith(b"\x89PNG\r\n\x1a\n")
    if content_type == "image/webp":
        return len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    return False


def _get_farmer_for_user(db: Session, current_user: User) -> Farmer:
    farmer = db.scalars(
        select(Farmer).where(Farmer.user_id == current_user.id).options(selectinload(Farmer.fields))
    ).first()
    if not farmer:
        farmer = db.scalars(
            select(Farmer).where(Farmer.phone == current_user.phone).options(selectinload(Farmer.fields))
        ).first()
        if farmer and farmer.user_id is None:
            farmer.user_id = current_user.id
            db.commit()
            db.refresh(farmer)
    if not farmer:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "FARMER_PROFILE_MISSING", "message": "No farmer profile linked to this account."}},
        )
    return farmer


@router.get("/villages")
def public_villages(db: Session = Depends(get_db)):
    return db.scalars(select(Village).order_by(Village.name)).all()


@router.post("/register", response_model=TokenResponse, status_code=201)
def register_farmer(payload: FarmerRegisterRequest, db: Session = Depends(get_db)):
    if db.scalars(select(User).where(User.phone == payload.phone)).first():
        raise conflict_error("DUPLICATE_PHONE", "An account with this mobile number already exists.")
    if not db.get(Village, payload.village_id):
        raise not_found_error("Village", str(payload.village_id))

    farmer_role = db.scalars(select(Role).where(Role.name == "farmer")).first()
    if not farmer_role:
        farmer_role = Role(name="farmer")
        db.add(farmer_role)
        db.flush()

    user = User(
        name=payload.name,
        phone=payload.phone,
        password_hash=get_password_hash(payload.password),
        role_id=farmer_role.id,
        must_change_password=False,
    )
    db.add(user)
    db.flush()

    existing_farmer = db.scalars(select(Farmer).where(Farmer.phone == payload.phone)).first()
    if existing_farmer:
        if existing_farmer.user_id is not None:
            raise conflict_error(
                "FARMER_ALREADY_LINKED",
                "This farmer record is already linked to another login account.",
            )
        existing_farmer.user_id = user.id
    else:
        db.add(
            Farmer(
                user_id=user.id,
                name=payload.name,
                phone=payload.phone,
                village_id=payload.village_id,
                preferred_language=payload.preferred_language,
            )
        )
    db.commit()
    return TokenResponse(
        access_token=create_access_token(str(user.id), "farmer"),
        refresh_token=create_refresh_token(str(user.id), "farmer"),
        role="farmer",
        user_name=user.name,
        user_id=user.id,
        must_change_password=False,
    )


@router.get("/dashboard")
def farmer_dashboard(db: Session = Depends(get_db), current_user: User = Depends(require_roles("farmer"))):
    farmer = _get_farmer_for_user(db, current_user)
    bookings = db.scalars(select(Booking).where(Booking.farmer_id == farmer.id).order_by(Booking.start_at.desc())).all()
    invoices = db.scalars(select(Invoice).where(Invoice.farmer_id == farmer.id).order_by(Invoice.issued_at.desc())).all()
    refunds = db.scalars(select(Refund).where(Refund.farmer_id == farmer.id).order_by(Refund.created_at.desc())).all()
    complaints = db.scalars(select(Complaint).where(Complaint.farmer_id == farmer.id).order_by(Complaint.created_at.desc())).all()
    notifications = db.scalars(
        select(Notification).where(Notification.recipient_phone == farmer.phone).order_by(Notification.created_at.desc()).limit(20)
    ).all()
    eq_types = db.scalars(select(EquipmentType).order_by(EquipmentType.name)).all()
    type_map = {t.id: t.name for t in eq_types}

    total_billed = db.scalar(select(func.coalesce(func.sum(Invoice.total_amount), 0)).where(Invoice.farmer_id == farmer.id)) or Decimal("0")
    total_paid = db.scalar(select(func.coalesce(func.sum(Invoice.paid_amount), 0)).where(Invoice.farmer_id == farmer.id)) or Decimal("0")
    pending_refunds = db.scalar(
        select(func.coalesce(func.sum(Refund.amount), 0)).where(Refund.farmer_id == farmer.id, Refund.status == "PENDING")
    ) or Decimal("0")

    job_map = {j.booking_id: j for j in db.scalars(select(Job).where(Job.booking_id.in_([b.id for b in bookings]))).all()} if bookings else {}
    fb_map = {f.booking_id: f.rating for f in db.scalars(select(JobFeedback).where(JobFeedback.farmer_id == farmer.id)).all()}

    return {
        "farmer": {
            "id": farmer.id,
            "name": farmer.name,
            "phone": farmer.phone,
            "fields": [
                {"id": fl.id, "label": fl.label, "area_acres": fl.area_acres, "crop": fl.crop}
                for fl in farmer.fields
            ],
        },
        "summary": {
            "total_bookings": len(bookings),
            "pending_dues": max(Decimal("0.00"), total_billed - total_paid),
            "pending_refunds": pending_refunds,
            "open_complaints": sum(1 for c in complaints if c.status not in ("RESOLVED", "REJECTED")),
        },
        "equipment_types": eq_types,
        "bookings": [
            {
                "id": b.id,
                "equipment_type_name": type_map.get(b.equipment_type_id, "Equipment"),
                "start_at": b.start_at,
                "end_at": b.end_at,
                "status": b.status,
                "queue_position": b.queue_position,
                "quoted_rate": b.quoted_rate,
                "billing_basis": b.billing_basis,
                "advance_amount": b.advance_amount,
                "advance_status": b.advance_status,
                "has_job": b.id in job_map,
                "farmer_confirmed": bool(job_map[b.id].farmer_confirmed_at) if b.id in job_map else False,
                "rating": fb_map.get(b.id),
            }
            for b in bookings
        ],
        "invoices": invoices,
        "refunds": refunds,
        "complaints": complaints,
        "notifications": notifications,
    }


@router.post("/fields", status_code=201)
def add_my_field(
    payload: FarmerFieldCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("farmer")),
):
    farmer = _get_farmer_for_user(db, current_user)
    fl = FieldModel(
        farmer_id=farmer.id,
        label=payload.label,
        area_acres=payload.area_acres,
        original_area=payload.area_acres,
        original_unit="acre",
        crop=payload.crop,
    )
    db.add(fl)
    db.commit()
    db.refresh(fl)
    return fl


@router.post("/bookings", status_code=201)
def request_booking(
    payload: FarmerBookingRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("farmer")),
):
    farmer = _get_farmer_for_user(db, current_user)
    if payload.end_at <= payload.start_at:
        raise bad_request_error("INVALID_WINDOW", "End time must be after start time.")
    # Do not mark advance as COLLECTED from an unverified farmer-portal submission.
    # Staff/payment gateway must verify and record the payment first.
    note = "Online farmer portal booking"
    if payload.advance_amount and payload.advance_amount > 0:
        note = f"Online farmer portal booking (Requested advance: ₹{payload.advance_amount})"
    return create_booking(
        db,
        farmer_id=farmer.id,
        field_id=payload.field_id,
        equipment_type_id=payload.equipment_type_id,
        equipment_id=None,
        operator_id=None,
        start_at=payload.start_at,
        end_at=payload.end_at,
        travel_buffer_minutes=30,
        group_discount_percent=Decimal("0.00"),
        priority_reason=note,
        enquiry_id=None,
        actor_id=current_user.id,
        advance_amount=Decimal("0.00"),
        advance_method=None,
    )


@router.post("/bookings/{booking_id}/cancel")
def cancel_my_booking(
    booking_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("farmer")),
):
    farmer = _get_farmer_for_user(db, current_user)
    bk = db.get(Booking, booking_id)
    if not bk or bk.farmer_id != farmer.id:
        raise not_found_error("Booking", str(booking_id))
    if bk.status in ("COMPLETED", "INVOICED", "CANCELLED"):
        raise conflict_error("INVALID_STATE", f"Cannot cancel booking in status {bk.status}.")
    bk.status = "CANCELLED"
    if bk.advance_amount and bk.advance_amount > 0 and bk.advance_status == "COLLECTED":
        bk.advance_status = "REFUND_DUE"
        db.add(
            Refund(
                source_type="BOOKING_ADVANCE",
                source_id=str(bk.id),
                farmer_id=farmer.id,
                amount=bk.advance_amount,
                method=bk.advance_method if bk.advance_method in ("CASH", "UPI") else "UPI",
                status="PENDING",
            )
        )
    db.commit()
    return {"id": bk.id, "status": bk.status, "advance_status": bk.advance_status}


@router.post("/jobs/{booking_id}/confirm")
def farmer_confirm_job(
    booking_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("farmer")),
):
    farmer = _get_farmer_for_user(db, current_user)
    bk = db.get(Booking, booking_id)
    if not bk or bk.farmer_id != farmer.id:
        raise not_found_error("Booking", str(booking_id))
    job = db.scalars(select(Job).where(Job.booking_id == booking_id)).first()
    if not job:
        raise not_found_error("Job", str(booking_id))
    job.farmer_confirmed_at = datetime.now(timezone.utc)
    job.farmer_confirmation_note = f"Confirmed by farmer {farmer.name} via Farmer Portal"
    db.commit()
    return {"booking_id": booking_id, "farmer_confirmed_at": job.farmer_confirmed_at}


@router.post("/bookings/{booking_id}/feedback", status_code=201)
def submit_feedback(
    booking_id: uuid.UUID,
    payload: FeedbackCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("farmer")),
):
    farmer = _get_farmer_for_user(db, current_user)
    bk = db.get(Booking, booking_id)
    if not bk or bk.farmer_id != farmer.id:
        raise not_found_error("Booking", str(booking_id))
    existing = db.scalars(select(JobFeedback).where(JobFeedback.booking_id == booking_id)).first()
    if existing:
        existing.rating = payload.rating
        existing.comment = payload.comment
        db.commit()
        return existing
    fb = JobFeedback(booking_id=booking_id, farmer_id=farmer.id, rating=payload.rating, comment=payload.comment)
    db.add(fb)
    db.commit()
    db.refresh(fb)
    return fb


@router.post("/otp/send")
def send_otp(payload: OtpSendRequest):
    code = f"{secrets.randbelow(900000) + 100000}"
    _DEV_OTP_STORE[payload.phone] = {
        "code": code,
        "expires_at": datetime.now(timezone.utc) + timedelta(minutes=5),
        "attempts": 0,
    }
    return {"status": "sent", "phone": payload.phone, "expires_in_seconds": 300, "dev_otp": code}


@router.post("/otp/verify")
def verify_otp(payload: OtpVerifyRequest):
    entry = _DEV_OTP_STORE.get(payload.phone)
    if not entry:
        raise bad_request_error("INVALID_OTP", "No OTP requested for this phone number.")
    if datetime.now(timezone.utc) > entry["expires_at"]:
        _DEV_OTP_STORE.pop(payload.phone, None)
        raise bad_request_error("OTP_EXPIRED", "OTP has expired. Please request a new one.")
    if entry["attempts"] >= 5:
        _DEV_OTP_STORE.pop(payload.phone, None)
        raise bad_request_error("OTP_LOCKED", "Too many failed OTP attempts. Request a new OTP.")
    entry["attempts"] += 1
    if entry["code"] != payload.otp:
        raise bad_request_error("INVALID_OTP", "Invalid OTP code.")
    _DEV_OTP_STORE.pop(payload.phone, None)
    return {"status": "verified", "phone": payload.phone}


@router.patch("/profile")
def update_my_profile(
    payload: FarmerProfileUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("farmer")),
):
    farmer = _get_farmer_for_user(db, current_user)
    data = payload.model_dump(exclude_unset=True)
    if "village_id" in data and data["village_id"] and not db.get(Village, data["village_id"]):
        raise not_found_error("Village", str(data["village_id"]))
    if "name" in data and data["name"]:
        farmer.name = data["name"]
        current_user.name = data["name"]
    if "village_id" in data and data["village_id"]:
        farmer.village_id = data["village_id"]
    if "preferred_language" in data and data["preferred_language"]:
        farmer.preferred_language = data["preferred_language"]
    db.commit()
    db.refresh(farmer)
    return {"id": farmer.id, "name": farmer.name, "village_id": farmer.village_id, "preferred_language": farmer.preferred_language}


@router.post("/refunds", status_code=201)
def request_refund(
    payload: FarmerRefundRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("farmer")),
):
    farmer = _get_farmer_for_user(db, current_user)
    try:
        src_uuid = uuid.UUID(payload.source_id)
    except ValueError:
        raise bad_request_error("INVALID_SOURCE_ID", "source_id must be a valid UUID.")

    if payload.source_type == "BOOKING_ADVANCE":
        bk = db.get(Booking, src_uuid)
        if not bk or bk.farmer_id != farmer.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"error": {"code": "FORBIDDEN", "message": "Booking does not belong to you."}},
            )
        max_refundable = bk.advance_amount if bk.advance_status in ("COLLECTED", "REFUND_DUE") else Decimal("0.00")
    else:
        inv = db.get(Invoice, src_uuid)
        if not inv or inv.farmer_id != farmer.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"error": {"code": "FORBIDDEN", "message": "Referenced record does not belong to you."}},
            )
        max_refundable = inv.paid_amount

    already_requested = db.scalar(
        select(func.coalesce(func.sum(Refund.amount), 0)).where(
            Refund.source_type == payload.source_type,
            Refund.source_id == payload.source_id,
            Refund.farmer_id == farmer.id,
        )
    ) or Decimal("0")
    remaining = max(Decimal("0.00"), max_refundable - already_requested)
    if payload.amount > remaining:
        raise conflict_error(
            "REFUND_EXCEEDS_AVAILABLE",
            f"Requested refund ₹{payload.amount} exceeds available refundable amount ₹{remaining}.",
            {"available_refundable": str(remaining)},
        )

    ref = Refund(
        source_type=payload.source_type,
        source_id=payload.source_id,
        farmer_id=farmer.id,
        amount=payload.amount,
        method=payload.method,
        status="PENDING",
    )
    db.add(ref)
    db.commit()
    db.refresh(ref)
    return ref


@router.post("/complaints", status_code=201)
def create_complaint(
    payload: ComplaintCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("farmer")),
):
    farmer = _get_farmer_for_user(db, current_user)
    if payload.booking_id is not None:
        bk = db.get(Booking, payload.booking_id)
        if not bk or bk.farmer_id != farmer.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"error": {"code": "FORBIDDEN", "message": "Booking does not belong to you."}},
            )
    c = Complaint(
        farmer_id=farmer.id,
        booking_id=payload.booking_id,
        category=payload.category,
        description=payload.description,
    )
    db.add(c)
    db.commit()
    db.refresh(c)
    return c


@router.post("/complaints/{complaint_id}/attachment", status_code=201)
async def upload_complaint_attachment(
    complaint_id: uuid.UUID,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("farmer")),
):
    farmer = _get_farmer_for_user(db, current_user)
    c = db.get(Complaint, complaint_id)
    if not c or c.farmer_id != farmer.id:
        raise not_found_error("Complaint", str(complaint_id))
    if file.content_type not in ALLOWED_IMAGE_TYPES:
        raise bad_request_error("INVALID_FILE_TYPE", "Only JPEG, PNG, or WebP images are allowed.")
    data = await file.read()
    if len(data) > MAX_UPLOAD_BYTES:
        raise bad_request_error("FILE_TOO_LARGE", "Attachment must be 5 MB or smaller.")
    if not _is_valid_image_bytes(data, file.content_type):
        raise bad_request_error("INVALID_FILE_CONTENT", "Uploaded file content does not match its image type.")
    settings = get_settings()
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    safe_key = f"complaint_{uuid.uuid4().hex}{ALLOWED_IMAGE_TYPES[file.content_type]}"
    with open(os.path.join(settings.UPLOAD_DIR, safe_key), "wb") as out:
        out.write(data)
    c.staff_response = f"{c.staff_response + ' ' if c.staff_response else ''}[Attachment uploaded: {safe_key}]"
    db.commit()
    return {"complaint_id": c.id, "file_key": safe_key}


@router.get("/complaints")
def list_all_complaints(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    role = current_user.role.name if current_user.role else ""
    if role == "farmer":
        farmer = _get_farmer_for_user(db, current_user)
        return db.scalars(select(Complaint).where(Complaint.farmer_id == farmer.id).order_by(Complaint.created_at.desc())).all()
    if role in ("owner", "manager"):
        return db.scalars(select(Complaint).order_by(Complaint.created_at.desc())).all()
    return []


@router.patch("/complaints/{complaint_id}")
def respond_complaint(
    complaint_id: uuid.UUID,
    payload: ComplaintUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("owner", "manager")),
):
    c = db.get(Complaint, complaint_id)
    if not c:
        raise not_found_error("Complaint", str(complaint_id))
    c.status = payload.status
    c.staff_response = payload.staff_response
    db.commit()
    db.refresh(c)
    return c
