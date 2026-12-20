"""add booking advance fields and refunds table

Revision ID: 29c0d1e2f3a4
Revises: 18b9c0d1e2f3
Create Date: 2026-12-20 00:19:00.000000

"""
from typing import Sequence, Union
from alembic import op


revision: str = "29c0d1e2f3a4"
down_revision: Union[str, None] = "18b9c0d1e2f3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE bookings ADD COLUMN IF NOT EXISTS advance_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00")
    op.execute("ALTER TABLE bookings ADD COLUMN IF NOT EXISTS advance_method VARCHAR(20)")
    op.execute("ALTER TABLE bookings ADD COLUMN IF NOT EXISTS advance_status VARCHAR(30) NOT NULL DEFAULT 'NONE'")
    op.execute("""
        CREATE TABLE IF NOT EXISTS refunds (
            id UUID PRIMARY KEY,
            source_type VARCHAR(30) NOT NULL,
            source_id VARCHAR(60) NOT NULL,
            farmer_id UUID NOT NULL REFERENCES farmers(id),
            amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
            method VARCHAR(20) NOT NULL DEFAULT 'UPI' CHECK (method IN ('CASH', 'UPI', 'BANK')),
            reference VARCHAR(120),
            status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
            processed_by UUID REFERENCES users(id),
            created_at TIMESTAMPTZ DEFAULT now()
        )
    """)
    op.execute("CREATE INDEX IF NOT EXISTS ix_refunds_source_id ON refunds (source_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_refunds_farmer_id ON refunds (farmer_id)")


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS refunds")
    op.execute("ALTER TABLE bookings DROP COLUMN IF EXISTS advance_status")
    op.execute("ALTER TABLE bookings DROP COLUMN IF EXISTS advance_method")
    op.execute("ALTER TABLE bookings DROP COLUMN IF EXISTS advance_amount")
