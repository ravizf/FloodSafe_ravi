# FloodSafe - Urban Flood Risk Prediction & Emergency Management System

**Academic B.Tech CSE project** - React + TypeScript + FastAPI + PostgreSQL

> **Disclaimer:** FloodSafe is an academic flood-risk management project. Demonstration data and
> simulations are used where live integrations are unavailable. It is not an operational
> emergency-warning system.

---

## 1. What this project is

FloodSafe is a full-stack command-centre prototype for urban flood risk. It combines:

- a **React 18 / TypeScript** single-page application with ten working pages;
- a FloodSafe 2.0 Express/MongoDB service for central authentication, RBAC,
  audited flood alerts, incidents, response teams, realtime updates and
  backend-only advisory AI, integrated into the existing operations page;
- a **FastAPI** REST API with JWT authentication and role-based write access;
- a **PostgreSQL 16** relational database managed with Alembic migrations;
- a transparent, explainable **weighted-index risk engine**, with an optional trained classifier;
- a conceptual **scenario simulator** with stored runs;
- emergency operations, bilingual advisories and community reporting workflows;
- **keyless live adapters** for Open-Meteo weather/rainfall, NASA POWER, NASA GIBS metadata and USGS gauges;
- authenticated **IoT ingestion** with batch validation and SHA-256 idempotency receipts;
- an audited **notification sandbox** (local `.eml` outbox and mock SMS sink);
- optional **PostGIS** spatial SQL with a portable GeoJSON fallback; locally verified with PostGIS 3.7
  on a user-space PostgreSQL 16 cluster (currently OS-blocked by Smart App Control, so the same
  database reports `geojson-fallback`), and reported honestly wherever the extension is unavailable;
- a **Scikit-learn training pipeline** trained and evaluated on a real public flood dataset (NYC
  FloodNet street-flood detections + Open-Meteo ERA5-Land weather), with the weighted baseline
  remaining the default engine.

The project deliberately separates **IMPLEMENTED AND VERIFIED**, **SANDBOX**, **FALLBACK**,
**NOT CONFIGURED** and **BLOCKED BY EXTERNAL REQUIREMENT** capabilities.
No accuracy metric, live integration or operational alerting capability is invented.

### Demo basin and data provenance

The demonstration data covers a fictionalised Nagpur study area. Station names, coordinates,
zones, telemetry, rainfall, shelters, units, routes, incidents and advisories are synthetic.
The map is a real Leaflet/OpenStreetMap canvas, but every feature is a demonstration record.
The optional ML model is the exception: it is trained on external **observed** flood data
(NYC FloodNet) and real ERA5-Land weather, never on the synthetic Nagpur records.

- Generated telemetry and rainfall rows carry `source = SIMULATED`.
- Predictions and simulation runs carry `data_provenance = SCENARIO`.
- The dashboard displays `SIMULATED DEMONSTRATION DATA`.
- `GET /api/health`, `/api/system/info` and `/api/data-management/stats` report integration and
  PostGIS status honestly.

---

## 2. Ten working pages

| # | Page | Route | What works |
|---|------|-------|-----------|
| 1 | Command Dashboard | `/` | KPIs, risk distribution, rainfall/stage charts, recent readings, advisories, system health |
| 2 | Tactical GIS Map | `/map` | Leaflet map, layer toggles, zone/station/shelter/unit/route/report features, detail panel |
| 3 | Basin Telemetry | `/telemetry` | Station index, search/status filters, stage hydrograph, thresholds, manual readings, station CRUD, CSV export |
| 4 | Flood Prediction | `/prediction` | Eight-factor explainable assessment, optional ML classifier selector, per-factor contributions, classifier probabilities and model card, affected zones, history |
| 5 | Surge Simulator | `/simulator` | Presets, driver sliders, advanced catchment parameters, peak stage, runoff volume, hourly timeline, stored runs |
| 6 | Emergency Operations | `/operations` | Full create/read/update/delete for incidents, shelters, response units and evacuation routes, persisted checklists |
| 7 | CAP Advisories | `/advisories` | Bilingual advisory feed, filters, acknowledgement, CAP-inspired XML preview, advisory creation, sandbox email/SMS dispatch |
| 8 | Community Safety | `/community` | Public waterlogging report form, verification/rejection queue, preparedness guidance |
| 9 | Data Management | `/data` | Live/simulated adapters with per-adapter sync, provider and sensor health, IoT ingestion policy, provenance breakdown, PostGIS and ML capability status |
| 10 | System Architecture | `/architecture` | Layered architecture, live runtime metadata from `/system/status`, status matrix, methodology weights, technology stack |

All ten routes are lazy-loaded with `React.lazy` and `Suspense`, so each page ships as its own
JavaScript chunk. Public reads work without authentication. Public writes are limited to citizen
report submission and advisory acknowledgement; all other writes require a role.

---

## 3. Documentation index

