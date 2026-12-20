"""add operator payment allocations and constraints

Revision ID: e5f6a7b8c9d0
Revises: d4e5f6a7b8c9
Create Date: 2026-12-19 23:44:00.000000

"""
from typing import Sequence, Union
from alembic import op


revision: str = "e5f6a7b8c9d0"
down_revision: Union[str, None] = "d4e5f6a7b8c9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS operator_payment_allocations (
            id UUID PRIMARY KEY,
            payment_id UUID NOT NULL REFERENCES operator_payments(id),
            work_log_id UUID NOT NULL REFERENCES operator_work_logs(id),
            amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
            created_at TIMESTAMPTZ DEFAULT now(),
            CONSTRAINT uq_op_pay_alloc_pair UNIQUE (payment_id, work_log_id)
        )
    """)
    op.execute("CREATE INDEX IF NOT EXISTS ix_op_pay_alloc_payment_id ON operator_payment_allocations (payment_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_op_pay_alloc_work_log_id ON operator_payment_allocations (work_log_id)")

    op.execute("""
        DO $$
        BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_operator_skills_op_eq_type') THEN
                ALTER TABLE operator_skills
                ADD CONSTRAINT uq_operator_skills_op_eq_type UNIQUE (operator_id, equipment_type_id);
            END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_operator_work_logs_op_job') THEN
                ALTER TABLE operator_work_logs
                ADD CONSTRAINT uq_operator_work_logs_op_job UNIQUE (operator_id, job_id);
            END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_op_work_logs_hours_nonneg') THEN
                ALTER TABLE operator_work_logs
                ADD CONSTRAINT ck_op_work_logs_hours_nonneg CHECK (hours >= 0);
            END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_op_work_logs_rate_nonneg') THEN
                ALTER TABLE operator_work_logs
                ADD CONSTRAINT ck_op_work_logs_rate_nonneg CHECK (pay_rate >= 0);
            END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_op_work_logs_amount_nonneg') THEN
                ALTER TABLE operator_work_logs
                ADD CONSTRAINT ck_op_work_logs_amount_nonneg CHECK (amount >= 0);
            END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_operator_payments_method') THEN
                ALTER TABLE operator_payments
                ADD CONSTRAINT ck_operator_payments_method CHECK (payment_method IN ('CASH', 'UPI', 'BANK'));
            END IF;
        END $$;
    """)


def downgrade() -> None:
    op.execute("ALTER TABLE operator_payments DROP CONSTRAINT IF EXISTS ck_operator_payments_method")
    op.execute("ALTER TABLE operator_work_logs DROP CONSTRAINT IF EXISTS ck_op_work_logs_amount_nonneg")
    op.execute("ALTER TABLE operator_work_logs DROP CONSTRAINT IF EXISTS ck_op_work_logs_rate_nonneg")
    op.execute("ALTER TABLE operator_work_logs DROP CONSTRAINT IF EXISTS ck_op_work_logs_hours_nonneg")
    op.execute("ALTER TABLE operator_work_logs DROP CONSTRAINT IF EXISTS uq_operator_work_logs_op_job")
    op.execute("ALTER TABLE operator_skills DROP CONSTRAINT IF EXISTS uq_operator_skills_op_eq_type")
    op.execute("DROP TABLE IF EXISTS operator_payment_allocations")
