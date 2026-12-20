import os
import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.common.errors import bad_request_error, conflict_error, not_found_error
from app.core.config import get_settings
from app.core.permissions import get_current_user, require_roles
from app.db.session import get_db
from app.models.domain import (
    AuditLog,
    Booking,
    Equipment,
    FuelLog,
    Job,
    JobEvidence,
    Operator,
    OperatorWorkLog,
    User,
)
from app.schemas.schemas import (
    JobCompleteRequest,
    JobConfirmRequest,
    JobDisputeRequest,
    JobEvidenceOut,
    JobOut,
    JobStartRequest,
)

router = APIRouter(prefix="/jobs", tags=["jobs"])

ALLOWED_IMAGE_TYPES = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB


def _verify_operator_assignment(current_user: User, booking: Booking) -> None:
    role_name = current_user.role.name if current_user.role else ""
    if role_name == "operator":
        op_profile = current_user.operator_profile
        if not op_profile or booking.operator_id is None or booking.operator_id != op_profile.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"error": {"code": "FORBIDDEN", "message": "You are not assigned to this booking."}},
            )


@router.get("", response_model=list[JobOut])
def list_jobs(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    role_name = current_user.role.name if current_user.role else ""
    if role_name == "operator":
        op_profile = current_user.operator_profile
        if not op_profile:
            return []
        stmt = (
            select(Job)
            .join(Booking, Booking.id == Job.booking_id)
            .where(Booking.operator_id == op_profile.id)
        )
        return db.scalars(stmt).all()
    return db.scalars(select(Job)).all()


@router.post("/{booking_id}/start", response_model=JobOut)
def start_job(
    booking_id: uuid.UUID,
    payload: JobStartRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager", "operator")),
):
    booking = db.get(Booking, booking_id)
    if not booking:
        raise not_found_error("Booking", str(booking_id))
    _verify_operator_assignment(current_user, booking)

    job = db.scalars(select(Job).where(Job.booking_id == booking_id)).first()
    if job and job.actual_start is not None:
        raise conflict_error("JOB_ALREADY_STARTED", "This job has already been started.")
    if booking.status not in ("CONFIRMED", "ASSIGNED", "RESCHEDULED"):
        raise conflict_error("INVALID_BOOKING_STATUS", f"Cannot start job when booking status is {booking.status}.")
    if not job:
        job = Job(booking_id=booking_id)
        db.add(job)

    job.actual_start = datetime.now(timezone.utc)
    job.start_meter = payload.start_meter
    job.notes = payload.notes
    booking.status = "IN_PROGRESS"
    db.add(
        AuditLog(
            actor_id=current_user.id,
            entity="job",
            entity_id=str(booking_id),
            action="START",
            after_state={"start_meter": str(payload.start_meter)},
        )
    )
    db.commit()
    db.refresh(job)
    return job


@router.post("/{booking_id}/complete", response_model=JobOut)
def complete_job(
    booking_id: uuid.UUID,
    payload: JobCompleteRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager", "operator")),
):
    booking = db.get(Booking, booking_id)
    if not booking:
        raise not_found_error("Booking", str(booking_id))
    _verify_operator_assignment(current_user, booking)

    job = db.scalars(select(Job).where(Job.booking_id == booking_id)).first()
    if not job or job.start_meter is None:
        raise bad_request_error("JOB_NOT_STARTED", "Job must be started before completion.")
    if job.actual_end is not None or booking.status != "IN_PROGRESS":
        raise conflict_error("JOB_ALREADY_COMPLETED", f"Job cannot be completed from booking status {booking.status}.")
    if payload.end_meter < job.start_meter:
        raise bad_request_error("INVALID_METER", "End meter reading cannot be lower than start meter.")

    job.actual_end = datetime.now(timezone.utc)
    job.end_meter = payload.end_meter
    job.measured_area_acres = payload.measured_area_acres
    job.waiting_minutes = payload.waiting_minutes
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
        meter_hours = payload.end_meter - job.start_meter
        payable_hours = payload.operator_payable_hours if payload.operator_payable_hours is not None else meter_hours
        if payable_hours > 0:
            existing_log = db.scalars(
                select(OperatorWorkLog).where(
                    OperatorWorkLog.operator_id == booking.operator_id,
                    OperatorWorkLog.job_id == job.id,
                )
            ).first()
            if not existing_log:
                op = db.get(Operator, booking.operator_id)
                wage_rate = op.hourly_wage if op else 150
                db.add(
                    OperatorWorkLog(
                        operator_id=booking.operator_id,
                        job_id=job.id,
                        hours=payable_hours,
                        pay_rate=wage_rate,
                        amount=payable_hours * wage_rate,
                    )
                )

    db.add(
        AuditLog(
            actor_id=current_user.id,
            entity="job",
            entity_id=str(job.id),
            action="COMPLETE",
            after_state={
                "end_meter": str(payload.end_meter),
                "measured_area_acres": str(payload.measured_area_acres),
            },
        )
    )
    db.commit()
    db.refresh(job)
    return job


@router.post("/{booking_id}/evidence", response_model=JobEvidenceOut, status_code=201)
async def upload_job_evidence(
    booking_id: uuid.UUID,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager", "operator")),
):
    booking = db.get(Booking, booking_id)
    if not booking:
        raise not_found_error("Booking", str(booking_id))
    _verify_operator_assignment(current_user, booking)
    job = db.scalars(select(Job).where(Job.booking_id == booking_id)).first()
    if not job:
        raise not_found_error("Job for booking", str(booking_id))
    if file.content_type not in ALLOWED_IMAGE_TYPES:
        raise bad_request_error("INVALID_FILE_TYPE", "Only JPEG, PNG, or WebP images are allowed.")
    data = await file.read()
    if len(data) > MAX_UPLOAD_BYTES:
        raise bad_request_error("FILE_TOO_LARGE", "Image must be 5 MB or smaller.")

    settings = get_settings()
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    ext = ALLOWED_IMAGE_TYPES[file.content_type]
    safe_key = f"{uuid.uuid4().hex}{ext}"
    with open(os.path.join(settings.UPLOAD_DIR, safe_key), "wb") as out:
        out.write(data)

    ev = JobEvidence(
        job_id=job.id,
        file_key=safe_key,
        media_type=file.content_type,
        uploaded_by=current_user.id,
    )
    db.add(ev)
    db.commit()
    db.refresh(ev)
    return ev


@router.get("/{booking_id}/evidence", response_model=list[JobEvidenceOut])
def list_job_evidence(
    booking_id: uuid.UUID,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    job = db.scalars(select(Job).where(Job.booking_id == booking_id)).first()
    if not job:
        raise not_found_error("Job for booking", str(booking_id))
    return db.scalars(
        select(JobEvidence).where(JobEvidence.job_id == job.id).order_by(JobEvidence.created_at.desc())
    ).all()


@router.post("/{booking_id}/confirmation", response_model=JobOut)
def confirm_job(
    booking_id: uuid.UUID,
    payload: JobConfirmRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager")),
):
    job = db.scalars(select(Job).where(Job.booking_id == booking_id)).first()
    if not job:
        raise not_found_error("Job for booking", str(booking_id))
    job.farmer_confirmed_at = datetime.now(timezone.utc)
    job.farmer_confirmation_note = payload.note
    db.add(
        AuditLog(
            actor_id=current_user.id,
            entity="job",
            entity_id=str(job.id),
            action="FARMER_CONFIRM",
            after_state={"note": payload.note},
        )
    )
    db.commit()
    db.refresh(job)
    return job


@router.post("/{booking_id}/dispute", response_model=JobOut)
def dispute_job(
    booking_id: uuid.UUID,
    payload: JobDisputeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager", "operator")),
):
    booking = db.get(Booking, booking_id)
    if not booking:
        raise not_found_error("Booking", str(booking_id))
    _verify_operator_assignment(current_user, booking)
    job = db.scalars(select(Job).where(Job.booking_id == booking_id)).first()
    if not job:
        raise not_found_error("Job for booking", str(booking_id))
    # Preserve both the operator's recorded measurement and the farmer's disputed claim
    job.disputed_area_acres = payload.disputed_area_acres
    job.dispute_reason = payload.reason
    job.dispute_status = "OPEN"
    db.add(
        AuditLog(
            actor_id=current_user.id,
            entity="job",
            entity_id=str(job.id),
            action="DISPUTE_OPENED",
            before_state={"measured_area_acres": str(job.measured_area_acres)},
            after_state={
                "disputed_area_acres": str(payload.disputed_area_acres),
                "reason": payload.reason,
            },
        )
    )
    db.commit()
    db.refresh(job)
    return job
