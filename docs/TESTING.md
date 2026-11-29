# FloodSafe Test Guide

This document records the test matrix for the legacy FloodSafe 1.x stack and the
new FloodSafe 2.0 Phase 1 Express service, with the commands that were actually
executed on the development machine.

## 1. Test matrix

| Layer | Runner | Location | Count |
|---|---|---|---|
| FastAPI API and domain tests | pytest | `backend/tests/` | 35 |
| React UI and client tests | Vitest + Testing Library | `frontend/src/test/` | 16 |
| Express Phase 1 foundation | Vitest + Supertest | `server/tests/` | 22 |
| TypeScript build | `tsc` / `tsc -b` | `frontend/`, `server/` | compile check |
| Production bundle | Vite build | `frontend/` | compile check |

## 2. Legacy backend (FastAPI)

```powershell
cd C:\me\code\floodsafe3\backend
$env:OPENBLAS_NUM_THREADS='1'; $env:OMP_NUM_THREADS='1'
.\.venv\Scripts\python.exe -m pytest -q
```

Expected result: `35 passed`.

The API tests use an in-memory SQLite database and do not modify the local
PostgreSQL database. The OpenBLAS/OMP thread limits avoid a slow BLAS thread
startup on Windows.

Coverage areas:

- health and platform status
- authentication, refresh rotation, lockout and rate limiting
- stations, readings and telemetry
- zones and map features
- dashboard aggregation
- predictions and simulations
- operations CRUD
- advisories and CAP preview
- citizen reports
- data management and provenance
- IoT ingestion and idempotency
- notification sandbox delivery

## 3. Legacy frontend (React)

```powershell
cd C:\me\code\floodsafe3\frontend
$env:NODE_OPTIONS='--max-old-space-size=900'
npm test
npm run build
```

Expected result: `16 passed` and a successful Vite production build.

`NODE_OPTIONS` caps the V8 heap because the test run plus TypeScript transform
can exceed the default heap on low-memory machines.

Coverage areas:

- all ten routes render through the shared navigation shell
- API client refresh-and-retry behaviour
- `useApi` loading, error and success states
- telemetry filtering
- role-aware UI behaviour

## 4. Express Phase 1 service

```powershell
cd C:\me\code\floodsafe3\server
npm run typecheck
npm test
npm run build
```

Expected result: type-check clean, `22 passed`, and a successful `dist/` build.

The Vitest configuration is `vitest.config.mts` and runs test files in a single
fork with file parallelism disabled, because `mongodb-memory-server` and
Mongoose share global connection state.

### MongoDB test binary

`tests/setup.ts` reuses an installed `mongod` binary when one is found:

1. `MONGOMS_SYSTEM_BINARY`, if already set.
2. `C:\Program Files\MongoDB\Server\9.0\bin\mongod.exe` (and 8.0/7.0).
3. `/usr/bin/mongod` or `/usr/local/bin/mongod`.

If none exists, `mongodb-memory-server` downloads a binary on first run. The
Phase 1 tests never touch the development database; they start an ephemeral
instance and stop it afterwards.

### Phase 1 coverage areas

| File | Covers |
|---|---|
| `tests/env.test.ts` | defaults, numeric/boolean parsing, MongoDB URI validation, CORS wildcard/path/trailing-slash rules, production HTTPS rule, trust-proxy parsing |
| `tests/health.test.ts` | healthy and degraded health, liveness, readiness `200`/`503`, request IDs, malformed JSON, unknown routes |
| `tests/system.test.ts` | capability report (`auth`, `socketIO`, `gemini` reported as `false`), root service description, no secrets in the payload |
| `tests/error-handler.test.ts` | `AppError` status/code/details, unknown-error redaction, 404 envelope |
| `tests/mongo.test.ts` | real Mongoose connect through `mongodb-memory-server`, readiness through HTTP, clean disconnect |

## 5. Manual smoke test

With MongoDB running:

```powershell
cd C:\me\code\floodsafe3\server
npm run dev
```

Then:

```powershell
Invoke-RestMethod http://localhost:4000/api/v2/health
Invoke-RestMethod http://localhost:4000/api/v2/health/ready
Invoke-RestMethod http://localhost:4000/api/v2/system/info
```

Expected:

- `health.status` is `ok`
- `health.checks.mongodb.status` is `up`
- `health/ready` returns `200` with `status: ready`
- `system/info` reports `phase: phase-1-foundation` and `authentication`,
  `socketIO` and `gemini` as `false`

## 6. Last verified run

| Check | Result |
|---|---|
| `pytest -q` (backend) | 35 passed |
| `npm test` (frontend) | 16 passed across 8 files |
| `npm run build` (frontend) | succeeded |
| `npm run typecheck` (server) | clean |
| `npm test` (server) | 22 passed across 5 files |
| `npm run build` (server) | succeeded |
| Live smoke test against a temporary `mongod` | health `ok`, Mongo `up`, readiness `ready` |

## 7. What is not tested yet

- Express authentication, RBAC and refresh rotation (Phase 2)
- Mongoose domain models and CRUD (Phase 3)
- Socket.IO/EventEmitter delivery (Phase 4)
- Gemini provider and guardrails (Phase 5)
- End-to-end browser tests against the Express gateway (Phase 6)
- Load, soak or penetration testing
- CI execution on a clean machine
