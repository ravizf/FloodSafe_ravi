# FloodSafe - Urban Flood Risk Prediction & Emergency Management System

**Academic B.Tech CSE project** - React + TypeScript + FastAPI + PostgreSQL

> **Disclaimer:** FloodSafe is an academic flood-risk management project. Demonstration data and
> simulations are used where live integrations are unavailable. It is not an operational
> emergency-warning system.

---

## 1. What this project is

FloodSafe is a full-stack command-centre prototype for urban flood risk. It combines:

- a **React 18 / TypeScript** single-page application with ten working pages;
- a **FastAPI** REST API with JWT authentication and role-based write access;
- a **PostgreSQL 16** relational database managed with Alembic migrations;
- a transparent, explainable **weighted-index risk engine**;
- a conceptual **scenario simulator** with stored runs;
- emergency operations, bilingual advisories and community reporting workflows;
- a separate **Scikit-learn training pipeline** for future use with real labelled data.

The project deliberately separates **IMPLEMENTED**, **SIMULATED** and **FUTURE SCOPE** capabilities.
No accuracy metric, live integration or operational alerting capability is invented.

### Demo basin and data provenance

The demonstration data covers a fictionalised Nagpur study area. Station names, coordinates,
zones, telemetry, rainfall, shelters, units, routes, incidents and advisories are synthetic.
The map is a real Leaflet/OpenStreetMap canvas, but every feature is a demonstration record.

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
| 4 | Flood Prediction | `/prediction` | Eight-factor explainable assessment, factor contributions, affected zones, preparedness prompts, history |
| 5 | Surge Simulator | `/simulator` | Presets, driver sliders, advanced catchment parameters, peak stage, runoff volume, hourly timeline, stored runs |
| 6 | Emergency Operations | `/operations` | Full create/read/update/delete for incidents, shelters, response units and evacuation routes, persisted checklists |
| 7 | CAP Advisories | `/advisories` | Bilingual advisory feed, filters, acknowledgement, CAP-inspired XML preview, advisory creation |
| 8 | Community Safety | `/community` | Public waterlogging report form, verification/rejection queue, preparedness guidance |
| 9 | Data Management | `/data` | Adapter readiness, provenance breakdown, synthetic generator, CSV export, database inventory, PostGIS status |
| 10 | System Architecture | `/architecture` | Layered architecture, live runtime metadata, status matrix, methodology weights, technology stack |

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

Interactive API documentation is also served by the running backend at
<http://localhost:8000/docs> and <http://localhost:8000/redoc>.

---

## 4. Technology stack

**Frontend:** React 18.3, TypeScript 5.7 (strict), Vite 5.4, Tailwind CSS 3.4, Lucide React,
Recharts 2.15, React Leaflet 4.2, Vitest 2.1 and Testing Library.

**Backend:** Python 3.13, FastAPI 0.115, Pydantic v2, SQLAlchemy 2, Alembic 1.14, python-jose JWT,
bcrypt, psycopg2, pandas / NumPy / Scikit-learn (ML pipeline only).

**Database:** PostgreSQL 16. GeoJSON is stored in portable JSON columns; an optional PostGIS
migration is included.

---

## 5. Repository structure