| Document | Contents |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | End-to-end pipeline, component architecture, authentication sequence, implementation status |
| [docs/ER_DIAGRAM.md](docs/ER_DIAGRAM.md) | Complete Mermaid ER diagram, relationships, indexes and constraints |
| [docs/API.md](docs/API.md) | Every endpoint, role matrix, request examples, error format and demo login instructions |
| [docs/SETUP.md](docs/SETUP.md) | Full local setup for the legacy stack and the FloodSafe 2.0 Express service |
| [docs/TESTING.md](docs/TESTING.md) | Test matrix, commands and expected results |
| [docs/SECURITY.md](docs/SECURITY.md) | Implemented controls, threat model and Phase 3+ security plan |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Existing Render preparation and planned 2.0 topology |
| [docs/CAPSTONE_SYLLABUS_MAPPING.md](docs/CAPSTONE_SYLLABUS_MAPPING.md) | Syllabus concept-to-code mapping |
| [docs/FLOODSAFE_2.0_PHASE_0_1.md](docs/FLOODSAFE_2.0_PHASE_0_1.md) | Phase 0/1 decisions, architecture, verification and known issues |
| [docs/FLOODSAFE_2.0_PHASE_2.md](docs/FLOODSAFE_2.0_PHASE_2.md) | Phase 2 authentication, RBAC, audit and FastAPI bridge |
| [docs/FLOODSAFE_2.0_PROGRESS.md](docs/FLOODSAFE_2.0_PROGRESS.md) | Verified milestones, exact tests, and next steps |
| [docs/FLOODSAFE_2.0_PHASE_3.md](docs/FLOODSAFE_2.0_PHASE_3.md) | MongoDB operational APIs, RBAC, and consistency limits |
| [docs/FLOODSAFE_2.0_PHASE_4.md](docs/FLOODSAFE_2.0_PHASE_4.md) | Socket.IO authentication, event scopes and tests |
| [docs/FLOODSAFE_2.0_PHASE_5.md](docs/FLOODSAFE_2.0_PHASE_5.md) | Gemini AI safety and backend integration |
| [docs/FLOODSAFE_2.0_PHASE_6.md](docs/FLOODSAFE_2.0_PHASE_6.md) | Authentication, operations, realtime and AI frontend integration |
| [docs/FLOODSAFE_2.0_PHASE_7.md](docs/FLOODSAFE_2.0_PHASE_7.md) | Security review and regression results |
| [docs/FLOODSAFE_2.0_PHASE_8.md](docs/FLOODSAFE_2.0_PHASE_8.md) | Deployment readiness; no deployment performed |
| [docs/ADR/](docs/ADR/) | Architecture decision records for coexistence, auth authority and data ownership |

Interactive API documentation is also served by the running backend at
<http://localhost:8000/docs> and <http://localhost:8000/redoc>.

---

## 4. Technology stack

**Frontend:** React 18.3, TypeScript 5.7 (strict), Vite 5.4, Tailwind CSS 3.4, Lucide React,
Recharts 2.15, React Leaflet 4.2, Vitest 2.1 and Testing Library.

**Backend:** Python 3.13, FastAPI 0.115, Pydantic v2, SQLAlchemy 2, Alembic 1.14, python-jose JWT,
bcrypt, psycopg2, pandas / NumPy / Scikit-learn (ML pipeline only).

**Database:** PostgreSQL 16. GeoJSON is stored in portable JSON columns; optional PostGIS
(`geometry(MultiPolygon, 4326)`, `geometry(LineString, 4326)` and GiST indexes) is enabled only when
the extension is available. A portable PostGIS cluster is prepared for local use; Windows Smart App
Control can block the unsigned `postgis-3.dll`, in which case the API reports `geojson-fallback` and
the portable spatial path remains active.

**Platform integrations (all keyless or sandbox-first):** Open-Meteo, NASA POWER, NASA GIBS metadata
and USGS NWIS adapters; authenticated IoT ingestion; local `.eml` email outbox and mock SMS sink;
in-process rate limiting, refresh-token rotation and account lockout.

### FloodSafe 2.0 (Phase 2)

The additive 2.0 service lives in [`server/`](server/README.md). It runs on port `4000` under
`/api/v2`; the current frontend uses it for authentication. Legacy FastAPI
login/token endpoints remain reachable for compatibility, so Express is not
yet the only issuer across the whole application. See the final acceptance
report for bridge revocation and test limitations.

Phase 1 delivered the Node.js + Express + TypeScript foundation: MVC structure, Zod-validated
environment configuration, MongoDB/Mongoose connection, liveness/health/readiness endpoints,
consistent error handling, structured logging and tests.

Phase 2 adds:

- Mongoose `User`, `RefreshToken` and `AuditLog` models.
- bcrypt password hashing, account lockout and a dedicated auth rate limiter.
- 15-minute HS256 access tokens and rotating, hashed refresh tokens with families and reuse
  detection.
- httpOnly refresh cookies and double-submit CSRF protection.
- A central four-role permission matrix (`ADMINISTRATOR`, `EMERGENCY_AUTHORITY`,
  `FIELD_RESPONDER`, `REGISTERED_CITIZEN`) enforced server-side.
- Append-only audit logging for authentication and administrative actions.
- A FastAPI token bridge: Express tokens with a linked `legacySub` are accepted by the legacy API,
  while legacy FastAPI tokens keep working.
- `npm run seed:admin` for bootstrapping an administrator.

Phase 2 delivered authentication, RBAC, audit and the FastAPI token bridge.
Phase 3 operational APIs, Phase 4 authenticated real-time events, and the Phase
5 backend Gemini assistant are implemented. The legacy proxy and full frontend
integration remain in later phases. See the
[Phase 2](docs/FLOODSAFE_2.0_PHASE_2.md),
[Phase 3](docs/FLOODSAFE_2.0_PHASE_3.md),
[Phase 4](docs/FLOODSAFE_2.0_PHASE_4.md), and
[Phase 5](docs/FLOODSAFE_2.0_PHASE_5.md) reports.

---

## 5. Repository structure

