# Agri Equipment Rental Management System

API and database foundation for managing farmers, agricultural machinery, bookings, operators, payments, and maintenance.

## Requirements

- Node.js 20 or newer
- Docker Desktop with the Compose plugin

## Start the database and API

```powershell
Copy-Item .env.example .env
npm install
docker compose up -d
npm run migrate
npm run dev
```

The API listens on `http://localhost:4000`. Check `GET /api/health` for the database connection and domain table count. Unknown routes and request failures use the same JSON error envelope.

The local database defaults are `dharti` / `dharti_pw`, database `dharti`, on port `5432`. Change `DATABASE_URL` in `.env` if you change the host port in `docker-compose.yml`. Replace `JWT_SECRET` with a random value of at least 16 characters before sharing or deploying the environment file; `.env` is ignored by Git. `JWT_EXPIRES_IN` defaults to `1h`; `BCRYPT_SALT_ROUNDS` defaults to `12` and accepts values from 10 to 15.

Migrations in `migrations/` are applied once, in numeric order, and each runs in a transaction. The first migration creates 34 domain tables, database-enforced scheduling and billing rules, and five reporting views. The second extends the existing `users` table with phone-based credentials and the `admin`, `manager`, `operator`, and `farmer` roles.

## Authentication

After migrations, create the initial admin once using `npm run create-admin` from an interactive terminal. The password is entered without echo. Public registration always creates a farmer account; managers and operators can only be created by an authenticated admin. Admin creation is restricted to this bootstrap command and cannot be requested through public registration.

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | Register as a farmer with `name`, `phone`, and `password`; returns a safe user object and JWT. |
| `POST` | `/api/auth/login` | Public, rate limited | Sign in with `phone` and `password`; returns a safe user object and JWT. |
| `GET` | `/api/auth/me` | Bearer token | Return the authenticated active user's safe profile. |
| `POST` | `/api/users` | Admin | Create a `manager` or `operator`; body includes `name`, `phone`, `password`, and `role`. |
| `GET` | `/api/users` | Admin | List safe user profiles; accepts optional `limit` (1-100) and `offset` query parameters. |

Send tokens as `Authorization: Bearer <token>`. Passwords must be at least 12 characters and no more than 72 UTF-8 bytes. Login is limited to five attempts per IP per 15 minutes. Validation failures return `422`, duplicate phones `409`, missing or invalid credentials `401`, and authenticated role failures `403`.

## Commands

- `npm run dev`: start the API with automatic reload
- `npm start`: start the API in production mode
- `npm run migrate`: apply any pending database migrations
- `npm run create-admin`: interactively provision the first admin account
- `npm test`: run the focused API foundation tests
