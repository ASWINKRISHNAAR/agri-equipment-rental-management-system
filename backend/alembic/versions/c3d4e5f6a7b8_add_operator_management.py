"""add assigned_equipment_id to operators and paid fields to operator_work_logs

Revision ID: c3d4e5f6a7b8
Revises: b2c3d4e5f6a7
Create Date: 2026-12-19 23:25:00.000000

"""
from typing import Sequence, Union
from alembic import op


revision: str = "c3d4e5f6a7b8"
down_revision: Union[str, None] = "b2c3d4e5f6a7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE operators ADD COLUMN IF NOT EXISTS assigned_equipment_id UUID REFERENCES equipment(id)")
    op.execute("ALTER TABLE operator_work_logs ADD COLUMN IF NOT EXISTS paid BOOLEAN NOT NULL DEFAULT FALSE")
    op.execute("ALTER TABLE operator_work_logs ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ")


def downgrade() -> None:
    op.execute("ALTER TABLE operator_work_logs DROP COLUMN IF EXISTS paid_at")
    op.execute("ALTER TABLE operator_work_logs DROP COLUMN IF EXISTS paid")
    op.execute("ALTER TABLE operators DROP COLUMN IF EXISTS assigned_equipment_id")
