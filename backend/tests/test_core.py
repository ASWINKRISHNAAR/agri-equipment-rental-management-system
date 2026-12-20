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


def test_operator_schemas_validation():
    from app.api.v1.fleet import OperatorCreate, OperatorPaymentCreate

    with pytest.raises(ValidationError):
        OperatorCreate(name="Rajesh", phone="9826000099", hourly_wage=Decimal("-50"))
    with pytest.raises(ValidationError):
        OperatorPaymentCreate(operator_id="00000000-0000-0000-0000-000000000001", amount=Decimal("0"), payment_method="UPI")
    with pytest.raises(ValidationError):
        OperatorPaymentCreate(operator_id="00000000-0000-0000-0000-000000000001", amount=Decimal("500"), payment_method="CRYPTO")
    valid = OperatorPaymentCreate(
        operator_id="00000000-0000-0000-0000-000000000001",
        amount=Decimal("500.00"),
        payment_method="BANK",
        idempotency_key="op-idem-1",
    )
    assert valid.payment_method == "BANK"


def test_job_payable_hours_validation():
    with pytest.raises(ValidationError):
        JobCompleteRequest(
            end_meter=Decimal("100"),
            measured_area_acres=Decimal("2.5"),
            operator_payable_hours=Decimal("-1"),
        )
    req = JobCompleteRequest(
        end_meter=Decimal("103.5"),
        measured_area_acres=Decimal("2.5"),
        operator_payable_hours=Decimal("4.0"),
    )
    assert req.operator_payable_hours == Decimal("4.0")


def test_skill_verification_defaults_to_false():
    from app.api.v1.fleet import OperatorSkillCreate

    skill = OperatorSkillCreate(equipment_type_id="00000000-0000-0000-0000-000000000001")
    assert skill.verified is False


def test_password_change_exempt_paths():
    from app.core.permissions import PASSWORD_CHANGE_EXEMPT_PATHS
    from app.schemas.schemas import ChangePasswordRequest

    assert "/api/v1/auth/change-password" in PASSWORD_CHANGE_EXEMPT_PATHS
    assert "/api/v1/auth/me" in PASSWORD_CHANGE_EXEMPT_PATHS
    assert "/api/v1/operators" not in PASSWORD_CHANGE_EXEMPT_PATHS
    assert "/api/v1/jobs" not in PASSWORD_CHANGE_EXEMPT_PATHS

    with pytest.raises(ValidationError):
        ChangePasswordRequest(current_password="oldpassword", new_password="short")
    ok = ChangePasswordRequest(current_password="oldpassword", new_password="new-secure-password")
    assert len(ok.new_password) >= 8


def test_operator_assignment_enforcement():
    from types import SimpleNamespace
    from fastapi import HTTPException
    from app.api.v1.jobs import _verify_operator_assignment

    op_user = SimpleNamespace(
        role=SimpleNamespace(name="operator"),
        operator_profile=SimpleNamespace(id="op-1"),
    )
    unassigned_booking = SimpleNamespace(operator_id=None)
    other_booking = SimpleNamespace(operator_id="op-2")
    own_booking = SimpleNamespace(operator_id="op-1")

    with pytest.raises(HTTPException) as exc1:
        _verify_operator_assignment(op_user, unassigned_booking)
    assert exc1.value.status_code == 403

    with pytest.raises(HTTPException) as exc2:
        _verify_operator_assignment(op_user, other_booking)
    assert exc2.value.status_code == 403

    # Assigned booking succeeds
    _verify_operator_assignment(op_user, own_booking)

    # Manager bypasses operator assignment restriction
    mgr_user = SimpleNamespace(role=SimpleNamespace(name="manager"), operator_profile=None)
    _verify_operator_assignment(mgr_user, unassigned_booking)


def test_equipment_status_transitions_and_update_validation():
    from app.api.v1.fleet import EquipmentUpdate, VALID_EQUIPMENT_STATUS_TRANSITIONS

    assert "AVAILABLE" in VALID_EQUIPMENT_STATUS_TRANSITIONS
    assert "MAINTENANCE" in VALID_EQUIPMENT_STATUS_TRANSITIONS["AVAILABLE"]
    assert "WORKING" not in VALID_EQUIPMENT_STATUS_TRANSITIONS["MAINTENANCE"]

    with pytest.raises(ValidationError):
        EquipmentUpdate(hour_meter=Decimal("-5"))
    with pytest.raises(ValidationError):
        EquipmentUpdate(next_service_hour=Decimal("0"))


def test_tool_return_validation():
    from app.schemas.schemas import ToolReturnRequest

    with pytest.raises(ValidationError):
        ToolReturnRequest(condition="BROKEN")
    with pytest.raises(ValidationError):
        ToolReturnRequest(condition="DAMAGED", damage_deduction=Decimal("-10"))
    valid = ToolReturnRequest(condition="DAMAGED", damage_notes="Cracked nozzle", damage_deduction=Decimal("250"))
    assert valid.damage_deduction == Decimal("250")


def test_operator_and_job_endpoints_require_auth():
    for path in ("/api/v1/operators", "/api/v1/jobs"):
        assert client.get(path).status_code == 401
    assert client.post("/api/v1/operator-payments", json={}).status_code == 401
    assert client.post("/api/v1/auth/change-password", json={}).status_code == 401
