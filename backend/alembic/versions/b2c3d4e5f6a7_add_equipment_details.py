"""add brand, model_name, purchase_date, purchase_cost, condition to equipment

Revision ID: b2c3d4e5f6a7
Revises: a1b2c3d4e5f6
Create Date: 2026-12-19 23:22:00.000000

"""
from typing import Sequence, Union
from alembic import op


revision: str = "b2c3d4e5f6a7"
down_revision: Union[str, None] = "a1b2c3d4e5f6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE equipment ADD COLUMN IF NOT EXISTS brand VARCHAR(80)")
    op.execute("ALTER TABLE equipment ADD COLUMN IF NOT EXISTS model_name VARCHAR(80)")
    op.execute("ALTER TABLE equipment ADD COLUMN IF NOT EXISTS purchase_date TIMESTAMPTZ")
    op.execute("ALTER TABLE equipment ADD COLUMN IF NOT EXISTS purchase_cost NUMERIC(14, 2)")
    op.execute("ALTER TABLE equipment ADD COLUMN IF NOT EXISTS condition VARCHAR(30) NOT NULL DEFAULT 'GOOD'")


def downgrade() -> None:
    op.execute("ALTER TABLE equipment DROP COLUMN IF EXISTS condition")
    op.execute("ALTER TABLE equipment DROP COLUMN IF EXISTS purchase_cost")
    op.execute("ALTER TABLE equipment DROP COLUMN IF EXISTS purchase_date")
    op.execute("ALTER TABLE equipment DROP COLUMN IF EXISTS model_name")
    op.execute("ALTER TABLE equipment DROP COLUMN IF EXISTS brand")
