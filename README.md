# Dharti Agri Rentals

FastAPI + PostgreSQL + React (TypeScript) Equipment Rental Management System built as a modular monolith.

## Quick Start (Docker Compose)

```bash
cp .env.example .env
docker compose up -d --build
docker compose exec backend alembic upgrade head
docker compose exec backend python -m app.seed
```

- **Frontend**: http://localhost:5173
- **Backend API Docs (Swagger)**: http://localhost:8000/docs
- **Health Check**: http://localhost:8000/health
- **Database Readiness**: http://localhost:8000/ready
- **PostgreSQL (host port)**: `localhost:55432` (internal `db:5432`)

## Demo Accounts (password: `dharti123`)
- **Owner**: `9826000005`
- **Manager**: `9826000001`
- **Operator**: `9826000002` (second operator: `9826000004`)
- **Finance**: `9826000003`

## Key Features Implemented
- **Auth & RBAC**: Argon2id password hashing, JWT access/refresh tokens, role-gated endpoints.
- **Farmers & Fields**: Canonical acreage storage, village travel buffers, duplicate phone protection.
- **Enquiries**: Call, missed call, WhatsApp, and walk-in capture with lost reason and one-click conversion to booking.
- **Conflict-Safe Scheduling**: Row-locked (`SELECT ... FOR UPDATE`) booking creation, assignment, and rescheduling with travel buffers, HTTP `409` conflict responses + `next_available_at`, fair queue, and group bookings (`POST /api/v1/bookings/group`).
- **Job Execution & Disputes**: Start/end meter validation, operator assignment verification, allowlisted photo evidence upload, farmer confirmation, and dispute logging (preserving both operator measurement and farmer claim).
- **Billing & Payments**: Explicit hourly meter-difference validation (no silent 0→1h fallback), immutable line items, idempotent partial payments, dues ageing, farmer payment history, and printable HTML receipts.
- **Maintenance & Spare Parts**: Engine-hour service-due alerts, mechanic assignment, automatic waiting-farmer notifications on breakdown, maintenance completion restoring availability, and spare-parts stock deduction with low-stock alerts.
- **Reports**: Live PostgreSQL owner reports (revenue, dues, fuel/maintenance/operator payroll, machine performance, village dues, and 40% harvester subsidy claims).

## Running Tests

```bash
docker compose exec backend pytest -v
```

## Troubleshooting
- **Port conflict on 5432**: `docker-compose.yml` maps PostgreSQL to host port `55432:5432`.
- **View logs**: `docker compose logs -f backend`
- **Inspect PostgreSQL**: `docker compose exec db psql -U dharti -d dharti_agri`
- **After PC restart**: Run `docker compose up -d` (data persists in the `pgdata` volume).
