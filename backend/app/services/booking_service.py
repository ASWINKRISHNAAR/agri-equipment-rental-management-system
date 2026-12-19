import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from sqlalchemy import and_, select
from sqlalchemy.orm import Session

from app.common.errors import bad_request_error, conflict_error, not_found_error
from app.models.domain import (
    AuditLog,
    Booking,
    Enquiry,
    Equipment,
    EquipmentType,
    Farmer,
    Field,
    Notification,
    Operator,
)

ACTIVE_BOOKING_STATUSES = ("CONFIRMED", "ASSIGNED", "IN_PROGRESS")


def _find_overlapping_booking(
    db: Session,
    *,
    equipment_id: uuid.UUID | None = None,
    operator_id: uuid.UUID | None = None,
    start_at: datetime,
    end_at: datetime,
    buffer_minutes: int,
    exclude_booking_id: uuid.UUID | None = None,
) -> Booking | None:
    window_start = start_at - timedelta(minutes=buffer_minutes)
    window_end = end_at + timedelta(minutes=buffer_minutes)

    filters = [
        Booking.status.in_(ACTIVE_BOOKING_STATUSES),
        Booking.start_at < window_end,
        Booking.end_at > window_start,
    ]
    if equipment_id is not None:
        filters.append(Booking.equipment_id == equipment_id)
    if operator_id is not None:
        filters.append(Booking.operator_id == operator_id)
    if exclude_booking_id is not None:
        filters.append(Booking.id != exclude_booking_id)

    stmt = select(Booking).where(and_(*filters)).order_by(Booking.end_at.desc())
    return db.scalars(stmt).first()


def create_booking(
    db: Session,
    *,
    farmer_id: uuid.UUID,
    field_id: uuid.UUID,
    equipment_type_id: uuid.UUID,
    equipment_id: uuid.UUID | None,
    operator_id: uuid.UUID | None,
    start_at: datetime,
    end_at: datetime,
    travel_buffer_minutes: int,
    group_discount_percent: Decimal,
    priority_reason: str | None,
    enquiry_id: uuid.UUID | None,
    actor_id: uuid.UUID,
) -> Booking:
    farmer = db.get(Farmer, farmer_id)
    if not farmer:
        raise not_found_error("Farmer", str(farmer_id))

    field = db.get(Field, field_id)
    if not field or field.farmer_id != farmer_id:
        raise bad_request_error("INVALID_FIELD", "Field does not belong to the selected farmer.")

    eq_type = db.get(EquipmentType, equipment_type_id)
    if not eq_type:
        raise not_found_error("EquipmentType", str(equipment_type_id))

    # Lock equipment row if specified to prevent concurrent double-booking
    if equipment_id is not None:
        eq = db.scalars(
            select(Equipment).where(Equipment.id == equipment_id).with_for_update()
        ).first()
        if not eq:
            raise not_found_error("Equipment", str(equipment_id))
        if eq.status != "AVAILABLE":
            raise conflict_error(
                "EQUIPMENT_UNAVAILABLE",
                f"Equipment {eq.asset_code} is currently {eq.status}.",
            )
        conflict = _find_overlapping_booking(
            db,
            equipment_id=equipment_id,
            start_at=start_at,
            end_at=end_at,
            buffer_minutes=travel_buffer_minutes,
        )
        if conflict:
            next_free = conflict.end_at + timedelta(minutes=travel_buffer_minutes)
            raise conflict_error(
                "EQUIPMENT_TIME_CONFLICT",
                "This machine is already assigned during the requested period.",
                {"next_available_at": next_free.isoformat()},
            )

    # Lock operator row if specified
    if operator_id is not None:
        op = db.scalars(
            select(Operator).where(Operator.id == operator_id).with_for_update()
        ).first()
        if not op:
            raise not_found_error("Operator", str(operator_id))
        if op.availability_status != "AVAILABLE":
            raise conflict_error(
                "OPERATOR_UNAVAILABLE",
                f"Operator is currently {op.availability_status}.",
            )
        op_conflict = _find_overlapping_booking(
            db,
            operator_id=operator_id,
            start_at=start_at,
            end_at=end_at,
            buffer_minutes=travel_buffer_minutes,
        )
        if op_conflict:
            next_free = op_conflict.end_at + timedelta(minutes=travel_buffer_minutes)
            raise conflict_error(
                "OPERATOR_TIME_CONFLICT",
                "This operator is already assigned during the requested period.",
                {"next_available_at": next_free.isoformat()},
            )

    # Fair queue position among active bookings for this equipment type
    existing_count = db.scalars(
        select(Booking).where(
            Booking.equipment_type_id == equipment_type_id,
            Booking.status.in_(ACTIVE_BOOKING_STATUSES),
        )
    ).all()
    queue_pos = len(existing_count) + 1

    status_val = "ASSIGNED" if (equipment_id and operator_id) else "CONFIRMED"

    booking = Booking(
        enquiry_id=enquiry_id,
        farmer_id=farmer_id,
        field_id=field_id,
        equipment_type_id=equipment_type_id,
        equipment_id=equipment_id,
        operator_id=operator_id,
        start_at=start_at,
        end_at=end_at,
        travel_buffer_minutes=travel_buffer_minutes,
        status=status_val,
        queue_position=queue_pos,
        priority_reason=priority_reason,
        quoted_rate=eq_type.default_rate,
        billing_basis=eq_type.billing_basis,
        group_discount_percent=group_discount_percent,
    )
    db.add(booking)

    if enquiry_id:
        enq = db.get(Enquiry, enquiry_id)
        if enq:
            enq.status = "CONVERTED"

    db.add(
        Notification(
            recipient_phone=farmer.phone,
            channel="IN_APP",
            message_hi=(
                f"नमस्ते {farmer.name}, आपकी {eq_type.name} की बुकिंग "
                f"{start_at.strftime('%d-%m-%Y %H:%M')} के लिए कन्फर्म हो गई है। कतार स्थान: #{queue_pos}।"
            ),
            message_en=(
                f"Hello {farmer.name}, your booking for {eq_type.name} on "
                f"{start_at.strftime('%d-%m-%Y %H:%M')} is {status_val}. Queue #{queue_pos}."
            ),
            status="SENT",
        )
    )

    db.flush()
    db.add(
        AuditLog(
            actor_id=actor_id,
            entity="booking",
            entity_id=str(booking.id),
            action="CREATE",
            after_state={"status": booking.status, "queue_position": queue_pos},
        )
    )
    db.commit()
    db.refresh(booking)
    return booking