```text
floodsafe3/
+-- backend/
|   +-- app/
|   |   +-- api/            # auth, dashboard, stations, zones, map, operations,
|   |   |                   # advisories, predictions, citizen, data, ingest, ml,
|   |   |                   # notifications, system
|   |   +-- core/           # configuration, constants, JWT dependencies, security, rate limiting
|   |   +-- database/       # session, seed data, demo timestamp refresh, PostGIS probes, verification
|   |   +-- models/         # SQLAlchemy 2 ORM models
|   |   +-- prediction/     # explainable engine and scenario simulator
|   |   +-- schemas/        # Pydantic request/response models
|   |   +-- services/       # dashboard, map, serializers, data adapters, geo, ingestion,
|   |   |                   # ML registry, notification dispatch, platform status
|   |   +-- main.py         # FastAPI application factory
|   +-- migrations/         # Alembic revisions (initial schema, optional PostGIS, integrity, platform)
|   +-- ml/                 # training pipeline, dataset generator, model card, local artefacts
|   +-- tests/              # 35 pytest tests
|   +-- var/                # generated sandbox outbox / logs (git-ignored)
|   +-- alembic.ini
|   +-- Dockerfile
|   +-- requirements.txt
+-- docs/
|   +-- API.md
|   +-- ARCHITECTURE.md
|   +-- ER_DIAGRAM.md
|   +-- SETUP.md
|   +-- TESTING.md
|   +-- SECURITY.md
|   +-- DEPLOYMENT.md
|   +-- CAPSTONE_SYLLABUS_MAPPING.md
|   +-- FLOODSAFE_2.0_PHASE_0_1.md
|   +-- FLOODSAFE_2.0_PHASE_2.md
|   +-- ADR/
+-- server/
|   +-- src/                # Express app, config, auth, controllers, routes, middleware
|   +-- tests/              # Vitest + Supertest tests
|   +-- .env.example
|   +-- package.json
|   +-- README.md
+-- frontend/
|   +-- src/
|   |   +-- components/     # layout, shared UI system, login modal
|   |   +-- hooks/          # useApi, useAuth
|   |   +-- pages/          # ten lazy-loaded pages
|   |   +-- services/       # typed API client with refresh rotation
|   |   +-- test/           # Vitest setup and 16 tests
|   |   +-- types/          # shared API types
|   |   +-- utils/          # formatting, classnames
|   +-- .env.example
|   +-- Dockerfile
|   +-- index.html
|   +-- nginx.conf
|   +-- package.json
|   +-- vite.config.ts
+-- .env.example
+-- .gitignore
+-- docker-compose.yml
+-- README.md
```

---

## 6. Quick start on Windows (PowerShell)

### 6.1 Prerequisites

- Python 3.11+ (tested with 3.13)
- Node.js 20+ (tested with 24)
- PostgreSQL 16 running on `localhost:5432`
- npm
- Optional: Docker Desktop (the Compose stack is included but was not executed locally)

### 6.2 Create the database

```powershell
# If psql is on PATH; enter your PostgreSQL password when prompted:
psql -U postgres -c "CREATE DATABASE floodsafe;"
```

The local demo defaults are `postgres` / `postgres` for user and password. Change them in
`backend/.env` if your installation differs.

### 6.3 Backend

```powershell
cd C:\me\code\floodsafe3\backend

# First time only: create and activate a virtual environment
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# First time only: install dependencies
python -m pip install --upgrade pip
pip install -r requirements.txt

# Configure environment from the tracked template (keeps an existing .env)
if (-not (Test-Path .env)) { Copy-Item ..\.env.example .env }
# Edit .env if your PostgreSQL password differs.
# Replace SECRET_KEY with a local random value before sharing a demo.

# Apply migrations and seed synthetic demonstration data
alembic upgrade head
python -m app.database.seed

# Run the API
python -m uvicorn app.main:app --reload --port 8000
```

API documentation: <http://localhost:8000/docs>  
Health check: <http://localhost:8000/api/health>

If PowerShell blocks activation, run:

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

Alternatively, skip activation and call the interpreter directly:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m app.database.seed
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Generate a stronger local secret with:

```powershell
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Paste the output as `SECRET_KEY` in `backend/.env`. Never commit `.env`.

### 6.4 Frontend

Open a **second** PowerShell window:

```powershell
cd C:\me\code\floodsafe3\frontend

# First time only: install the locked dependency tree
npm ci --legacy-peer-deps

# Optional local environment file (only contains VITE_API_BASE_URL)
if (-not (Test-Path .env)) { Copy-Item .env.example .env }

npm run dev
```

Open <http://localhost:5173>. Vite proxies `/api` to `http://localhost:8000`.

### 6.5 Demo accounts

| Username | Password | Role | Permissions |
|----------|----------|------|-------------|
| `admin` | `Admin@123` | ADMIN | Full read/write and deletes, user management |
| `responder` | `Responder@123` | RESPONDER | Operational writes and reviews, no admin deletes |
| `viewer` | `Viewer@123` | VIEWER | Read-only |

All accounts and credentials are demonstration-only and are seeded as bcrypt hashes.

### 6.6 Refresh demonstration timestamps

Seeded telemetry can become stale if the project is demonstrated weeks later. This command shifts
the existing synthetic records forward so the newest reading is current, while preserving relative
history. It does not import live data.

```powershell
cd C:\me\code\floodsafe3\backend
.\.venv\Scripts\python.exe -m app.database.refresh
```

Every refreshed row remains labelled `SIMULATED` or `SCENARIO`.

---

## 7. Testing and build results

All results below were produced by the verification run recorded for this submission.

### Backend tests

```powershell
cd C:\me\code\floodsafe3\backend
.\.venv\Scripts\python.exe -m pytest -q
```

**Result:** `35 passed`. The API tests use an in-memory SQLite database and do not modify the
PostgreSQL demonstration database. On a memory-constrained machine, set
`OPENBLAS_NUM_THREADS=1` and `OMP_NUM_THREADS=1` before running pytest to keep the numeric libraries
within the available RAM.

### Frontend tests

```powershell
cd C:\me\code\floodsafe3\frontend
$env:NODE_OPTIONS='--max-old-space-size=900'
npm test
```

**Result:** `8 test files passed, 16 tests passed` (advisories, API refresh rotation, community,
dashboard, navigation, platform panels, telemetry, `useApi`).

### TypeScript and production build

```powershell
cd C:\me\code\floodsafe3\frontend
npx tsc -b
$env:NODE_OPTIONS='--max-old-space-size=1024'
npm run build
```

**Result:** strict TypeScript check passed; Vite production build succeeded (2244 modules),
emitting route-level chunks and vendor chunks.

