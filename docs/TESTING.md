# FloodSafe Test Guide

This document records the test matrix for the legacy FloodSafe 1.x stack and the
FloodSafe 2.0 Express service, with the commands that were actually executed on
the development machine.

## 1. Test matrix

| Layer | Runner | Location | Count |
|---|---|---|---|
| FastAPI API and domain tests | pytest | `backend/tests/` | Blocked before Python starts; prior 64/69 counts are historical and inconsistent |
| React UI and client tests | Vitest + Testing Library | `frontend/src/test/` | 23 passed (2026-12-02 continuation) |
| Express 2.0 service | Vitest + Supertest / Socket.IO client | `server/tests/` | 140 passed across 17 files when run one file per sequential process; ordinary full-suite run is host-resource-limited |
| TypeScript build | `tsc` / `tsc -b` | `frontend/`, `server/` | compile check |
| Production bundle | Vite build | `frontend/` | compile check |

## 2. Legacy backend (FastAPI)

```powershell
cd C:\me\code\floodsafe3\backend
$env:OPENBLAS_NUM_THREADS='1'; $env:OMP_NUM_THREADS='1'
.\.venv\Scripts\python.exe -m pytest -q
```

Historical result previously reported: **64 passed** — 35 legacy API/domain
tests, 20 mocked Express bridge tests, and 9 real cross-service integration
tests. An earlier security note says 69, so historical totals are inconsistent.
Neither result was reproduced in the current audit: the project interpreter
fails before starting Python with “The file cannot be accessed by the system.”
See `docs/FLOODSAFE_2.0_PROGRESS.md`.

Runtime diagnosis on 2026-12-02: `backend/.venv/pyvenv.cfg` points to a
Windows Store `WindowsApps` CPython 3.13.14 path whose `python.exe` and
`python3.exe` are zero-byte aliases. `uv 0.11.4` has no installed managed
runtime. A project-local uv install of available CPython 3.13.12 was attempted
with registry registration disabled, but DNS could not resolve the official
Astral/GitHub distribution hosts. The existing venv was not changed. Exact
retry command:

```powershell
cd C:\me\code\floodsafe3\backend
.\.venv\Scripts\python.exe -m pytest -q
```

Result: process creation fails before pytest starts. No FastAPI tests, including
real Express integration tests, ran in this audit. Existing real integration
cases cover linked active identity/role capping, suspended and role-changed
users, revoked family, changed/removed link, never-linked account, unreachable
authority, foreign service key and PostgreSQL non-writeback. Real timeout and
malformed-body cases are not present in that harness; they remain unverified.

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
- Express 2.0 → FastAPI token bridge (`tests/test_express_bridge.py` and
  `tests/test_express_integration.py`)

### Bridge coverage

`backend/tests/test_express_bridge.py` proves that:

- an Express token with a linked `legacySub` authenticates only after the
  signed `ath`-bound RS256 assertion is accepted by Express introspection;
- the signed Express `appRole` is checked against its compatibility role and
  applied as a least-privilege in-memory PostgreSQL user role;
- an unlinked Express account receives `403`;
- an unknown legacy user receives `401`;
- a wrong secret, wrong issuer, wrong audience, `typ=refresh` or an expired token
  is rejected;
- a revoked/logged-out family, suspended account or changed role returns
  `{active:false}` and FastAPI returns `401`;
- introspection timeout, connection failure, non-200 response or an invalid
  service assertion makes FastAPI fail closed with `503`;
- disabling `EXPRESS_JWT_SECRET` rejects bridged tokens;
- legacy FastAPI-issued tokens continue to work.

`backend/tests/test_express_integration.py` additionally starts the real Express
app (`server/tests/integration/express-authority-harness.ts`) with
`mongodb-memory-server` and a runtime-generated RSA key pair, then drives FastAPI
over live HTTP. It covers active, suspended, role-changed, revoked,
legacy-link-changed and never-linked sessions, plus unreachable-authority and
foreign-key failure. It is skipped only when Node.js or `server/node_modules` is
unavailable.

## 3. Legacy frontend (React)

```powershell
cd C:\me\code\floodsafe3\frontend
$env:NODE_OPTIONS='--max-old-space-size=900'
npm test
npm run build
```

Latest verified result: `20 passed` across 10 files and a successful Vite
production build.

