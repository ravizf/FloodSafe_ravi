# FloodSafe System Architecture

This document describes the architecture that is actually implemented in this repository. It deliberately separates **implemented**, **simulated**, and **future** components.

> FloodSafe is an academic flood-risk management project. Demonstration data and simulations are used where live integrations are unavailable. It is not an operational emergency-warning system.

## 1. End-to-end data pipeline

```mermaid
flowchart TD
    A["Satellite and weather data<br/><i>FUTURE / adapter stubs</i>"]:::future
    B["Ground sensor data<br/><i>SIMULATED telemetry generator</i>"]:::simulated
    C["Data ingestion and validation<br/><i>Pydantic + SQLAlchemy</i>"]:::implemented
    D["Data processing<br/><i>normalisation, provenance, freshness</i>"]:::implemented
    E["Hydrological and risk analysis<br/><i>weighted-index baseline + conceptual water balance</i>"]:::implemented
    F["Explainable flood risk engine<br/><i>per-factor contributions and actions</i>"]:::implemented
    G["FastAPI backend<br/><i>REST, JWT, RBAC, OpenAPI</i>"]:::implemented
    H["PostgreSQL database<br/><i>SQLAlchemy 2 + Alembic</i>"]:::implemented
    I["GIS dashboard and emergency advisories<br/><i>React / Leaflet / Recharts</i>"]:::implemented

    A -.->|"future adapters only"| C
    B -->|"SIMULATED readings"| C
    C --> D --> E --> F --> G
    G --> H
    H -->|"queries"| G
    G -->|"JSON / GeoJSON"| I

    classDef implemented fill:#0b3b4a,stroke:#22d3ee,color:#e2f7fb
    classDef simulated fill:#3d2b08,stroke:#f59e0b,color:#fef3c7
    classDef future fill:#2a1a3d,stroke:#a78bfa,color:#ede9fe
```

The satellite/weather path and the ground-sensor *hardware* path are not connected. The ground-sensor **dataset** is produced by the local simulated adapter. All generated rows are marked `SIMULATED`; predictions and simulations are marked `SCENARIO`.

## 2. Component architecture

```mermaid
flowchart LR
    subgraph Browser["Browser — React 18 + TypeScript"]
        UI["Ten routed pages<br/>lazy-loaded"]
        UI --> UIKIT["Shared UI system<br/>Panels, forms, tables"]
        UI --> AUTHCTX["Auth context<br/>JWT in localStorage"]
        UI --> APICLIENT["Typed API client<br/>fetch /api"]
    end

    subgraph API["FastAPI application"]
        ROUTERS["Routers<br/>auth · dashboard · stations · zones · map<br/>operations · advisories · predictions · citizen · data"]
        SCHEMAS["Pydantic schemas<br/>validation and responses"]
        SERVICES["Services<br/>dashboard · map · serializers · adapters"]
        ENGINE["Prediction engine<br/>weighted index + scenario simulator"]
        SECURITY["JWT + bcrypt<br/>ADMIN / RESPONDER / VIEWER"]
        ROUTERS --> SCHEMAS
        ROUTERS --> SERVICES
        ROUTERS --> ENGINE
        ROUTERS --> SECURITY
    end

    subgraph Data["Data layer"]
        ORM["SQLAlchemy 2 models"]
        PG[("PostgreSQL 16<br/>relational + JSON GeoJSON")]
        ALEMBIC["Alembic migrations"]
        ORM --> PG
        ALEMBIC --> PG
    end

    APICLIENT -->|"HTTP JSON + Bearer token"| ROUTERS
    SERVICES --> ORM
    ENGINE --> ORM
    SECURITY --> ORM
```

### Frontend

- `src/App.tsx` defines all ten routes and lazy-loads each page, producing separate route chunks.
- `AppLayout`, `Sidebar` and `TopBar` provide persistent navigation and authentication controls.
- `src/services/api.ts` centralises fetch calls, error normalisation and the base URL `/api`.
- `src/hooks/useApi.ts` handles loading, error and reload states.
- `src/hooks/useAuth.tsx` stores the JWT and current user, exposes login/logout and role information.
- Leaflet/React Leaflet renders the tactical map; Recharts renders telemetry and risk charts.
- Tailwind CSS and the shared `components/ui` module provide the visual system.

### Backend

