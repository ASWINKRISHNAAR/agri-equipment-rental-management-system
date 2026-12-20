import uuid
from datetime import datetime
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.common.errors import not_found_error
from app.core.permissions import get_current_user, require_roles
from app.db.session import get_db
from app.models.domain import AuditLog, Booking, Enquiry, Refund, User
from app.schemas.schemas import (
    BookingAssign,
    BookingCreate,
    BookingOut,
    BookingReschedule,
    EnquiryConvertRequest,
    EnquiryCreate,
    EnquiryOut,
    EnquiryStatusUpdate,
    GroupBookingCreate,
)
from app.services.booking_service import (
    assign_booking,
    check_equipment_availability,
    create_booking,
    reschedule_booking_safe,
)

router = APIRouter(tags=["bookings"])


@router.get("/enquiries", response_model=list[EnquiryOut])
def list_enquiries(
    status: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    stmt = select(Enquiry).order_by(Enquiry.created_at.desc())
    if status:
        stmt = stmt.where(Enquiry.status == status)
    return db.scalars(stmt).all()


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


@router.patch("/enquiries/{enquiry_id}/status", response_model=EnquiryOut)
def update_enquiry_status(
    enquiry_id: uuid.UUID,
    payload: EnquiryStatusUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("owner", "manager")),
):
    enq = db.get(Enquiry, enquiry_id)
    if not enq:
        raise not_found_error("Enquiry", str(enquiry_id))
    enq.status = payload.status
    if payload.lost_reason:
        enq.lost_reason = payload.lost_reason
    db.commit()
    db.refresh(enq)
    return enq


@router.post("/enquiries/{enquiry_id}/convert", response_model=BookingOut, status_code=201)
def convert_enquiry_to_booking(
    enquiry_id: uuid.UUID,
    payload: EnquiryConvertRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager")),
):
    enq = db.get(Enquiry, enquiry_id)
    if not enq:
        raise not_found_error("Enquiry", str(enquiry_id))
    return create_booking(
        db,
        farmer_id=enq.farmer_id,
        field_id=enq.field_id,
        equipment_type_id=enq.requested_type_id,
        equipment_id=payload.equipment_id,
        operator_id=payload.operator_id,
        start_at=payload.start_at,
        end_at=payload.end_at,
        travel_buffer_minutes=payload.travel_buffer_minutes,
        group_discount_percent=payload.group_discount_percent,
        priority_reason=f"Converted from {enq.source} enquiry",
        enquiry_id=enq.id,
        actor_id=current_user.id,
    )


@router.get("/equipment/availability")
def equipment_availability(
    start_at: datetime = Query(...),
    end_at: datetime = Query(...),
    buffer_minutes: int = Query(default=30, ge=0, le=180),
    equipment_type_id: uuid.UUID | None = Query(default=None),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    return check_equipment_availability(
        db,
        start_at=start_at,
        end_at=end_at,
        buffer_minutes=buffer_minutes,
        equipment_type_id=equipment_type_id,
    )


@router.get("/bookings", response_model=list[BookingOut])
def list_bookings(
    status: str | None = Query(default=None),
    group_code: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    stmt = select(Booking).order_by(Booking.start_at.asc())
    if status:
        stmt = stmt.where(Booking.status == status)
    if group_code:
        stmt = stmt.where(Booking.group_booking_code == group_code)
    return db.scalars(stmt).all()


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
        advance_amount=payload.advance_amount,
        advance_method=payload.advance_method,
    )


@router.post("/bookings/group", status_code=201)
def create_group_booking(
    payload: GroupBookingCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager")),
):
    group_code = f"GRP-{str(uuid.uuid4())[:6].upper()}"
    created: list[Booking] = []
    try:
        for item in payload.items:
            bk = create_booking(
                db,
                farmer_id=item.farmer_id,
                field_id=item.field_id,
                equipment_type_id=payload.equipment_type_id,
                equipment_id=item.equipment_id,
                operator_id=item.operator_id,
                start_at=item.start_at,
                end_at=item.end_at,
                travel_buffer_minutes=payload.travel_buffer_minutes,
                group_discount_percent=payload.group_discount_percent,
                priority_reason=f"Group booking: {payload.group_name}",
                enquiry_id=None,
                actor_id=current_user.id,
                group_booking_code=group_code,
                commit=False,
            )
            created.append(bk)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return {
        "group_booking_code": group_code,
        "group_name": payload.group_name,
        "discount_percent": payload.group_discount_percent,
        "bookings_created": len(created),
        "booking_ids": [str(b.id) for b in created],
    }


@router.post("/bookings/{booking_id}/assign", response_model=BookingOut)
def assign_booking_endpoint(
    booking_id: uuid.UUID,
    payload: BookingAssign,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager")),
):
    return assign_booking(
        db,
        booking_id=booking_id,
        equipment_id=payload.equipment_id,
        operator_id=payload.operator_id,
        actor_id=current_user.id,
    )


@router.post("/bookings/{booking_id}/reschedule", response_model=BookingOut)
def reschedule_booking(
    booking_id: uuid.UUID,
    payload: BookingReschedule,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager")),
):
    return reschedule_booking_safe(
        db,
        booking_id=booking_id,
        start_at=payload.start_at,
        end_at=payload.end_at,
        reason=payload.reason,
        actor_id=current_user.id,
    )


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
    refund_created = False
    if booking.advance_amount and booking.advance_amount > 0 and booking.advance_status == "COLLECTED":
        booking.advance_status = "REFUND_DUE"
        db.add(
            Refund(
                source_type="BOOKING_ADVANCE",
                source_id=str(booking.id),
                farmer_id=booking.farmer_id,
                amount=booking.advance_amount,
                method=booking.advance_method if booking.advance_method in ("CASH", "UPI") else "UPI",
                status="PENDING",
            )
        )
        refund_created = True
    db.add(
        AuditLog(
            actor_id=current_user.id,
            entity="booking",
            entity_id=str(booking.id),
            action="CANCEL",
            after_state={"refund_due": refund_created, "advance_amount": str(booking.advance_amount)},
        )
    )
    db.commit()
    db.refresh(booking)
    return booking
