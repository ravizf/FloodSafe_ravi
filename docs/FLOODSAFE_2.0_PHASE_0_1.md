# FloodSafe 2.0 — Phase 0 and Phase 1 Report

- **Branch:** `feature/floodsafe-2.0`
- **Baseline:** `main` @ `6509030`
- **Status:** Phase 1 complete; Phase 2 not started
- **Date:** 2026-11-29

## 1. Approved decisions

1. Strangler-style coexistence.
2. Keep the React + TypeScript frontend.
3. Keep FastAPI + PostgreSQL for legacy, ML and spatial functionality.
4. Add Node.js + Express + TypeScript as the main 2.0 API gateway.
5. Use MongoDB + Mongoose for new 2.0 domain modules.
6. Express is the single authentication issuer in Phase 2.
7. Four roles: Administrator, Emergency Authority, Field Responder, Registered
   Citizen.
8. EventEmitter + Socket.IO for realtime alerts and notifications.
9. Gemini with mock mode by default and human approval for advisory drafts.
10. Preserve all ten existing frontend routes.
11. Local MongoDB for development, MongoDB Atlas for deployment.
12. MVP-first implementation.

## 2. What Phase 1 adds

The new `server/` service contains:

- Express 5 application factory and process entry point
- TypeScript strict configuration
- Zod-validated environment configuration
- Mongoose connection and database status module
- Liveness, health and readiness endpoints
- Consistent error envelope, request IDs and 404 handling
- Helmet, CORS, compression and baseline rate limiting
- Pino structured logging with redaction
- Graceful shutdown on `SIGINT`/`SIGTERM`
- Vitest + Supertest tests, including a real `mongodb-memory-server` connection
- Service README, environment template and architecture decision records

## 3. What Phase 1 does not add

- No authentication, JWT, refresh tokens or bcrypt
- No RBAC or user model
- No Mongoose domain models or CRUD
- No Socket.IO or EventEmitter
- No Gemini or AI provider
- No legacy FastAPI proxy
- No frontend changes

`GET /api/v2/system/info` reports these capabilities as `false`.

## 4. Architecture

```text
React SPA (unchanged, port 5173)
  |
  |-- /api/* ----------> FastAPI (unchanged, port 8000) -> PostgreSQL
  |
  +-- /api/v2/* -------> Express 2.0 gateway (new, port 4000) -> MongoDB
```

Phase 1 only exposes the Express foundation. The legacy path remains untouched.

## 5. Folder structure

```text
server/
+-- src/
|   +-- app.ts
|   +-- server.ts
|   +-- config/
|   |   +-- env.ts
|   |   +-- database.ts
|   +-- controllers/
|   |   +-- health.controller.ts
|   |   +-- system.controller.ts
|   +-- routes/
|   |   +-- index.ts
|   |   +-- health.routes.ts
|   |   +-- system.routes.ts
|   +-- services/
|   |   +-- health.service.ts
|   +-- middleware/
|   |   +-- cors.ts
|   |   +-- error-handler.ts
|   |   +-- rate-limit.ts
|   |   +-- request-id.ts
|   |   +-- request-logger.ts
|   +-- models/          # Phase 3 placeholder
|   +-- auth/            # Phase 2 placeholder
|   +-- realtime/        # Phase 4 placeholder
|   +-- ai/              # Phase 5 placeholder
|   +-- types/
|   +-- utils/
+-- tests/
+-- .env.example
+-- package.json
+-- tsconfig.json
+-- tsconfig.test.json
+-- vitest.config.mts
```

## 6. Installation and run commands

```powershell
cd C:\me\code\floodsafe3\server
Copy-Item .env.example .env
npm install

# Local MongoDB Windows service (Administrator PowerShell)
Start-Service MongoDB

npm run dev
```

The service listens on <http://localhost:4000>.

## 7. Environment variables

See `server/.env.example`. Required values:

- `MONGODB_URI`
- `PORT`
- `CORS_ORIGINS`
- `NODE_ENV`
- `LOG_LEVEL`

Optional values:

- `HOST`
- `API_PREFIX`
- `MONGODB_SERVER_SELECTION_TIMEOUT_MS`
- `TRUST_PROXY`
- `RATE_LIMIT_ENABLED`
- `RATE_LIMIT_WINDOW_MS`
- `RATE_LIMIT_MAX`
- `SHUTDOWN_TIMEOUT_MS`
- `SERVICE_NAME`
- `SERVICE_VERSION`

No secrets are committed.

## 8. Endpoints

| Method | Path | Result |
|---|---|---|
| `GET` | `/` | Service description and links |
| `GET` | `/api/v2/health` | `200`; `ok` or `degraded` |
| `GET` | `/api/v2/health/live` | `200` while the process is alive |
| `GET` | `/api/v2/health/ready` | `200` when MongoDB is up; `503` otherwise |
| `GET` | `/api/v2/system/info` | Phase and capability report |

## 9. Verification

Run from `server/`:

```powershell
npm run typecheck
npm test
npm run build
```

Recorded results on the development machine:

| Check | Result |
|---|---|
| `npm run typecheck` (server) | clean |
| `npm test` (server) | 22 passed across 5 files |
| `npm run build` (server) | succeeded |
| `pytest -q` (legacy backend) | 35 passed |
| `npm test` (legacy frontend) | 16 passed across 8 files |
| `npm run build` (legacy frontend) | succeeded |
| Live smoke test against a temporary `mongod` | health `ok`, MongoDB `up`, readiness `ready`, auth/Socket.IO/Gemini `false` |

The MongoDB integration test uses `mongodb-memory-server`, reusing an installed
`mongod` binary when one is present. The full matrix and coverage map are in
`docs/TESTING.md`.

## 10. Known issues and limitations

- MongoDB is installed as a Windows service but was stopped during the audit;
  it must be started before `npm run dev`.
- The rate limiter is in-process and is not distributed.
- `mongodb-memory-server` reuses an installed `mongod` when present and may
  download a binary on first run otherwise.
- No CI workflow has been added yet.
- Phase 2 authentication, RBAC, audit logging and the FastAPI bridge are now
  implemented; see [`FLOODSAFE_2.0_PHASE_2.md`](FLOODSAFE_2.0_PHASE_2.md).
  The bridge hardening (token introspection with RS256 service assertions) is
  recorded in [`SECURITY.md`](SECURITY.md) and
  [`FINAL_ACCEPTANCE_REPORT.md`](FINAL_ACCEPTANCE_REPORT.md).
- Legacy FastAPI `/api/auth` endpoints remain enabled during the staged
  migration; Express is the frontend's issuer but not yet the only issuer.

## 11. Preservation of existing functionality

- No file under `backend/` or `frontend/src/` was modified for Phase 1.
- All ten existing frontend routes remain defined in
  `frontend/src/App.tsx`.
- The existing FastAPI API, PostgreSQL schema, ML pipeline and tests are
  unchanged.
- The new service is additive and runs on a separate port and path prefix.

## 12. Next phase

Phase 2 added Express authentication, JWT access/refresh rotation, bcrypt,
four-role RBAC, audit logging and the FastAPI token bridge. Later phases added
the operational, realtime, AI, frontend and deployment work. See
[`FLOODSAFE_2.0_PROGRESS.md`](FLOODSAFE_2.0_PROGRESS.md) for the current
status; FastAPI bridge revocation and the staged legacy-auth cutover are
tracked in [`SECURITY.md`](SECURITY.md).
