import uuid
from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.common.errors import not_found_error
from app.core.permissions import get_current_user, require_roles
from app.db.session import get_db
from app.models.domain import AuditLog, Booking, Enquiry, User
from app.schemas.schemas import (
    BookingCreate,
    BookingOut,
    BookingReschedule,
    EnquiryCreate,
    EnquiryOut,
)
from app.services.booking_service import create_booking

router = APIRouter(tags=["bookings"])


@router.get("/enquiries", response_model=list[EnquiryOut])
def list_enquiries(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return db.scalars(select(Enquiry).order_by(Enquiry.created_at.desc())).all()


@router.post("/enquiries", response_model=EnquiryOut, status_code=201)
def create_enquiry(
    payload: EnquiryCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("owner", "manager")),
):
    enq = Enquiry(**payload.model_dump())
    db.add(enq)
    db.commit()
    db.refresh(enq)
    return enq


@router.get("/bookings", response_model=list[BookingOut])
def list_bookings(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return db.scalars(select(Booking).order_by(Booking.start_at.asc())).all()


@router.post("/bookings", response_model=BookingOut, status_code=201)
def create_booking_endpoint(
    payload: BookingCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager")),
):
    return create_booking(
        db,
        farmer_id=payload.farmer_id,
        field_id=payload.field_id,
        equipment_type_id=payload.equipment_type_id,
        equipment_id=payload.equipment_id,
        operator_id=payload.operator_id,
        start_at=payload.start_at,
        end_at=payload.end_at,
        travel_buffer_minutes=payload.travel_buffer_minutes,
        group_discount_percent=payload.group_discount_percent,
        priority_reason=payload.priority_reason,
        enquiry_id=payload.enquiry_id,
        actor_id=current_user.id,
    )


@router.post("/bookings/{booking_id}/reschedule", response_model=BookingOut)
def reschedule_booking(
    booking_id: uuid.UUID,
    payload: BookingReschedule,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager")),
):
    booking = db.get(Booking, booking_id)
    if not booking:
        raise not_found_error("Booking", str(booking_id))
    before = {"start_at": booking.start_at.isoformat(), "end_at": booking.end_at.isoformat(), "status": booking.status}
    booking.start_at = payload.start_at
    booking.end_at = payload.end_at
    booking.status = "RESCHEDULED"
    booking.priority_reason = payload.reason
    db.add(
        AuditLog(
            actor_id=current_user.id,
            entity="booking",
            entity_id=str(booking.id),
            action="RESCHEDULE",
            before_state=before,
            after_state={"start_at": payload.start_at.isoformat(), "end_at": payload.end_at.isoformat()},
        )
    )
    db.commit()
    db.refresh(booking)
    return booking


@router.post("/bookings/{booking_id}/cancel", response_model=BookingOut)
def cancel_booking(
    booking_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager")),
):
    booking = db.get(Booking, booking_id)
    if not booking:
        raise not_found_error("Booking", str(booking_id))
    booking.status = "CANCELLED"
    db.add(
        AuditLog(
            actor_id=current_user.id,
            entity="booking",
            entity_id=str(booking.id),
            action="CANCEL",
        )
    )
    db.commit()
    db.refresh(booking)
    return booking
