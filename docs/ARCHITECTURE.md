# FloodSafe System Architecture

This document describes the architecture that is actually implemented in this repository. It deliberately separates **implemented**, **simulated**, and **future** components.

> FloodSafe is an academic flood-risk management project. Demonstration data and simulations are used where live integrations are unavailable. It is not an operational emergency-warning system.

## 1. End-to-end data pipeline

```mermaid
flowchart TD
    A["Public live providers<br/><i>Open-Meteo · NASA POWER · NASA GIBS · USGS</i>"]:::implemented
    B["Ground sensor data<br/><i>simulated generator + authenticated IoT ingest</i>"]:::simulated
    C["Data ingestion and validation<br/><i>Pydantic + SQLAlchemy + idempotency receipts</i>"]:::implemented
    D["Data processing<br/><i>normalisation, provenance, freshness</i>"]:::implemented
    E["Hydrological and risk analysis<br/><i>weighted-index baseline + optional classifier</i>"]:::implemented
    F["Explainable flood risk engine<br/><i>per-factor contributions and actions</i>"]:::implemented
    G["FastAPI backend<br/><i>REST, JWT, RBAC, rate limits</i>"]:::implemented
    H["PostgreSQL database<br/><i>SQLAlchemy 2 + Alembic · PostGIS optional</i>"]:::implemented
    I["GIS dashboard and emergency advisories<br/><i>React / Leaflet / Recharts</i>"]:::implemented

    A -->|"live, keyless HTTP"| C
    B -->|"SIMULATED / IMPORTED readings"| C
    C --> D --> E --> F --> G
    G --> H
    H -->|"queries"| G
    G -->|"JSON / GeoJSON"| I

    classDef implemented fill:#0b3b4a,stroke:#22d3ee,color:#e2f7fb
    classDef simulated fill:#3d2b08,stroke:#f59e0b,color:#fef3c7
    classDef future fill:#2a1a3d,stroke:#a78bfa,color:#ede9fe
```

Weather, rainfall and gauge observations are fetched from keyless public providers when the adapters are enabled; each run is audited. DEM, urban-GIS and historical-flood adapters remain explicit `NOT CONFIGURED` stubs. Hardware sensor gateways can post batches to the authenticated ingestion endpoint, while the local simulated adapter still provides demonstration data. All generated rows are marked `SIMULATED` or `IMPORTED`; predictions and simulations are marked `SCENARIO` or `ML-INFERRED`.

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
        ROUTERS["Routers<br/>auth · dashboard · stations · zones · map · spatial<br/>operations · advisories · notifications · predictions<br/>citizen · data · ingest · ml · system"]
        SCHEMAS["Pydantic schemas<br/>validation and responses"]
        SERVICES["Services<br/>dashboard · map · geo · serializers · adapters<br/>ingestion · ml registry · notification dispatch"]
        ENGINE["Prediction engine<br/>weighted index + optional classifier + simulator"]
        SECURITY["JWT + bcrypt<br/>refresh rotation · lockout · rate limits"]
        ROUTERS --> SCHEMAS
        ROUTERS --> SERVICES
        ROUTERS --> ENGINE
        ROUTERS --> SECURITY
    end

    subgraph Integrations["External and local integrations"]
        LIVE["Keyless providers<br/>Open-Meteo · NASA · USGS"]
        OUTBOX["Sandbox notifications<br/>local .eml + mock SMS"]
        MLART["ML artefacts<br/>observed FloodNet model card"]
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
    SERVICES --> LIVE
    SERVICES --> OUTBOX
    ENGINE --> MLART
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

PostgreSQL 16 is the production/demo database. SQLAlchemy manages the schema, and Alembic owns migrations. GeoJSON polygons and lines are stored in portable `JSON` columns. Migration `0005_postgis_spatial_layer` adds PostGIS geometry columns, GiST indexes and sync triggers only when the extension is available; it exits non-fatally when it is not. See [ER_DIAGRAM.md](ER_DIAGRAM.md).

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
- Refresh tokens are hashed, rotated per use and grouped into families; replay revokes the family.
- Failed logins trigger a temporary account lockout, and an in-process per-IP limiter guards auth and write routes.
- Input validation is enforced by Pydantic on create and update schemas, with matching database checks added by migration
  `0003_integrity_constraints`. Additive platform tables are added by `0004_platform_extensions`,
  and the optional spatial layer by `0005_postgis_spatial_layer`.
