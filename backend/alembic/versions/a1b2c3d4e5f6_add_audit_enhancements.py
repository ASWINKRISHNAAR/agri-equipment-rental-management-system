"""add enquiry lost reason, group booking code, job disputes, mechanic, reorder level

Revision ID: a1b2c3d4e5f6
Revises: 15dd9dfaaee8
Create Date: 2026-12-19 20:50:00.000000

"""
from typing import Sequence, Union
from alembic import op


revision: str = "a1b2c3d4e5f6"
down_revision: Union[str, None] = "15dd9dfaaee8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS lost_reason VARCHAR(255)")
    op.execute("ALTER TABLE bookings ADD COLUMN IF NOT EXISTS group_booking_code VARCHAR(40)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_bookings_group_booking_code ON bookings (group_booking_code)")
    op.execute("ALTER TABLE jobs ADD COLUMN IF NOT EXISTS disputed_area_acres NUMERIC(10, 2)")
    op.execute("ALTER TABLE jobs ADD COLUMN IF NOT EXISTS dispute_reason TEXT")
    op.execute("ALTER TABLE jobs ADD COLUMN IF NOT EXISTS dispute_status VARCHAR(30)")
    op.execute("ALTER TABLE maintenance_records ADD COLUMN IF NOT EXISTS mechanic_name VARCHAR(120)")
    op.execute("ALTER TABLE spare_parts ADD COLUMN IF NOT EXISTS reorder_level INTEGER NOT NULL DEFAULT 5")


def downgrade() -> None:
    op.execute("ALTER TABLE spare_parts DROP COLUMN IF EXISTS reorder_level")
    op.execute("ALTER TABLE maintenance_records DROP COLUMN IF EXISTS mechanic_name")
    op.execute("ALTER TABLE jobs DROP COLUMN IF EXISTS dispute_status")
    op.execute("ALTER TABLE jobs DROP COLUMN IF EXISTS dispute_reason")
    op.execute("ALTER TABLE jobs DROP COLUMN IF EXISTS disputed_area_acres")
    op.execute("DROP INDEX IF EXISTS ix_bookings_group_booking_code")
    op.execute("ALTER TABLE bookings DROP COLUMN IF EXISTS group_booking_code")
    op.execute("ALTER TABLE enquiries DROP COLUMN IF EXISTS lost_reason")