```text
floodsafe3/
+-- backend/
|   +-- app/
|   |   +-- api/            # auth, dashboard, stations, zones, map, operations,
|   |   |                   # advisories, predictions, citizen, data, system
|   |   +-- core/           # configuration, constants, JWT dependencies, security
|   |   +-- database/       # session, seed data, demo timestamp refresh
|   |   +-- models/         # SQLAlchemy 2 ORM models
|   |   +-- prediction/     # explainable engine and scenario simulator
|   |   +-- schemas/        # Pydantic request/response models
|   |   +-- services/       # dashboard, map, serializers, data-source adapters
|   |   +-- main.py         # FastAPI application factory
|   +-- migrations/         # Alembic revisions (initial schema + optional PostGIS)
|   +-- ml/                 # separate Scikit-learn training pipeline
|   +-- tests/              # 22 pytest tests
|   +-- alembic.ini
|   +-- Dockerfile
|   +-- requirements.txt
+-- docs/
|   +-- API.md
|   +-- ARCHITECTURE.md
|   +-- ER_DIAGRAM.md
+-- frontend/
|   +-- src/
|   |   +-- components/     # layout, shared UI system, login modal
|   |   +-- hooks/          # useApi, useAuth
|   |   +-- pages/          # ten lazy-loaded pages
|   |   +-- services/       # typed API client
|   |   +-- test/           # Vitest setup and 12 tests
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

**Result:** `22 passed`. The API tests use an in-memory SQLite database and do not modify the
PostgreSQL demonstration database.

### Frontend tests

```powershell
cd C:\me\code\floodsafe3\frontend
npm test
```

**Result:** `6 test files passed, 12 tests passed`.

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
| Entry `index-*.js` | 44.26 kB | 13.48 kB |
| React vendor chunk | 163.89 kB | 53.45 kB |
| Charts vendor chunk | 447.20 kB | 118.04 kB |
| Maps vendor chunk | 155.21 kB | 45.30 kB |
| Icons vendor chunk | 34.12 kB | 7.13 kB |
| Dashboard route chunk | 12.49 kB | 4.04 kB |
| Telemetry route chunk | 22.65 kB | 6.44 kB |
| GIS route chunk | 26.43 kB | 7.27 kB |
| Prediction route chunk | 22.31 kB | 6.36 kB |
| Operations route chunk | 28.55 kB | 7.08 kB |
| Other route chunks | 11.81-15.94 kB each | 3.91-4.96 kB each |
| CSS | 57.28 kB | 14.88 kB |

Before splitting, the single application bundle was about 999 kB minified (~272 kB gzip). The
dashboard first load is now about 702 kB minified (~196 kB gzip); the GIS map library loads only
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
- The prediction page rendered the new classification rationale, factor contributions, scenario
  timestamp and "not a trained model" notice; the GIS page rendered the new severity, shelter,
  sensor and incident filters, the expanded legend and demo coordinates on feature selection.
- CORS preflight from `http://localhost:4173` returned `Access-Control-Allow-Origin` for that origin;
  API responses carried `Cache-Control: no-store`.
- PostgreSQL 16.14 is connected; `postgis` is reported as `false` on this machine.

---

## 8. Database and geospatial storage

### Migrations

Three Alembic revisions are included:

1. `700ac9147f46_initial_schema.py` - all relational tables, constraints and indexes.
2. `0002_optional_postgis.py` - **optional** PostGIS enhancement. It detects whether the `postgis`
   extension is available. If it is not, it prints a notice and exits without failing.
3. `0003_integrity_constraints.py` - database-level checks for operational data (shelter occupancy,
   incident severity/status, station stage ordering, zone area/population, route distance and unit
   personnel). These mirror the API validation and protect records written by scripts.

This machine's PostgreSQL installation does **not** have PostGIS, so FloodSafe runs with the
portable fallback:

- zone polygons and route lines are stored as GeoJSON documents in JSON columns;
- distance/proximity logic is computed in Python;
- the API reports `postgis: false` honestly;
- the map still renders all GeoJSON features correctly.

When PostGIS is installed, the optional migration enables the extension, adds
`geometry(MultiPolygon, 4326)` / `geometry(LineString, 4326)` columns, creates GiST indexes and
mirrors the GeoJSON documents. The application does not require those columns to function.

### Verify database integrity

```powershell
cd C:\me\code\floodsafe3\backend
.\.venv\Scripts\python.exe -m app.database.verify
```

The read-only script prints the PostgreSQL version, Alembic revision, row counts, foreign-key orphan
counts and constraint-violation checks. `"status": "OK"` means every check returned zero violations.
It exits with code `2` when attention is required, which makes it usable in a deployment check.

**Verified result:** PostgreSQL 16.14, revision `0003_integrity_constraints (head)`, status `OK`,
7 integrity checks with zero violations and no missing tables.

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
with `alembic current` (it should report `0003_integrity_constraints (head)`).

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

The active engine is **`explainable-weighted-v1`**, a deterministic weighted index, not machine
learning.

Inputs (8): rainfall intensity, rainfall duration, water level relative to flood stage, rate of
rise, soil saturation, terrain elevation, drainage capacity and land-use runoff coefficient.

- Normalisation and weights are visible in the UI and at `GET /api/predictions/methodology`.
- Every result includes per-factor raw values, normalised values, weights and contributions.
- Risk categories: LOW, MODERATE, HIGH, CRITICAL.
- Affected zones combine stored zone risk tiers with straight-line proximity; this is not flood
  routing.
- Predictions are stored as `SCENARIO` provenance.

### Scikit-learn pipeline

`backend/ml/train_risk_model.py` is a **separate training pipeline** for future work with a suitable
labelled regional dataset. It performs real train/test evaluation when data is supplied.