`NODE_OPTIONS` caps the V8 heap because the test run plus TypeScript transform
can exceed the default heap on low-memory machines.

Coverage areas:

- all ten routes render through the shared navigation shell
- API client refresh-and-retry behaviour
- `useApi` loading, error and success states
- telemetry filtering
- role-aware UI behaviour

## 4. Express 2.0 service

```powershell
cd C:\me\code\floodsafe3\server
npm run typecheck
npm test
npm run build
```

Expected result: type-check clean, `65 passed`, and a successful `dist/` build.

The Vitest configuration is `vitest.config.mts` and runs test files in a single
fork with file parallelism disabled, because `mongodb-memory-server` and
Mongoose share global connection state.

### MongoDB test binary

`tests/setup.ts` reuses an installed `mongod` binary when one is found:

1. `MONGOMS_SYSTEM_BINARY`, if already set.
2. `C:\Program Files\MongoDB\Server\9.0\bin\mongod.exe` (and 8.0/7.0).
3. `/usr/bin/mongod` or `/usr/local/bin/mongod`.

If none exists, `mongodb-memory-server` downloads a binary on first run. The
tests never touch the development database; they start an ephemeral instance and
stop it afterwards.

### Test setup

`tests/setup.ts` sets a test-only `JWT_ACCESS_SECRET`, `BCRYPT_ROUNDS=4` (so the
suite stays fast) and disables the global and auth rate limiters. The auth tests
therefore exercise lockout rather than the HTTP limiter. Production enforces
bcrypt cost ≥ 12.

### Coverage areas

| File | Covers |
|---|---|
| `tests/env.test.ts` | defaults, numeric/boolean parsing, MongoDB URI validation, CORS rules, production HTTPS, trust proxy, JWT secret length/placeholder, cookie security, bcrypt floor, token lifetime ranges |
| `tests/auth.test.ts` | registration, duplicate email (case-insensitive), role-injection rejection, password hashing, weak/invalid input, login, timing-equalised unknown user, lockout, suspension, `/me` |
| `tests/session.test.ts` | rotation and hash storage, reuse detection and family revocation, CSRF enforcement, logout/revocation, expired access token, suspension |
| `tests/rbac.test.ts` | the full four-role matrix, `/me` permissions, route denial, DB-role precedence over token role, admin listing, role/status changes, self-modification and last-admin protection, legacy link, audit filtering and secret-free payloads |
| `tests/bridge.test.ts` | access-token claims (`sub`, `legacySub`, `appRole`, `role`, `permissions`, `iss`, `aud`, `typ`, `jti`, `exp`), unlinked accounts, opaque refresh token, forged signature |
| `tests/health.test.ts` | healthy and degraded health, liveness, readiness `200`/`503`, request IDs, malformed JSON, unknown routes |
| `tests/system.test.ts` | Phase 2 capability report, role list, token TTLs, root service description, no secrets |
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

# Register a citizen
$session = Invoke-RestMethod -Method Post `
  -Uri http://localhost:4000/api/v2/auth/register `
  -ContentType 'application/json' `
  -Body '{"name":"Smoke Test","email":"smoke@example.com","password":"Password12345"}'

$headers = @{ Authorization = "Bearer $($session.accessToken)" }
Invoke-RestMethod http://localhost:4000/api/v2/auth/me -Headers $headers
```

Expected:

- `health.status` is `ok`
- `health.checks.mongodb.status` is `up`
- `health/ready` returns `200` with `status: ready`
- `system/info` reports the current service phase and implemented capability
  flags; `gemini` is `true` only when `GEMINI_API_KEY` is configured, while
  `legacyProxy` remains `false`
- registration returns a `REGISTERED_CITIZEN` with `["public:read","ai:use"]`
- `/auth/me` returns the same user

To exercise the bridge, link a legacy id first:

```powershell
# As an administrator
Invoke-RestMethod -Method Patch `
  -Uri "http://localhost:4000/api/v2/admin/users/$userId/legacy-link" `
  -Headers $adminHeaders -ContentType 'application/json' `
  -Body '{"legacyUserId":"1"}'
