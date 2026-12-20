"""add waiting_minutes to jobs for non-billable stuck/waiting time

Revision ID: 18b9c0d1e2f3
Revises: 07a8b9c0d1e2
Create Date: 2026-12-20 00:18:00.000000

"""
from typing import Sequence, Union
from alembic import op


revision: str = "18b9c0d1e2f3"
down_revision: Union[str, None] = "07a8b9c0d1e2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE jobs ADD COLUMN IF NOT EXISTS waiting_minutes INTEGER NOT NULL DEFAULT 0")


def downgrade() -> None:
    op.execute("ALTER TABLE jobs DROP COLUMN IF EXISTS waiting_minutes")