| Asset | Minified | Gzip |
|---|---:|---:|
| Entry `index-*.js` | 45.35 kB | 13.78 kB |
| React vendor chunk | 163.89 kB | 53.45 kB |
| Charts vendor chunk | 447.20 kB | 118.04 kB |
| Maps vendor chunk | 155.21 kB | 45.30 kB |
| Icons vendor chunk | 34.63 kB | 7.25 kB |
| Dashboard route chunk | 13.80 kB | 4.40 kB |
| Telemetry route chunk | 22.65 kB | 6.44 kB |
| GIS route chunk | 26.43 kB | 7.27 kB |
| Prediction route chunk | 28.70 kB | 7.48 kB |
| Operations route chunk | 28.55 kB | 7.08 kB |
| Data / Architecture / Advisories | 16.71-16.87 kB each | 5.18-5.54 kB each |
| Other route chunks | 12.48-15.94 kB each | 4.25-4.84 kB each |
| CSS | 57.49 kB | 14.94 kB |

Before splitting, the single application bundle was about 999 kB minified (~272 kB gzip). The
dashboard first load is now about 705 kB minified (~197 kB gzip); the GIS map library loads only
with `/map`, and the remaining pages load their own chunks on demand.

### Route and role verification

- All ten routes were opened against the production preview build.
- Every page rendered its heading and data with **0 console errors** and no stuck loading fallback.
- **ADMIN:** create controls enabled and delete buttons visible.
- **RESPONDER:** write controls enabled, delete buttons hidden.
- **VIEWER:** write controls are hidden and a "Read-only role" label is shown; delete buttons are hidden.
- API checks: VIEWER `POST /api/shelters` -> `403`; RESPONDER `DELETE /api/incidents/{id}` -> `403`;
  VIEWER delete -> `403`; ADMIN delete of a missing record -> `404`. Delete policy is now
  ADMIN-only in both layers.
- A 16-endpoint public smoke test returned HTTP 200 for every request, including `/health`,
  `/dashboard/summary`, `/map/geojson`, `/stations`, `/shelters`, `/citizen-reports`,
  `/data-management/stats`, `/predictions/methodology` and `/system/info`.
- `/stations/1/readings?hours=720&limit=5&offset=5` returned 5 items with `total: 56`, confirming
  pagination. Because the seeded telemetry ends on 18 Nov 2026, the endpoint's default 24-hour
  window returns 0 rows today; request an explicit `hours` window (maximum 720) to read stored history.
- The prediction page rendered the factor-contribution rationale, the engine selector, the optional
  classifier status panel and the model's real dataset provenance; model metrics are shown only when
  an artifact is present. The GIS page rendered the severity, shelter, sensor and incident filters, the
  expanded legend and demo coordinates on feature selection.
- Platform verification: `/system/status`, `/data-sources/health`, `/ingest/status`, `/ml/status`,
  `/notifications/status` and `/map/spatial/capabilities` returned their honest capability objects;
  `alembic current` reports `0005_postgis_spatial_layer (head)`; `app.database.verify` reports
  `status: OK` with zero integrity violations.
- Notification dispatch was exercised against the local sandbox only; no SMTP or SMS gateway was
  contacted, and `live_send_enabled` reports `false`.
- CORS preflight from `http://localhost:4173` returned `Access-Control-Allow-Origin` for that origin;
  API responses carried `Cache-Control: no-store`.
- PostgreSQL 16.14 is connected; `postgis` is reported as `false` on this machine.

---

## 8. Database and geospatial storage

### Migrations

Five Alembic revisions are included:

1. `700ac9147f46_initial_schema.py` - all relational tables, constraints and indexes.
2. `0002_optional_postgis.py` - **optional** PostGIS enhancement. It detects whether the `postgis`
   extension is available. If it is not, it prints a notice and exits without failing.
3. `0003_integrity_constraints.py` - database-level checks for operational data (shelter occupancy,
   incident severity/status, station stage ordering, zone area/population, route distance and unit
   personnel). These mirror the API validation and protect records written by scripts.
4. `0004_platform_extensions.py` - **additive** platform tables for refresh-token families, login
   attempts, notification deliveries, ingest receipts and provider sync runs. No existing column is
   dropped or rewritten; the downgrade removes only the new tables.
5. `0005_postgis_spatial_layer.py` - **optional** native spatial layer. When PostGIS is present it
   adds geometry columns to zones, routes, shelters, stations and citizen reports, creates GiST
   indexes, installs sync triggers and backfills existing GeoJSON; otherwise it logs a notice and
   exits without failing.

Two equivalent local paths are supported:

- **Port 5433 (verified, currently OS-blocked):** a user-space PostgreSQL 16.14 cluster with
  PostGIS 3.7. Migration `0005_postgis_spatial_layer` added
  `geometry(MultiPolygon, 4326)` / `geometry(LineString, 4326)` columns, GiST indexes, sync triggers
  and backfilled every existing row from its GeoJSON document. During verification
  `GET /api/map/spatial/capabilities` reported `storage_mode: postgis` and the spatial endpoints ran
  native `ST_*` SQL. After a restart, Windows Smart App Control began blocking the unsigned
  `postgis-3.dll`; the extension and geometry data remain, but the API now reports
  `geojson-fallback` and serves the same features through the portable path. See the troubleshooting
  entry below.
- **Port 5432 (original service, unchanged):** no PostGIS. Zone polygons and route lines remain
  GeoJSON documents in JSON columns; distance/proximity logic runs in Python with bounding-box and
  haversine predicates; the API reports `postgis: false` / `storage_mode: geojson` honestly. The map
  still renders every GeoJSON feature correctly.

Every spatial response states which engine ran, and `python -m app.database.geo_setup` reports
`POSTGIS` or `FALLBACK` without failing. The application does not require the geometry columns to
function, so a Render-managed PostgreSQL without PostGIS degrades cleanly to the fallback.

The portable cluster is not a Windows service, so start it explicitly before running the app:

```powershell
$pg = "$env:LOCALAPPDATA\floodsafe-pg16\pgsql"
$data = "$env:LOCALAPPDATA\floodsafe-pg16\data"
& "$pg\bin\pg_ctl.exe" -D $data -o "-p 5433" -l "$env:LOCALAPPDATA\floodsafe-pg16\server.log" start

# stop it again with:
& "$pg\bin\pg_ctl.exe" -D $data stop
```

