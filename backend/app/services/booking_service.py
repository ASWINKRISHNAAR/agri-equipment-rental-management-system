import uuid
from datetime import datetime, timedelta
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
    OperatorSkill,
    Village,
)

ACTIVE_BOOKING_STATUSES = ("CONFIRMED", "ASSIGNED", "IN_PROGRESS", "RESCHEDULED")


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


def _lock_and_check_equipment(
    db: Session,
    *,
    equipment_id: uuid.UUID,
    start_at: datetime,
    end_at: datetime,
    buffer_minutes: int,
    exclude_booking_id: uuid.UUID | None = None,
) -> Equipment:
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
        buffer_minutes=buffer_minutes,
        exclude_booking_id=exclude_booking_id,
    )
    if conflict:
        next_free = conflict.end_at + timedelta(minutes=buffer_minutes)
        raise conflict_error(
            "EQUIPMENT_TIME_CONFLICT",
            "This machine is already assigned during the requested period.",
            {"next_available_at": next_free.isoformat(), "conflicting_booking_id": str(conflict.id)},
        )
    return eq


def _lock_and_check_operator(
    db: Session,
    *,
    operator_id: uuid.UUID,
    start_at: datetime,
    end_at: datetime,
    buffer_minutes: int,
    exclude_booking_id: uuid.UUID | None = None,
    equipment_type_id: uuid.UUID | None = None,
) -> Operator:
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
    if equipment_type_id is not None:
        qualified = db.scalars(
            select(OperatorSkill).where(
                OperatorSkill.operator_id == op.id,
                OperatorSkill.equipment_type_id == equipment_type_id,
                OperatorSkill.verified.is_(True),
            )
        ).first()
        if not qualified:
            raise conflict_error(
                "OPERATOR_UNQUALIFIED",
                "This operator does not have a verified skill qualification for the requested machine type.",
            )
    op_conflict = _find_overlapping_booking(
        db,
        operator_id=operator_id,
        start_at=start_at,
        end_at=end_at,
        buffer_minutes=buffer_minutes,
        exclude_booking_id=exclude_booking_id,
    )
    if op_conflict:
        next_free = op_conflict.end_at + timedelta(minutes=buffer_minutes)
        raise conflict_error(
            "OPERATOR_TIME_CONFLICT",
            "This operator is already assigned during the requested period.",
            {"next_available_at": next_free.isoformat(), "conflicting_booking_id": str(op_conflict.id)},
        )
    return op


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
    group_booking_code: str | None = None,
    advance_amount: Decimal = Decimal("0.00"),
    advance_method: str | None = None,
    commit: bool = True,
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

    # Auto-derive travel buffer from village when higher than requested buffer
    village = db.get(Village, farmer.village_id)
    effective_buffer = max(travel_buffer_minutes, village.travel_minutes_from_hub if village else 0)

    if equipment_id is not None:
        _lock_and_check_equipment(
            db,
            equipment_id=equipment_id,
            start_at=start_at,
            end_at=end_at,
            buffer_minutes=effective_buffer,
        )

    if operator_id is not None:
        _lock_and_check_operator(
            db,
            operator_id=operator_id,
            start_at=start_at,
            end_at=end_at,
            buffer_minutes=effective_buffer,
            equipment_type_id=equipment_type_id,
        )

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
        travel_buffer_minutes=effective_buffer,
        status=status_val,
        queue_position=queue_pos,
        priority_reason=priority_reason,
        quoted_rate=eq_type.default_rate,
        billing_basis=eq_type.billing_basis,
        group_discount_percent=group_discount_percent,
        group_booking_code=group_booking_code,
        advance_amount=advance_amount,
        advance_method=advance_method if advance_amount > 0 else None,
        advance_status="COLLECTED" if advance_amount > 0 else "NONE",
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
            after_state={"status": booking.status, "queue_position": queue_pos, "buffer": effective_buffer},
        )
    )
    if commit:
        db.commit()
        db.refresh(booking)
    return booking


