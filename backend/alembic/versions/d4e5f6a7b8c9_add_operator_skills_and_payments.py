"""add operator_skills and operator_payments tables

Revision ID: d4e5f6a7b8c9
Revises: c3d4e5f6a7b8
Create Date: 2026-12-19 23:28:00.000000

"""
from typing import Sequence, Union
from alembic import op


revision: str = "d4e5f6a7b8c9"
down_revision: Union[str, None] = "c3d4e5f6a7b8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS operator_skills (
            id UUID PRIMARY KEY,
            operator_id UUID NOT NULL REFERENCES operators(id),
            equipment_type_id UUID NOT NULL REFERENCES equipment_types(id),
            verified BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMPTZ DEFAULT now()
        )
    """)
    op.execute("CREATE INDEX IF NOT EXISTS ix_operator_skills_operator_id ON operator_skills (operator_id)")
    op.execute("""
        CREATE TABLE IF NOT EXISTS operator_payments (
            id UUID PRIMARY KEY,
            operator_id UUID NOT NULL REFERENCES operators(id),
            amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
            payment_method VARCHAR(20) NOT NULL DEFAULT 'UPI',
            reference_number VARCHAR(120),
            idempotency_key VARCHAR(120) UNIQUE,
            paid_by UUID NOT NULL REFERENCES users(id),
            payment_date TIMESTAMPTZ DEFAULT now()
        )
    """)
    op.execute("CREATE INDEX IF NOT EXISTS ix_operator_payments_operator_id ON operator_payments (operator_id)")


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS operator_payments")
    op.execute("DROP TABLE IF EXISTS operator_skills")
