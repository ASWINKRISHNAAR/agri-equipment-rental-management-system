"""add farmer user_id, complaints, and job_feedback tables

Revision ID: 30d1e2f3a4b5
Revises: 29c0d1e2f3a4
Create Date: 2026-12-20 00:26:00.000000

"""
from typing import Sequence, Union
from alembic import op


revision: str = "30d1e2f3a4b5"
down_revision: Union[str, None] = "29c0d1e2f3a4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE farmers ADD COLUMN IF NOT EXISTS user_id UUID UNIQUE REFERENCES users(id)")
    op.execute("""
        CREATE TABLE IF NOT EXISTS complaints (
            id UUID PRIMARY KEY,
            farmer_id UUID NOT NULL REFERENCES farmers(id),
            booking_id UUID REFERENCES bookings(id),
            category VARCHAR(40) NOT NULL DEFAULT 'OTHER',
            description TEXT NOT NULL,
            status VARCHAR(30) NOT NULL DEFAULT 'SUBMITTED',
            staff_response TEXT,
            created_at TIMESTAMPTZ DEFAULT now()
        )
    """)
    op.execute("CREATE INDEX IF NOT EXISTS ix_complaints_farmer_id ON complaints (farmer_id)")
    op.execute("""
        CREATE TABLE IF NOT EXISTS job_feedback (
            id UUID PRIMARY KEY,
            booking_id UUID UNIQUE NOT NULL REFERENCES bookings(id),
            farmer_id UUID NOT NULL REFERENCES farmers(id),
            rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
            comment TEXT,
            created_at TIMESTAMPTZ DEFAULT now()
        )
    """)
    op.execute("CREATE INDEX IF NOT EXISTS ix_job_feedback_farmer_id ON job_feedback (farmer_id)")


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS job_feedback")
    op.execute("DROP TABLE IF EXISTS complaints")
    op.execute("ALTER TABLE farmers DROP COLUMN IF EXISTS user_id")
