"""set operator_skills.verified column default to FALSE

Revision ID: 07a8b9c0d1e2
Revises: f6a7b8c9d0e1
Create Date: 2026-12-19 23:58:00.000000

"""
from typing import Sequence, Union
from alembic import op


revision: str = "07a8b9c0d1e2"
down_revision: Union[str, None] = "f6a7b8c9d0e1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE operator_skills ALTER COLUMN verified SET DEFAULT FALSE")


def downgrade() -> None:
    op.execute("ALTER TABLE operator_skills ALTER COLUMN verified SET DEFAULT TRUE")