**No trained model, accuracy figure or validated metric is claimed.** The API reports the ML status
honestly. See `backend/ml/README.md`.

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
| POST | `/auth/login` | JSON JWT login |
| POST | `/auth/token` | OAuth2 password-form login for Swagger |
| GET | `/auth/me` | Current user |
| GET | `/dashboard/summary` | Aggregated command data |
| GET | `/stations` | Stations with latest readings |
| GET | `/sensor-readings` | Filtered telemetry |
| GET | `/sensor-readings/export` | CSV export |
| GET | `/flood-zones` | Flood zone list |
| GET | `/map/geojson` | Combined GeoJSON feature collection |
| GET | `/shelters`, `/response-units`, `/evacuation-routes`, `/incidents` | Emergency operations |
| POST | `/predictions/run` | Explainable prediction (any signed-in role) |
| GET | `/predictions/methodology` | Weights, thresholds, limitations |
| POST | `/simulations/run` | Scenario simulation (any signed-in role) |
| GET | `/advisories` | Advisory history |
| POST | `/advisories` | Create advisory (admin/responder) |
| POST | `/advisories/{id}/acknowledge` | Acknowledge an advisory |
| GET/POST | `/citizen-reports` | Community reporting |
| PATCH | `/citizen-reports/{id}` | Verify/reject (admin/responder) |
| GET | `/data-sources` | Adapter registry |
| POST | `/data-sources/simulated-sensors/sync` | Generate synthetic readings (admin/responder) |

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
- `docker-compose.yml` uses local demonstration defaults and can be overridden with environment
  variables.
- There is no audit-log table yet; predictions and simulations retain `created_by`, but destructive
  admin actions are not recorded beyond standard timestamps. This is listed as future scope.
- The demo has no refresh-token rotation, rate limiting or account lockout. It is not
  production-hardened.

### Environment files

| Template | Copy to | Important values |
|---|---|---|
| `.env.example` | `backend/.env` | `DATABASE_URL`, `SECRET_KEY`, `CORS_ORIGINS` |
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

Then open <http://localhost:5173>. The API would be available at <http://localhost:8000/docs>.

Notes:

- The Compose database uses the `postgis/postgis:16-3.4` image, so the optional spatial path is
  available in containers.
- On first start the backend container applies migrations and seeds data.
- Docker Desktop must be installed.
- **This stack was not executed during the verification run.** Do not report it as tested until it
  has actually been started on the target machine.
- Compose credentials are local demonstration defaults only; override them for any shared
  environment.

If Docker is unavailable, use the native Windows instructions in section 6.

---

## 13. Remaining limitations

- **PostGIS is not installed locally.** The portable JSON GeoJSON fallback is active and the API
  reports `postgis: false`.
- **Docker Compose has not been executed locally.** It is included for reproducibility but is not
  claimed as verified.
- **No live weather, satellite, DEM, municipal GIS or historical flood feed is connected.**
  Adapter stubs return `NOT CONFIGURED`.
- **No trained machine-learning model or accuracy metric is claimed.**
- **The simulator is conceptual**, not a calibrated hydrodynamic model.
- **CAP XML is a preview only.** No SMS, email or cell-broadcast gateway is connected.
- The API requires `SECRET_KEY` outside development. In development a weak or missing secret is
  replaced with an ephemeral random value and a warning is logged, so tokens reset on restart; set a
  strong `SECRET_KEY` in `backend/.env` for stable sessions.
- There is no audit-log table yet. Predictions and simulations record `created_by`, but destructive
  admin actions are not separately journalled.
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
Expected if PostGIS is not installed. The migration is non-fatal; the app uses the GeoJSON
fallback.

**Map tiles do not appear**  
Leaflet tiles require internet access to OpenStreetMap. The GeoJSON features still render over the
blank tile canvas.

**Demo telemetry looks old**  
Run `python -m app.database.refresh` from `backend` to shift synthetic timestamps forward.

---

## 15. Publishing to GitHub

The repository is initialised but no commits were created during preparation. Review the file list,
then publish when ready:

```powershell
cd C:\me\code\floodsafe3

git init
git add .
git status
git commit -m "Initial commit: FloodSafe academic flood-risk management system"
git branch -M main

# Create an empty GitHub repository, then use its URL:
git remote add origin https://github.com/<your-username>/floodsafe.git
git push -u origin main
```

Before pushing, confirm that `backend/.env`, `frontend/.env`, `node_modules`, `.venv`, `dist` and
local databases are not staged. The tracked templates are `.env.example` and
`frontend/.env.example` only.

---

## 16. Academic note

This project demonstrates full-stack engineering, explainable risk modelling, geospatial data
handling, role-based workflows and honest data provenance. It is intended for coursework,
demonstration and further research. It must not be used to make real emergency-management
decisions.
