# Dharti Agri Rentals

FastAPI + PostgreSQL + React (TypeScript) Equipment Rental Management System.

## Quick Start (Docker Compose)

```bash
cp .env.example .env
docker compose up --build
```

- Frontend: http://localhost:5173
- Backend API Docs: http://localhost:8000/docs
- Health: http://localhost:8000/health | Readiness: http://localhost:8000/ready

## Seed Demo Data

```bash
docker compose exec backend python -m app.seed
```

Demo accounts (password: `dharti123`):
- Owner/Manager: `9826000001`
- Operator: `9826000002`
- Finance: `9826000003`