`backend/.env` points at `localhost:5433`. To use the original Windows service instead, change the
port to `5432`; migration `0005` then reports the fallback and changes nothing else. The original
service and database were never altered or deleted.

### Verify database integrity

```powershell
cd C:\me\code\floodsafe3\backend
.\.venv\Scripts\python.exe -m app.database.verify
```

The read-only script prints the PostgreSQL version, Alembic revision, row counts, foreign-key orphan
counts and constraint-violation checks. `"status": "OK"` means every check returned zero violations.
It exits with code `2` when attention is required, which makes it usable in a deployment check.

**Verified result:** PostgreSQL 16.14 with PostGIS 3.7 (user-space cluster on port 5433), revision
`0005_postgis_spatial_layer (head)`, status `OK`, all integrity checks with zero violations and all
expected tables present. During the verified run the spatial probe reported `storage_mode: postgis`
with five geometry columns and five GiST indexes; after the Smart App Control block described above,
the same intact database reports `geojson-fallback`. The ML probe reports the real FloodNet-trained
artifact. The same database can also be reached without PostGIS (port 5432, the Windows service); the
application then reports the GeoJSON fallback and never claims native indexing.

### Backup and restore (PostgreSQL)

`pg_dump`, `pg_restore` and `psql` are standard PostgreSQL client tools. They are **not on PATH on
the machine used for this report**, so the commands below are documented but were not executed here.
Use the full path to your PostgreSQL `bin` directory, or add it to `PATH`.

```powershell
# 1. Custom-format backup (recommended: compressed, selective restore)
& "C:\Program Files\PostgreSQL\16\bin\pg_dump.exe" `
  -h localhost -p 5432 -U postgres -F c `
  -f C:\me\code\floodsafe3\backend\backups\floodsafe.dump floodsafe

# 2. Restore into a fresh, empty database
& "C:\Program Files\PostgreSQL\16\bin\createdb.exe" -h localhost -U postgres floodsafe_restore
& "C:\Program Files\PostgreSQL\16\bin\pg_restore.exe" -h localhost -U postgres `
  -d floodsafe_restore --clean --if-exists C:\me\code\floodsafe3\backend\backups\floodsafe.dump

# 3. Plain-SQL alternative (human-readable, larger)
& "C:\Program Files\PostgreSQL\16\bin\pg_dump.exe" -h localhost -U postgres `
  -F p -f C:\me\code\floodsafe3\backend\backups\floodsafe.sql floodsafe
& "C:\Program Files\PostgreSQL\16\bin\psql.exe" -h localhost -U postgres `
  -d floodsafe_restore -f C:\me\code\floodsafe3\backend\backups\floodsafe.sql
