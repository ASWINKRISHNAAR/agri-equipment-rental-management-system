from datetime import datetime, timedelta, timezone
from decimal import Decimal
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.security import create_access_token, decode_token, get_password_hash, verify_password
from app.main import app
from app.schemas.schemas import BookingCreate, BookingReschedule, JobCompleteRequest, JobDisputeRequest, PaymentCreate

client = TestClient(app)


def test_health_endpoint():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


def test_unauthenticated_endpoints_rejected():
    for path in ("/api/v1/farmers", "/api/v1/bookings", "/api/v1/invoices", "/api/v1/reports/overview", "/api/v1/enquiries"):
        res = client.get(path)
        assert res.status_code == 401


def test_invalid_login_schema():
    res = client.post("/api/v1/auth/login", json={"phone": "only-phone"})
    assert res.status_code == 422


def test_password_hashing_and_jwt():
    hashed = get_password_hash("dharti123")
    assert hashed != "dharti123"
    assert verify_password("dharti123", hashed)
    assert not verify_password("wrong", hashed)

    token = create_access_token("user-123", "manager")
    payload = decode_token(token)
    assert payload["sub"] == "user-123"
    assert payload["role"] == "manager"
    assert payload["type"] == "access"


def test_booking_window_validation():
    now = datetime.now(timezone.utc)
    with pytest.raises(ValidationError):
        BookingCreate(
            farmer_id="00000000-0000-0000-0000-000000000001",
            field_id="00000000-0000-0000-0000-000000000002",
            equipment_type_id="00000000-0000-0000-0000-000000000003",
            start_at=now + timedelta(hours=2),
            end_at=now + timedelta(hours=1),
        )


def test_reschedule_window_validation():
    now = datetime.now(timezone.utc)
    with pytest.raises(ValidationError):
        BookingReschedule(start_at=now, end_at=now)


def test_job_completion_and_dispute_validation():
    with pytest.raises(ValidationError):
        JobCompleteRequest(end_meter=Decimal("10"), measured_area_acres=Decimal("0"))
    with pytest.raises(ValidationError):
        JobDisputeRequest(disputed_area_acres=Decimal("-1"), reason="Bad")
    dispute = JobDisputeRequest(disputed_area_acres=Decimal("4.0"), reason="Field boundary mismatch")
    assert dispute.disputed_area_acres == Decimal("4.0")


def test_payment_validation():
    with pytest.raises(ValidationError):
        PaymentCreate(amount=Decimal("0"), method="UPI")
    with pytest.raises(ValidationError):
        PaymentCreate(amount=Decimal("500"), method="CRYPTO")
    p = PaymentCreate(amount=Decimal("500.00"), method="UPI", idempotency_key="idem-1")
    assert p.method == "UPI"