```

Then use the new access token against FastAPI `/api/auth/me`.

## 6. Historical verified run

| Check | Result |
|---|---|
| `pytest -q` (backend) | 46 passed |
| `npm test` (frontend) | 16 passed across 8 files |
| `npm run build` (frontend) | succeeded |
| `npm run typecheck` (server) | clean |
| `npm test` (server) | 65 passed across 9 files |
| `npm run build` (server) | succeeded |
| `npm audit` (server) | 0 vulnerabilities |
| Live smoke test against a temporary `mongod` | health `ok`, Mongo `up`, readiness `ready` |

## 7. Historical FloodSafe 2.0 verification (2026-11-30)

- Express: `npm test` — **97 passed across 13 files**. The 8-test realtime
  suite covers authentication, role-derived rooms, incident-room authorization,
  safe alert/team/incident projections, role change revocation, and expiration
  followed by refreshed-token reconnect.
- Express typecheck and production build passed separately with memory-capped
  TypeScript Go runtime settings.
- Gemini suite: **12 passed**, including mocked structured generation,
  malformed provider output, timeout/service fallback, access control,
  incident ownership, rate limiting, and no-dispatch behavior.
- Frontend at that milestone: **16 passed across 8 files**; production build passed.
- FastAPI pytest was attempted but is **environment-blocked**, not passed; see
  `docs/FLOODSAFE_2.0_PROGRESS.md` for exact interpreter evidence.

## 8. Final audit verification (latest: 2026-12-02 continuation)

The latest exact results are recorded in `docs/FINAL_ACCEPTANCE_REPORT.md` and
`docs/FLOODSAFE_2.0_PROGRESS.md`. Every Express test file passed in a separate,
sequential Vitest process with default fork isolation: **17 files, 140 passed,
0 skipped, 0 failed**. From `server/`, the command pattern was:

```powershell
$env:MONGOMS_VERSION='9.0.4'
$env:NODE_OPTIONS='--max-old-space-size=384 --max-semi-space-size=8'
npm.cmd test -- --maxWorkers=1 tests/<file>.test.ts
```

The installed system mongod is MongoDB 9.0.4 Win32 x64. A direct low-memory
MongoMemoryServer probe started and stopped it cleanly; the temp dbpath was
writable. No downloaded binary was present in the configured cache, and the
x64 Visual C++ runtime is installed. A full-suite `npm.cmd test` still
fails on this host: it reported the Windows “paging file is too small” error
loading bcrypt, `EPERM` reading `parseurl/index.js`, and worker `spawn UNKNOWN`
errors. At measurement, 0.45 GB physical memory and 1.60 GB pagefile were
available (86% memory load). An earlier thread-pool attempt reported **31
passed and 109 skipped** because suite-level `beforeAll` database startup
failed; those skips were automatic and the repository contains no explicit
`.skip` tests. Per-file execution avoids accumulated worker pressure without
changing assertions.

Express typecheck/build and frontend tests/build passed separately. FastAPI is
blocked in the current Windows runtime. Offline audits passed; no hosted or
penetration test was run. The earlier one-process attempts included a MongoDB
`fassert()` with exit code `3221226505`, Node WebAssembly out-of-memory, and
TypeScript-Go `VirtualAlloc` errno 1455. The `fassert()` was not reproduced by
the isolated mongod probe; its exact inner cause is unavailable.

The latest Express typecheck and production build each passed separately under
reduced-memory PowerShell environment settings recorded in
`docs/FLOODSAFE_2.0_PROGRESS.md`. FastAPI's exact attempted command was
`.\\.venv\\Scripts\\python.exe -m pytest -q` from `backend/`; it exits before
Python starts with “The file cannot be accessed by the system.”

## 9. Remaining test work

- End-to-end browser tests against the Express gateway (Phase 6)
- Distributed rate limiting across multiple instances
- Load, soak or penetration testing
- CI execution on a clean machine
# Phase 3 checks

From `server/`, run `npm test`, `npm run typecheck`, and `npm run build`.
`tests/operations.test.ts` exercises citizen reporting/privacy, assignment
concurrency, station reference validation/failures, audit creation and incident
status transitions using MongoDB Memory Server and mocked HTTP responses.

### Phase 6 frontend checks

Run `npm test` and `npm run build` from `frontend/`. The new
`expressAuth.test.tsx` checks Express login, role mapping and absence of a
JavaScript refresh token; `apiRefresh.test.tsx` covers CSRF headers and retry;
`operationsV2Panel.test.tsx` checks citizen reporting and hidden management
controls. Exact final results are in the progress report.
