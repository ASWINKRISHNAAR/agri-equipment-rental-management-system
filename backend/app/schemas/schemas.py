import uuid
from datetime import datetime
from decimal import Decimal
from pydantic import BaseModel, Field, model_validator


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    role: str
    user_name: str
    user_id: uuid.UUID


class LoginRequest(BaseModel):
    phone: str
    password: str


class RefreshRequest(BaseModel):
    refresh_token: str


class UserOut(BaseModel):
    id: uuid.UUID
    name: str
    phone: str
    role: str
    active: bool


class VillageOut(BaseModel):
    id: uuid.UUID
    name: str
    district: str
    travel_minutes_from_hub: int

    model_config = {"from_attributes": True}


class FieldCreate(BaseModel):
    label: str = Field(..., min_length=1, max_length=120)
    area_acres: Decimal = Field(..., gt=0)
    original_area: Decimal | None = Field(default=None, gt=0)
    original_unit: str = "acre"
    crop: str | None = None


class FieldOut(BaseModel):
    id: uuid.UUID
    farmer_id: uuid.UUID
    label: str
    area_acres: Decimal
    original_area: Decimal
    original_unit: str
    crop: str | None

    model_config = {"from_attributes": True}


class FarmerCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    phone: str = Field(..., min_length=10, max_length=20)
    village_id: uuid.UUID
    preferred_language: str = "hi"


class FarmerOut(BaseModel):
    id: uuid.UUID
    name: str
    phone: str
    village_id: uuid.UUID
    preferred_language: str
    fields: list[FieldOut] = []

    model_config = {"from_attributes": True}


class EnquiryCreate(BaseModel):
    farmer_id: uuid.UUID
    field_id: uuid.UUID
    source: str = "CALL"
    requested_type_id: uuid.UUID
    requested_start: datetime
    crop: str | None = None
    notes: str | None = None


class EnquiryOut(BaseModel):
    id: uuid.UUID
    farmer_id: uuid.UUID
    field_id: uuid.UUID
    source: str
    requested_type_id: uuid.UUID
    requested_start: datetime
    crop: str | None
    notes: str | None
    status: str
    created_at: datetime

    model_config = {"from_attributes": True}


class BookingCreate(BaseModel):
    enquiry_id: uuid.UUID | None = None
    farmer_id: uuid.UUID
    field_id: uuid.UUID
    equipment_type_id: uuid.UUID
    equipment_id: uuid.UUID | None = None
    operator_id: uuid.UUID | None = None
    start_at: datetime
    end_at: datetime
    travel_buffer_minutes: int = Field(default=30, ge=0, le=180)
    group_discount_percent: Decimal = Field(default=Decimal("0.00"), ge=0, le=50)
    priority_reason: str | None = None

    @model_validator(mode="after")
    def validate_window(self) -> "BookingCreate":
        if self.end_at <= self.start_at:
            raise ValueError("end_at must be after start_at")
        return self


class BookingAssign(BaseModel):
    equipment_id: uuid.UUID
    operator_id: uuid.UUID


class BookingReschedule(BaseModel):
    start_at: datetime
    end_at: datetime
    reason: str = "Weather / operational reschedule"

    @model_validator(mode="after")
    def validate_window(self) -> "BookingReschedule":
        if self.end_at <= self.start_at:
            raise ValueError("end_at must be after start_at")
        return self


class BookingOut(BaseModel):
    id: uuid.UUID
    enquiry_id: uuid.UUID | None
    farmer_id: uuid.UUID
    field_id: uuid.UUID
    equipment_type_id: uuid.UUID
    equipment_id: uuid.UUID | None
    operator_id: uuid.UUID | None
    start_at: datetime
    end_at: datetime
    travel_buffer_minutes: int
    status: str
    queue_position: int | None
    priority_reason: str | None
    quoted_rate: Decimal
    billing_basis: str
    group_discount_percent: Decimal

    model_config = {"from_attributes": True}


class JobStartRequest(BaseModel):
    start_meter: Decimal = Field(..., ge=0)
    notes: str | None = None


class JobCompleteRequest(BaseModel):
    end_meter: Decimal = Field(..., ge=0)
    measured_area_acres: Decimal = Field(..., gt=0)
    diesel_litres: Decimal | None = Field(default=None, ge=0)
    diesel_cost: Decimal | None = Field(default=None, ge=0)
    notes: str | None = None


class JobConfirmRequest(BaseModel):
    note: str = "Confirmed by farmer on field"


class JobOut(BaseModel):
    id: uuid.UUID
    booking_id: uuid.UUID
    actual_start: datetime | None
    actual_end: datetime | None
    start_meter: Decimal | None
    end_meter: Decimal | None
    measured_area_acres: Decimal | None
    farmer_confirmed_at: datetime | None
    farmer_confirmation_note: str | None
    notes: str | None

    model_config = {"from_attributes": True}


class PaymentCreate(BaseModel):
    amount: Decimal = Field(..., gt=0)
    method: str = Field(..., pattern="^(CASH|UPI|CREDIT)$")
    reference: str | None = None
    idempotency_key: str | None = None


class InvoiceLineOut(BaseModel):
    id: uuid.UUID
    description: str
    quantity: Decimal
    unit: str
    unit_rate: Decimal
    line_total: Decimal

    model_config = {"from_attributes": True}


class PaymentOut(BaseModel):
    id: uuid.UUID
    invoice_id: uuid.UUID
    amount: Decimal
    method: str
    reference: str | None
    received_at: datetime

    model_config = {"from_attributes": True}


class InvoiceOut(BaseModel):
    id: uuid.UUID
    invoice_number: str
    job_id: uuid.UUID
    farmer_id: uuid.UUID
    subtotal: Decimal
    discount_amount: Decimal
    total_amount: Decimal
    paid_amount: Decimal
    status: str
    issued_at: datetime
    lines: list[InvoiceLineOut] = []
    payments: list[PaymentOut] = []

    model_config = {"from_attributes": True}


class ToolLoanCreate(BaseModel):
    equipment_id: uuid.UUID
    farmer_id: uuid.UUID
    due_at: datetime
    deposit_amount: Decimal = Field(default=Decimal("1000.00"), ge=0)
    daily_rate: Decimal = Field(default=Decimal("300.00"), ge=0)


class ToolReturnRequest(BaseModel):
    condition: str = Field(..., pattern="^(GOOD|DAMAGED)$")
    damage_notes: str | None = None
    damage_deduction: Decimal = Field(default=Decimal("0.00"), ge=0)


class MaintenanceCreate(BaseModel):
    equipment_id: uuid.UUID
    description: str
    cost: Decimal = Field(default=Decimal("0.00"), ge=0)
    mark_unavailable: bool = True
