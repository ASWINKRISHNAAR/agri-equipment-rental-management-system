import uuid
from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.permissions import get_current_user, require_roles
from app.db.session import get_db
from app.models.domain import Invoice, User
from app.schemas.schemas import InvoiceOut, PaymentCreate, PaymentOut
from app.services.billing_service import generate_invoice_from_job, record_payment

router = APIRouter(prefix="/invoices", tags=["billing"])


@router.get("", response_model=list[InvoiceOut])
def list_invoices(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    stmt = (
        select(Invoice)
        .options(selectinload(Invoice.lines), selectinload(Invoice.payments))
        .order_by(Invoice.issued_at.desc())
    )
    return db.scalars(stmt).all()


@router.post("/from-job/{job_id}", response_model=InvoiceOut, status_code=201)
def create_invoice(
    job_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager", "finance")),
):
    return generate_invoice_from_job(db, job_id=job_id, actor_id=current_user.id)


@router.post("/{invoice_id}/payments", response_model=PaymentOut, status_code=201)
def add_payment(
    invoice_id: uuid.UUID,
    payload: PaymentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("owner", "manager", "finance")),
):
    return record_payment(
        db,
        invoice_id=invoice_id,
        amount=payload.amount,
        method=payload.method,
        reference=payload.reference,
        idempotency_key=payload.idempotency_key,
        actor_id=current_user.id,
    )