```

`pg_dump` prompts for the password, or set `$env:PGPASSWORD` for the session. Backups contain demo
data only; they must still be stored outside version control (`.dump`, `.sql` and `backups/` are not
committed). After restoring, point `DATABASE_URL` at the restored database and confirm the revision
with `alembic current` (it should report `0005_postgis_spatial_layer (head)`).

### Reset the demo database

```powershell
cd C:\me\code\floodsafe3\backend
.\.venv\Scripts\python.exe -m alembic downgrade base
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m app.database.seed
```

`seed.py` is idempotent: it skips seeding when users already exist. The reset sequence above drops
all demonstration records, so use it only when you want a clean database.

### Demonstration inventory

After a fresh seed: 3 users, 8 monitoring stations, 448 sensor readings, 144 rainfall records,
8 flood zones, 7 shelters, 8 response units, 5 evacuation routes, 2 incidents, 4 bilingual
advisories, 4 citizen reports, 4 predictions and 3 simulation runs. An existing demo database may
contain additional runs created while testing. Counts are approximate demonstration inventory, not
live data.

See [docs/ER_DIAGRAM.md](docs/ER_DIAGRAM.md) for the complete entity-relationship diagram.

---

## 9. Prediction engine - what it is and is not

The default engine is **`explainable-weighted-v1`**, a deterministic weighted index, not machine
learning. An optional classifier can be selected per request with `engine=ml` when an artefact is
present.

Inputs (8): rainfall intensity, rainfall duration, water level relative to flood stage, rate of
rise, soil saturation, terrain elevation, drainage capacity and land-use runoff coefficient.

- Normalisation and weights are visible in the UI and at `GET /api/predictions/methodology`.
- Every result includes per-factor raw values, normalised values, weights and contributions.
- Risk categories: LOW, MODERATE, HIGH, CRITICAL.
- Affected zones combine stored zone risk tiers with straight-line proximity; this is not flood
  routing.
- Baseline predictions are stored as `SCENARIO` provenance. ML results additionally carry
  `ML-INFERRED` provenance, the model name, class probabilities and the dataset/limitation warning.

### Scikit-learn pipeline

`backend/ml/train_risk_model.py` trains Logistic Regression, Random Forest and Gradient Boosting and
selects the winner by mean cross-validated macro F1 on the training window. `GET /api/ml/status`
returns the model card, per-model metrics, the dataset provenance and the honest limitations.

The deployed model is trained on a **real, observed dataset** built by
`backend/ml/build_floodnet_dataset.py`:

- **Labels:** NYC Open Data `aq7i-eu5q` — FloodNet street-flood events measured by NYC DEP sensors
  (maximum depth per sensor-day). `LOW` = no recorded event, then `MODERATE` (<4 in), `HIGH`
  (4–12 in), `CRITICAL` (≥12 in).
- **Features:** Open-Meteo ERA5-Land daily weather per borough (`rainfall_intensity_mm_hr`,
  `rainfall_duration_hours`, `rainfall_total_mm`, `soil_saturation_pct`).
- **Size:** 12,040 labelled sensor-days from 322 sensors across five boroughs (2020-11-16 →
  2026-11-20), with seeded negative sampling at 3:1 and no synthetic rows.
- **Split:** temporal holdout — train on dates < 2025-01-01 (4,100 rows), test on 2025-01-01 onward
  (7,940 rows). Cross-validation is `GroupKFold(5)` grouped by date so one storm cannot appear on
  both sides of a fold.

Recorded result of the last training run (selected `random_forest`): CV macro F1 `0.2973 ± 0.0279`,
holdout accuracy `0.6752`, balanced accuracy `0.3001`, macro F1 `0.3003`. Logistic Regression reached
CV F1 `0.2893` and Gradient Boosting `0.2563`. These are real results on a real dataset, and they are
**modest**: daily weather explains only part of street flooding, rare classes are hard to separate,
and a day without a sensor detection is not proof that no flooding occurred. The numbers are not an
operational forecast claim and the weighted explainable engine remains the default.

See `backend/ml/README.md`, `ml/data/floodnet_dataset_provenance.json` and the model card for the
source hashes, licenses and caveats.

### Simulator

The simulator uses a simplified conceptual water balance (rainfall, dam-release proxy, surge and
saturation). It does **not** solve shallow-water equations, use a DEM, or produce validated
inundation maps. Every output is labelled `SCENARIO`.

---

## 10. API overview

Base prefix: `/api`. The complete reference, role matrix and request examples are in
[docs/API.md](docs/API.md).

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/health` | Service, database and PostGIS status |
| GET | `/system/info` | Build metadata and honest status lists |
| GET | `/system/status` | Unified capability/verification object (spatial, ML, live data, notifications, ingestion) |
| POST | `/auth/login` | JSON JWT login |
| POST | `/auth/token` | OAuth2 password-form login for Swagger |
| POST | `/auth/refresh` | Rotate a refresh token; replay revokes the family |
| POST | `/auth/logout` | Revoke the presented refresh token |
| GET | `/auth/me` | Current user |
| GET | `/dashboard/summary` | Aggregated command data |
| GET | `/stations` | Stations with latest readings |
| GET | `/sensor-readings` | Filtered telemetry |
| GET | `/sensor-readings/export` | CSV export |
| GET | `/flood-zones` | Flood zone list |
| GET | `/map/geojson` | Combined GeoJSON feature collection |
| GET | `/map/spatial/capabilities` | PostGIS or GeoJSON engine, layer and index status |
| GET | `/map/spatial/zones` | Zones intersecting a bbox, radius or risk level |
| GET | `/map/spatial/nearest` | Nearest zones, stations and shelters to a point |
| GET | `/map/spatial/zones/{zone_id}/features` | Stations and shelters intersecting a zone |
| GET | `/map/spatial/nearby-reports` | Citizen reports within a radius |
| GET | `/map/spatial/coverage` | Per-zone station, shelter and report coverage |
| POST | `/map/spatial/validate-geometry` | Validate a GeoJSON geometry |
| GET | `/shelters`, `/response-units`, `/evacuation-routes`, `/incidents` | Emergency operations |
| POST | `/predictions/run?engine=baseline|ml` | Explainable or optional ML prediction (any signed-in role) |
| GET | `/predictions/methodology` | Weights, thresholds, limitations |
| GET | `/ml/status` | Model card, metrics, provenance and artefacts |
| POST | `/simulations/run` | Scenario simulation (any signed-in role) |
| GET | `/advisories` | Advisory history |
| POST | `/advisories` | Create advisory (admin/responder) |
| POST | `/advisories/{id}/acknowledge` | Acknowledge an advisory |
| POST | `/notifications/advisories/{id}/dispatch` | Sandbox email/SMS dispatch (admin/responder) |
| GET | `/notifications/status` | Provider mode, sandbox counters and policy |
| GET | `/citizen-reports` | Community reporting |
| PATCH | `/citizen-reports/{id}` | Verify/reject (admin/responder) |
| GET | `/data-sources` | Adapter registry |
| POST | `/data-sources/{adapter}/sync` | Run a live or simulated adapter (admin/responder) |
| GET | `/data-sources/health` | Unified provider and sensor-freshness health |
| POST | `/data-sources/simulated-sensors/sync` | Generate synthetic readings (admin/responder) |
| GET | `/ingest/status` | Ingestion auth mode and limits |
| POST | `/ingest/readings` | Authenticated IoT batch with idempotency receipts |
| GET | `/data-management/stats` | Inventory, provenance and capability summary |

---

## 11. Security and environment configuration

- Passwords use direct bcrypt hashing; plaintext passwords are never stored.
- Reads are public. Citizen report submission and advisory acknowledgement are public writes. All
  other writes require a valid JWT and the appropriate role.
- `SECRET_KEY` is read from the environment. A missing, short (<32 characters) or placeholder secret
  is **rejected** outside development. In development a warning is logged and an ephemeral random
  secret is generated, so tokens are never signed with a committed default.
- CORS allows only explicit origins and the methods `GET, POST, PUT, PATCH, DELETE, OPTIONS`, with
  the headers `Authorization, Content-Type, Accept`. Outside development, wildcard and plain-HTTP
  origins are rejected. Interactive docs are disabled when `ENVIRONMENT=production`.
- API responses set `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: no-referrer` and `Cache-Control: no-store`. Database and unexpected errors return
  generic JSON messages; SQL and stack traces stay in the server log.
- Pydantic validates ranges, enums and cross-field rules for create **and update** payloads (for
  example shelter occupancy cannot exceed capacity, incident severity must be a known value, station
  stages must be ordered alert <= flood <= major).
- Role enforcement is applied on the backend for every write. Deleting stations, zones, shelters,
  units, routes and incidents is `ADMIN`-only and the frontend hides those controls for responders
  and viewers. The viewer role receives `403` from every write endpoint.
- `.env` files are ignored by Git. Only `.env.example` templates are tracked, and they contain
  placeholders, not real credentials.
- Refresh tokens are stored as hashes, rotated on every use, and bound to a token family. Replaying
  an already-rotated token revokes the whole family; the frontend retries a request once after a
  successful silent refresh.
- Login failures are counted per account: repeated failures trigger a temporary lockout, and the
  in-process rate limiter applies per-IP limits to auth and write routes. Both are configurable.