- `app/main.py` creates the FastAPI application, CORS middleware, exception handling and `/docs`/`/redoc`.
- `app/api/` contains one router per domain.
- `app/schemas/` validates request and response data with Pydantic v2.
- `app/models/` defines SQLAlchemy 2 ORM tables and constraints.
- `app/services/` contains dashboard aggregation, GeoJSON construction, serialisers and data-source adapters.
- `app/prediction/engine.py` implements the explainable weighted-index baseline and conceptual scenario simulator.
- `app/core/security.py` and `app/core/dependencies.py` implement bcrypt hashing, JWT issuance and role checks.
- `app/database/seed.py` creates idempotent synthetic demonstration data.
- `app/database/refresh.py` advances demonstration timestamps for local demos without importing live data.

### Database

PostgreSQL 16 is the production/demo database. SQLAlchemy manages the schema, and Alembic owns migrations. GeoJSON polygons and lines are stored in portable `JSON` columns. Migration `0002_optional_postgis` adds PostGIS geometry columns only when the extension is available; it exits non-fatally when it is not. See [ER_DIAGRAM.md](ER_DIAGRAM.md).

## 3. Authentication and authorisation

```mermaid
sequenceDiagram
    participant U as User
    participant F as React frontend
    participant A as FastAPI
    participant D as PostgreSQL

    U->>F: Enter username and password
    F->>A: POST /api/auth/login
    A->>D: Load user by username
    D-->>A: bcrypt hash and role
    A->>A: Verify bcrypt hash
    A-->>F: JWT access token + user profile
    F->>F: Store token and profile
    F->>A: GET /api/auth/me (Bearer token)
    A->>A: Decode JWT and check is_active
    A-->>F: Current user and role
    F->>A: Write request (POST/PUT/PATCH/DELETE)
    A->>A: require_roles("ADMIN", "RESPONDER") or "ADMIN"
    A-->>F: 200/201 or 401/403
```

- Reads are public for dashboards, maps, stations, zones, operations, advisories, reports and data metadata.
- Public writes are limited to citizen report submission and advisory acknowledgement.
- All other writes require a valid JWT.
- `ADMIN`: full operational writes including deletes and user management.
- `RESPONDER`: operational writes, checklist updates and advisory creation; no deletes of any resource.
- `VIEWER`: read-only; the UI displays a read-only notice and disables write controls.
- Passwords are never stored in plaintext; demo passwords are seeded as bcrypt hashes.
- `SECRET_KEY` comes from the environment; weak or placeholder secrets are rejected outside development.
- CORS uses explicit origins, methods and headers; wildcard and plain-HTTP origins are rejected in production.
- Input validation is enforced by Pydantic on create and update schemas, with matching database checks added by migration
  `0003_integrity_constraints`.

## 4. API communication

- Base URL in development: `/api`, proxied by Vite to `http://localhost:8000`.
- Production container: nginx proxies `/api/` to the FastAPI service.
- Requests and responses are JSON. The map endpoint returns a GeoJSON `FeatureCollection`.
- Errors use FastAPI's `{"detail": ...}` shape; the frontend converts them into user-facing messages.
- OpenAPI documentation is available at `/docs` and `/redoc` in development and test; it is disabled
  when `ENVIRONMENT=production`.
- API error messages are mapped to actionable text in `frontend/src/services/api.ts`, including
  session expiry, role denial, validation errors and an unreachable API.

See [API.md](API.md) for the endpoint reference.

## 5. Implementation status

| Layer | Status | Evidence |
|---|---|---|
| React ten-page application | Implemented | Routes in `frontend/src/App.tsx`; lazy-loaded chunks |
| JWT authentication and RBAC | Implemented | `/api/auth/login`, `/api/auth/me`, role dependencies |
| FastAPI REST API | Implemented | Routers under `backend/app/api` |
| PostgreSQL persistence | Implemented | SQLAlchemy models and Alembic revisions |
| Explainable risk engine | Implemented | Deterministic weighted index with factor contributions |
| Scenario simulator | Simulated | Conceptual water balance, labelled `SCENARIO` |
| Synthetic telemetry | Simulated | `SIMULATED` source on generated readings |
| Satellite, weather, DEM, municipal GIS | Future | Adapter interfaces return `NOT CONFIGURED` |
| Trained ML model | Future | Separate training script; no model or accuracy claimed |
| SMS/email/cell broadcast | Future | No gateway; CAP XML is a preview only |
| PostGIS geometry columns | Fallback locally | Optional migration; JSON GeoJSON is active |
| Docker Compose | Included, not verified locally | Configuration exists; do not assume it was run |

## 6. Runtime notes

- API: `http://localhost:8000` (development)
- Frontend: `http://localhost:5173` (development)
- Database: PostgreSQL on `localhost:5432`, database `floodsafe`
- Freshness is computed from the newest sensor reading; use `python -m app.database.refresh` to update demonstration timestamps.
- No external credentials or live feeds are configured.