- IoT ingestion accepts a shared key or an `ADMIN`/`RESPONDER` token and records idempotency receipts.
- Notification dispatch is sandboxed unless live sending is explicitly enabled with complete SMTP settings.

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
| Refresh rotation, lockout and rate limits | Implemented | Hashed token families, reuse detection, per-IP limiter |
| FastAPI REST API | Implemented | Routers under `backend/app/api` |
| PostgreSQL persistence | Implemented | SQLAlchemy models and Alembic revisions through `0005` |
| Explainable risk engine | Implemented | Deterministic weighted index with factor contributions |
| Optional ML classifier | Implemented, limited skill | Trained on observed NYC FloodNet labels + ERA5-Land features; temporal holdout macro F1 ≈ 0.30 |
| Scenario simulator | Simulated | Conceptual water balance, labelled `SCENARIO` |
| Synthetic telemetry | Simulated | `SIMULATED` source on generated readings |
| Live weather / rainfall / gauge adapters | Implemented, external | Keyless Open-Meteo, NASA POWER, NASA GIBS metadata, USGS NWIS |
| DEM, municipal GIS, historical floods | Not configured | Explicit stubs; no data source connected |
| Authenticated IoT ingestion | Implemented | Shared key or operator JWT, validation, SHA-256 receipts |
| Email / SMS delivery | Sandbox | Local `.eml` outbox and mock sink; live send opt-in only |
| SMS / cell broadcast gateway | Not configured | No authority gateway; CAP XML is a preview only |
| PostGIS geometry columns | Verified, currently OS-blocked | Migration `0005` added geometry columns, GiST indexes and triggers, and native `ST_*` queries were verified. Smart App Control now blocks the unsigned DLL, so the same intact database serves the GeoJSON fallback. |
| Docker Compose | Included, not verified locally | Configuration exists; do not assume it was run |
| Express 2.0 auth, RBAC and audit | Implemented (Phase 2) | `server/src/auth`, `server/src/middleware/authenticate.ts`, `server/src/services` |
| Express 2.0 → FastAPI token bridge | Implemented (Phase 2) | `backend/app/core/security.py`, `backend/app/core/dependencies.py`, `backend/tests/test_express_bridge.py` |
| Express 2.0 domain CRUD | Implemented (Phase 3) | `server/src/models`, `server/src/routes/operations.routes.ts` |
| Socket.IO / EventEmitter | Implemented (Phase 4) | `server/src/realtime`, JWT-bound rooms and domain event bridge |
| Gemini AI | Implemented (Phase 5 backend) | `server/src/ai/gemini.service.ts`, `server/src/routes/ai.routes.ts`; frontend UI is Phase 6 |

## 6. Runtime notes

- API: `http://localhost:8000` (development)
- Frontend: `http://localhost:5173` (development)
- Database: PostgreSQL on `localhost:5433` (PostGIS cluster) or `localhost:5432` (original service)
- Freshness is computed from the newest sensor reading; use `python -m app.database.refresh` to update demonstration timestamps.
- No external credentials or live feeds are configured.

## 7. FloodSafe 2.0 — Express gateway

The 2.0 service is additive and lives in `server/`. It does not replace the
FastAPI API or the React frontend.

```text
React SPA (unchanged)
  |-- /api/* ------> FastAPI (unchanged) -> PostgreSQL
  +-- /api/v2/* ---> Express 2.0 gateway -> MongoDB
```

### Phase 1 — foundation