- IoT ingestion accepts either the shared `INGEST_API_KEY` header or an `ADMIN`/`RESPONDER` bearer
  token. Batches are validated for clock skew, age, enum values and range, then deduplicated with a
  SHA-256 receipt over station, timestamp and external id.
- Notification delivery is sandbox-first. Email is written to a local `.eml` outbox and SMS to a
  JSONL mock sink. Live sending requires both `NOTIFICATION_LIVE_SEND=true` and a complete SMTP
  configuration; otherwise live channels are reported as not configured.
- `docker-compose.yml` uses local demonstration defaults and can be overridden with environment
  variables. Credentials there are not production secrets.
- There is no audit-log table yet; predictions, simulations, notifications and sync runs retain
  provenance and timestamps, but destructive admin actions are not recorded beyond standard fields.
  This is listed as future scope.
- The rate limiter is in-process, so it is per replica rather than shared. It is not a substitute for
  an edge gateway or a distributed store.

### Environment files

| Template | Copy to | Important values |
|---|---|---|
| `.env.example` | `backend/.env` | `DATABASE_URL`, `SECRET_KEY`, `CORS_ORIGINS`, provider toggles, `INGEST_API_KEY`, SMTP and notification sandbox paths |
| `frontend/.env.example` | `frontend/.env` | `VITE_API_BASE_URL=/api` |

`.gitignore` covers `.env`, virtual environments, `node_modules`, build output, caches, local
databases, logs and coverage files. Verify before publishing:

```powershell
git status --ignored --short
```

No `.env`, database, build output or dependency directory should appear as tracked.

---

## 12. Docker Compose (optional, not verified locally)

`docker-compose.yml` describes a PostgreSQL/PostGIS database, the FastAPI API and an nginx-served
frontend.

```powershell
cd C:\me\code\floodsafe3
docker compose up --build
```

Then open <http://localhost:5173>. The API is available at <http://localhost:8000/docs>.

Notes:

- The Compose database uses the `postgis/postgis:16-3.4` image, so the optional spatial path is
  available in containers.
- Seed data and migrations run automatically on first start; every service has a healthcheck.
- The backend image runs as a non-root user. The frontend nginx config adds security headers, proxies
  `/api`, serves the SPA fallback and exposes `/healthz`.
- An optional Redis service is available behind the `cache` profile; the app does not require it.
- A named volume keeps the sandbox notification outbox outside the container.
- Docker Desktop must be installed.
- **This stack was not executed during the verification run.** Do not report it as tested until it
  has actually been started on the target machine.
- Compose credentials are local demonstration defaults only; override them for any shared
  environment.

If Docker is unavailable, use the native Windows instructions in section 6.

### Render (GitHub-connected, Blueprint already prepared)

The repository root contains `render.yaml`, which defines a FastAPI web service, a Vite static site
and a managed PostgreSQL 16 database with generated secrets, health checks, SPA rewrites, migrations
on boot and a sandbox notification default.

- Full step-by-step guide: [`docs/RENDER_DEPLOYMENT.md`](docs/RENDER_DEPLOYMENT.md).
- The Blueprint assumes the hostnames `floodsafe-api.onrender.com` and `floodsafe-web.onrender.com`;
  if Render assigns different names, update `CORS_ORIGINS` and `VITE_API_BASE_URL` and redeploy.
- Render's managed PostgreSQL has no PostGIS, so the hosted GIS layer reports the GeoJSON fallback.
- Trained ML artifacts are git-ignored, so the hosted ML engine reports `available: false` and the
  weighted engine remains active unless an artifact is supplied.
- **The Blueprint has not been executed from this machine.** No live deployment, build log or hosted
  health check is claimed until it is run in the Render dashboard.

---

## 13. Remaining limitations

- **PostGIS is enabled on the local PostgreSQL 16 cluster** (user-space install, port 5433) and the
  native spatial queries are verified against the real tables. Render's managed PostgreSQL does not
  ship PostGIS, so a hosted deployment reports the GeoJSON fallback unless an external PostGIS database
  is supplied. The fallback is fully functional and always disclosed in API responses.
- **Docker Compose has not been executed locally.** It is included for reproducibility but is not
  claimed as verified.
- **The Render Blueprint is prepared but not executed.** `render.yaml` and
  `docs/RENDER_DEPLOYMENT.md` describe the exact resources; no hosted build or live URL is claimed
  until the deploy is run from the Render dashboard.
- **Live adapters depend on public, keyless services.** Open-Meteo, NASA POWER, NASA GIBS metadata and
  USGS NWIS were reachable during development, but they are external dependencies and can rate-limit
  or change. DEM, urban GIS and historical-flood adapters remain explicit `NOT CONFIGURED` stubs.
- **The ML artefact is trained on real but modest data.** Labels are observed FloodNet sensor
  detections and features are ERA5-Land weather; the temporal-holdout macro F1 is around `0.30`.
  Daily weather explains only part of street flooding, rare classes are hard to separate, and source
  false negatives inflate apparent skill. This is not a validated operational flood model.
- **The simulator is conceptual**, not a calibrated hydrodynamic model.
- **CAP XML is a preview only.** Email and SMS are sandboxed; no cell-broadcast or authority gateway
  is connected, and `POST /notifications/...` never contacts a live provider by default.
- **The IoT ingestion endpoint has no device provisioning or certificate management.** It uses a
  shared key or operator JWT and SHA-256 idempotency receipts, not mTLS.
- The API requires `SECRET_KEY` outside development. In development a weak or missing secret is
  replaced with an ephemeral random value and a warning is logged, so tokens reset on restart; set a
  strong `SECRET_KEY` in `backend/.env` for stable sessions.
- The rate limiter and lockout counters are in-process. In a multi-replica deployment they need a
  shared store; this is not implemented.
- There is no audit-log table yet. Predictions and simulations record `created_by`, and notification /
  sync runs keep their own records, but destructive admin actions are not separately journalled.