def assign_booking(
    db: Session,
    *,
    booking_id: uuid.UUID,
    equipment_id: uuid.UUID,
    operator_id: uuid.UUID,
    actor_id: uuid.UUID,
) -> Booking:
    booking = db.get(Booking, booking_id)
    if not booking:
        raise not_found_error("Booking", str(booking_id))
    if booking.status in ("CANCELLED", "COMPLETED", "INVOICED"):
        raise bad_request_error("INVALID_STATE", f"Cannot assign booking in state {booking.status}.")

    eq = _lock_and_check_equipment(
        db,
        equipment_id=equipment_id,
        start_at=booking.start_at,
        end_at=booking.end_at,
        buffer_minutes=booking.travel_buffer_minutes,
        exclude_booking_id=booking.id,
    )
    _lock_and_check_operator(
        db,
        operator_id=operator_id,
        start_at=booking.start_at,
        end_at=booking.end_at,
        buffer_minutes=booking.travel_buffer_minutes,
        exclude_booking_id=booking.id,
        equipment_type_id=booking.equipment_type_id,
    )

    before = {"equipment_id": str(booking.equipment_id), "operator_id": str(booking.operator_id), "status": booking.status}
    booking.equipment_id = eq.id
    booking.operator_id = operator_id
    booking.status = "ASSIGNED"

    db.add(
        AuditLog(
            actor_id=actor_id,
            entity="booking",
            entity_id=str(booking.id),
            action="ASSIGN",
            before_state=before,
            after_state={"equipment_id": str(eq.id), "operator_id": str(operator_id), "status": "ASSIGNED"},
        )
    )
    db.commit()
    db.refresh(booking)
    return booking


def reschedule_booking_safe(
    db: Session,
    *,
    booking_id: uuid.UUID,
    start_at: datetime,
    end_at: datetime,
    reason: str,
    actor_id: uuid.UUID,
) -> Booking:
    booking = db.get(Booking, booking_id)
    if not booking:
        raise not_found_error("Booking", str(booking_id))
    if booking.status in ("CANCELLED", "COMPLETED", "INVOICED"):
        raise bad_request_error("INVALID_STATE", f"Cannot reschedule booking in state {booking.status}.")

    if booking.equipment_id is not None:
        _lock_and_check_equipment(
            db,
            equipment_id=booking.equipment_id,
            start_at=start_at,
            end_at=end_at,
            buffer_minutes=booking.travel_buffer_minutes,
            exclude_booking_id=booking.id,
        )

    if booking.operator_id is not None:
        _lock_and_check_operator(
            db,
            operator_id=booking.operator_id,
            start_at=start_at,
            end_at=end_at,
            buffer_minutes=booking.travel_buffer_minutes,
            exclude_booking_id=booking.id,
        )

    before = {"start_at": booking.start_at.isoformat(), "end_at": booking.end_at.isoformat(), "status": booking.status}
    booking.start_at = start_at
    booking.end_at = end_at
    booking.status = "RESCHEDULED"
    booking.priority_reason = reason

    farmer = db.get(Farmer, booking.farmer_id)
    if farmer:
        db.add(
            Notification(
                recipient_phone=farmer.phone,
                channel="IN_APP",
                message_hi=(
                    f"नमस्ते {farmer.name}, आपकी बुकिंग का नया समय "
                    f"{start_at.strftime('%d-%m-%Y %H:%M')} है। कारण: {reason}।"
                ),
                message_en=(
                    f"Hello {farmer.name}, your booking has been rescheduled to "
                    f"{start_at.strftime('%d-%m-%Y %H:%M')}. Reason: {reason}."
                ),
                status="SENT",
            )
        )

    db.add(
        AuditLog(
            actor_id=actor_id,
            entity="booking",
            entity_id=str(booking.id),
            action="RESCHEDULE",
            before_state=before,
            after_state={"start_at": start_at.isoformat(), "end_at": end_at.isoformat(), "reason": reason},
        )
    )
    db.commit()
    db.refresh(booking)
    return booking


def check_equipment_availability(
    db: Session,
    *,
    start_at: datetime,
    end_at: datetime,
    buffer_minutes: int = 30,
    equipment_type_id: uuid.UUID | None = None,
) -> list[dict]:
    stmt = select(Equipment).order_by(Equipment.asset_code)
    if equipment_type_id:
        stmt = stmt.where(Equipment.equipment_type_id == equipment_type_id)
    equipments = db.scalars(stmt).all()

    results = []
    for eq in equipments:
        if eq.status != "AVAILABLE":
            results.append(
                {
                    "equipment_id": eq.id,
                    "asset_code": eq.asset_code,
                    "name": eq.name,
                    "available": False,
                    "reason": f"Machine status is {eq.status}",
                    "next_available_at": None,
                }
            )
            continue
        conflict = _find_overlapping_booking(
            db,
            equipment_id=eq.id,
            start_at=start_at,
            end_at=end_at,
            buffer_minutes=buffer_minutes,
        )
        if conflict:
            next_free = conflict.end_at + timedelta(minutes=buffer_minutes)
            results.append(
                {
                    "equipment_id": eq.id,
                    "asset_code": eq.asset_code,
                    "name": eq.name,
                    "available": False,
                    "reason": "Already booked (including travel buffer)",
                    "next_available_at": next_free.isoformat(),
                }
            )
        else:
            results.append(
                {
                    "equipment_id": eq.id,
                    "asset_code": eq.asset_code,
                    "name": eq.name,
                    "available": True,
                    "reason": "Available",
                    "next_available_at": None,
                }
            )
    return results