- Express 5 + TypeScript application factory (`server/src/app.ts`)
- Process entry point and graceful shutdown (`server/src/server.ts`)
- Zod environment validation (`server/src/config/env.ts`)
- Mongoose connection and status (`server/src/config/database.ts`)
- Liveness, health and readiness endpoints (`server/src/routes/health.routes.ts`)
- System capability report (`server/src/routes/system.routes.ts`)
- Request IDs, structured logging, CORS, Helmet, compression, rate limiting and
  consistent error envelopes (`server/src/middleware/`)
- Vitest + Supertest tests, including a real in-memory MongoDB connection

### Phase 2 — authentication authority, RBAC and audit

```mermaid
sequenceDiagram
    participant U as User
    participant E as Express 2.0
    participant M as MongoDB
    participant F as FastAPI (legacy)

    U->>E: POST /api/v2/auth/login
    E->>M: Load user + bcrypt hash
    E->>E: Verify bcrypt, check lockout/status
    E->>M: Store hashed refresh token (family)
    E-->>U: Access JWT + httpOnly refresh cookie + CSRF cookie
    U->>E: GET /api/v2/auth/me (Bearer)
    E->>M: Reload user, check status and role
    E-->>U: Profile + permissions
    U->>F: GET /api/auth/me (same Bearer)
    F->>F: Verify with EXPRESS_JWT_SECRET (iss/aud/typ)
    F->>F: Resolve PostgreSQL user by legacySub
    F-->>U: Legacy response
```

- Express owns `users`, `refreshTokens` and `auditLogs` in MongoDB.
- Access tokens live 15 minutes and carry `sub`, `legacySub`, `appRole`,
  `role`, `permissions`, `iss`, `aud` and `jti`.
- Refresh tokens are opaque, SHA-256-hashed, rotated per use and grouped into
  families with reuse detection.
- Authorization uses a central four-role matrix and the **current** database
  role on Express APIs, so role changes and suspensions take effect immediately
  there. Logout revokes refresh families; an already issued access JWT remains
  valid until expiry.
- FastAPI verifies Express tokens with `EXPRESS_JWT_SECRET`, applies the
  Express role cap to an in-memory PostgreSQL user, and requires a linked active
  PostgreSQL account. It does not check live Express status/session revocation.
  Legacy FastAPI authentication endpoints and tokens remain enabled for
  compatibility, so the single-issuer decision is not fully realized yet.
- `GET /api/v2/system/info` reports `authentication`, `rbac`, `auditLogs` and
  `fastapiBridge`, `socketIO` and `eventEmitter` as `true`; `gemini` reflects
  whether a server key is configured and `legacyProxy` remains `false`.

See `docs/FLOODSAFE_2.0_PHASE_2.md` and `docs/ADR/` for the decisions.
# FloodSafe 2.0 data ownership update

Express/MongoDB owns authentication, audit records, flood alerts, incidents and
response teams. FastAPI/PostgreSQL owns monitoring stations, telemetry,
predictions and advisories. Express checks alert station references through the
FastAPI station detail endpoint with a bounded timeout; no PostgreSQL entities
are duplicated in MongoDB. Details and assignment consistency limitations are
documented in [Phase 3](FLOODSAFE_2.0_PHASE_3.md).

The Socket.IO server is attached to the Express HTTP server. A process-local
EventEmitter carries domain identifiers after successful writes; the gateway
reloads current persisted records and emits approved projections to authorized
rooms. Socket events do not become a second source of record.

## Phase 6 browser integration

The unchanged React route table authenticates against Express. The access JWT
is sent to both Express `/api/v2` and existing FastAPI `/api` resource routes;
the rotating refresh credential stays in an httpOnly Express cookie. Vite
proxies `/api/v2` and `/socket.io` to Express port 4000, while `/api` continues
to FastAPI port 8000. The operations page combines its original PostgreSQL
records with a separately labeled MongoDB-backed FloodSafe 2.0 panel. A
frontend Socket.IO bridge refreshes snapshots on authorized events and uses
the Express cookie refresh path after token expiry. No PostgreSQL copies of
MongoDB alerts, incidents, or response teams were introduced.
