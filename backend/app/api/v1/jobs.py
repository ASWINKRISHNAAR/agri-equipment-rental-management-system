import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.common.errors import bad_request_error, not_found_error
from app.core.permissions import get_current_user, require_roles
from app.db.session import get_db
from app.models.domain import Booking, Equipment, FuelLog, Job, OperatorWorkLog, User
from app.schemas.schemas import JobCompleteRequest, JobConfirmRequest, JobOut, JobStartRequest

router = APIRouter(prefix="/jobs", tags=["jobs"])


@router.get("", response_model=list[JobOut])
def list_jobs(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return db.scalars(select(Job)).all()


@router.post("/{booking_id}/start", response_model=JobOut)
def start_job(
    booking_id: uuid.UUID,
    payload: JobStartRequest,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("owner", "manager", "operator")),
):
    booking = db.get(Booking, booking_id)
    if not booking:
        raise not_found_error("Booking", str(booking_id))

    job = db.scalars(select(Job).where(Job.booking_id == booking_id)).first()
    if not job:
        job = Job(booking_id=booking_id)
        db.add(job)

    job.actual_start = datetime.now(timezone.utc)
    job.start_meter = payload.start_meter
    job.notes = payload.notes
    booking.status = "IN_PROGRESS"
    db.commit()
    db.refresh(job)
    return job


@router.post("/{booking_id}/complete", response_model=JobOut)
def complete_job(
    booking_id: uuid.UUID,
    payload: JobCompleteRequest,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("owner", "manager", "operator")),
):
    booking = db.get(Booking, booking_id)
    if not booking:
        raise not_found_error("Booking", str(booking_id))

    job = db.scalars(select(Job).where(Job.booking_id == booking_id)).first()
    if not job or job.start_meter is None:
        raise bad_request_error("JOB_NOT_STARTED", "Job must be started before completion.")
    if payload.end_meter < job.start_meter:
        raise bad_request_error("INVALID_METER", "End meter reading cannot be lower than start meter.")

    job.actual_end = datetime.now(timezone.utc)
    job.end_meter = payload.end_meter
    job.measured_area_acres = payload.measured_area_acres
    if payload.notes:
        job.notes = payload.notes
    booking.status = "COMPLETED"

    if booking.equipment_id:
        eq = db.get(Equipment, booking.equipment_id)
        if eq:
            eq.hour_meter = payload.end_meter
        if payload.diesel_litres and payload.diesel_cost is not None:
            db.add(
                FuelLog(
                    equipment_id=booking.equipment_id,
                    job_id=job.id,
                    litres=payload.diesel_litres,
                    cost=payload.diesel_cost,
                )
            )

    if booking.operator_id:
        hours = payload.end_meter - job.start_meter
        if hours > 0:
            db.add(
                OperatorWorkLog(
                    operator_id=booking.operator_id,
                    job_id=job.id,
                    hours=hours,
                    pay_rate=150,
                    amount=hours * 150,
                )
            )

    db.commit()
    db.refresh(job)
    return job


@router.post("/{booking_id}/confirmation", response_model=JobOut)
def confirm_job(
    booking_id: uuid.UUID,
    payload: JobConfirmRequest,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("owner", "manager", "operator")),
):
    job = db.scalars(select(Job).where(Job.booking_id == booking_id)).first()
    if not job:
        raise not_found_error("Job for booking", str(booking_id))
    job.farmer_confirmed_at = datetime.now(timezone.utc)
    job.farmer_confirmation_note = payload.note
    db.commit()
    db.refresh(job)
    return job