- The frontend bundle still includes a large charting library; charts load only with pages that
  use them, but further trimming would require replacing or narrowing that dependency.
- Leaflet tiles require internet access to OpenStreetMap; GeoJSON features still render without
  tiles.

---

## 14. Troubleshooting

**`psycopg2` / database connection error**  
Confirm PostgreSQL is running and `DATABASE_URL` in `backend/.env` matches your credentials. Create
the `floodsafe` database first.

**`alembic` says the migrations folder is not found**  
Run Alembic from the `backend` directory, where `alembic.ini` and `migrations/` live.

**Frontend shows "Cannot reach the FloodSafe API"**  
Start the backend on port 8000 and confirm `http://localhost:8000/api/health`. Vite proxies `/api`
automatically in development.

**`npm install` peer dependency error**  
Use `npm ci --legacy-peer-deps` (or `npm install --legacy-peer-deps`).

**PostGIS notice during migration**  
Expected when the target PostgreSQL has no PostGIS extension. Migration `0005` is guarded and
non-fatal; the app reports the GeoJSON fallback and keeps all spatial features working.

**PostGIS reports `could not load library ... postgis-3.dll` / an Application Control policy block**  
Windows Smart App Control (or another code-integrity policy) can block the unsigned PostGIS DLL even
though the extension is registered. The API detects this and reports `geojson-fallback`; it does not
return 503 and no data is lost. To restore native spatial SQL, do one of the following:

- allow the DLL in Windows Security (App & browser control → Smart App Control) if your Windows
  edition permits turning it off, then restart the cluster;
- run PostgreSQL/PostGIS in Docker or WSL and point `DATABASE_URL` at it;
- use a managed PostgreSQL with PostGIS and set `DATABASE_URL` plus `POSTGIS_REQUIRED=true`.

The geometry columns, GiST indexes and sync triggers remain in the 5433 database; only the shared
library load is blocked.

**Map tiles do not appear**  
Leaflet tiles require internet access to OpenStreetMap. The GeoJSON features still render over the
blank tile canvas.

**Demo telemetry looks old**  
Run `python -m app.database.refresh` from `backend` to shift synthetic timestamps forward.

**pytest exits with `OpenBLAS error: Memory allocation still failed`**  
The numeric libraries cannot reserve their default thread stacks on a low-memory machine. Set
`$env:OPENBLAS_NUM_THREADS='1'` and `$env:OMP_NUM_THREADS='1'` before running pytest.

**`/ml/status` reports no artefact**  
Rebuild the real dataset and train from `backend` (Open-Meteo needs network access):

```powershell
$env:OPENBLAS_NUM_THREADS='1'; $env:OMP_NUM_THREADS='1'
.\.venv\Scripts\python.exe -m ml.build_floodnet_dataset
.\.venv\Scripts\python.exe -m ml.train_risk_model `
  --dataset ml/data/floodnet_nyc_daily.csv `
  --features rainfall_intensity_mm_hr,rainfall_duration_hours,rainfall_total_mm,soil_saturation_pct `
  --time-column date --split-date 2025-01-01 --group-column date `
  --dataset-name "NYC FloodNet street flooding 2020-2026 + Open-Meteo ERA5-Land" `
  --dataset-source "NYC Open Data aq7i-eu5q / kb2e-tjy3 + Open-Meteo archive-api" `
  --dataset-license "NYC Open Data Terms of Use + CC BY 4.0"
```

The generated data and artifacts are git-ignored; the model card records the source hashes,
the temporal holdout and the label caveats.

**Notification history is empty after dispatch**  
Check `backend/var/notifications/` for the `.eml` outbox and JSONL sink. Live sending stays disabled
unless `NOTIFICATION_LIVE_SEND=true` and SMTP settings are complete.

---

## 15. Publishing to GitHub

The FloodSafe 1.x work is committed and pushed at `6509030` on `origin/main`. The FloodSafe 2.0
Phase 1 work is developed on the `feature/floodsafe-2.0` branch and is intentionally reviewed before
merging:

```powershell
cd C:\me\code\floodsafe3

git status
git diff --stat main...feature/floodsafe-2.0
git add <reviewed files>
git commit -m "feat(server): add FloodSafe 2.0 Express foundation"
git push origin feature/floodsafe-2.0
```

Before pushing, confirm that `backend/.env`, `frontend/.env`, `server/.env`, `node_modules`, `.venv`,
`dist` and local databases are not staged. The tracked templates are `.env.example`,
`frontend/.env.example` and `server/.env.example` only.

---

## 16. Academic note

This project demonstrates full-stack engineering, explainable risk modelling, optional supervised
learning with honest evaluation, geospatial data handling, authenticated ingestion, sandbox
notification delivery, role-based workflows and honest data provenance. It is intended for
coursework, demonstration and further research. It must not be used to make real emergency-management
decisions.
# Phase 3 operational APIs

Express owns MongoDB flood alerts, incidents and response teams; stations,
readings, predictions and advisories remain FastAPI/PostgreSQL-owned. Configure
`FASTAPI_BASE_URL` for station reference checks. See
[`docs/FLOODSAFE_2.0_PHASE_3.md`](docs/FLOODSAFE_2.0_PHASE_3.md) for routes,
permissions, setup and operational limitations.

# Phase 4 real-time events

The Express server now authenticates Socket.IO connections with Express access
JWTs and emits authorized alert, incident, assignment and team availability
updates. See [`docs/FLOODSAFE_2.0_PHASE_4.md`](docs/FLOODSAFE_2.0_PHASE_4.md)
for the event contract, security rules and integration-test results.

# Phase 5 backend AI assistance

Express provides Gemini-backed flood summaries, authorized incident summaries,
non-binding response suggestions, and citizen safety guidance. Configure
`GEMINI_API_KEY` only in `server/.env`; model output is validated, marked for
human review, and never dispatches teams or publishes official alerts. See
[`docs/FLOODSAFE_2.0_PHASE_5.md`](docs/FLOODSAFE_2.0_PHASE_5.md).
