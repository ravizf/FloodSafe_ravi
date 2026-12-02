# FloodSafe API Reference

Base URL (development): `http://localhost:8000/api`
Interactive OpenAPI documentation: `http://localhost:8000/docs` and `http://localhost:8000/redoc`

The FastAPI routers live in `backend/app/api/` and are mounted by `backend/app/api/router.py`.
All request and response bodies are JSON unless noted. Every endpoint below is implemented in this repository.

> FloodSafe is an academic prototype. Demonstration telemetry is synthetic; predictions are `SCENARIO` or `ML-INFERRED`; live weather and gauge adapters use keyless public providers; email and SMS delivery is sandboxed; no emergency-alert gateway is configured.

> Release verification is not accepted: all 140 Express tests passed in per-file serial runs, but the ordinary full-suite run is constrained by host paging resources; FastAPI pytest cannot start the configured Python runtime. See [`TESTING.md`](TESTING.md) and [`FINAL_ACCEPTANCE_REPORT.md`](FINAL_ACCEPTANCE_REPORT.md) for current results.

---

## 1. Authentication

Authentication uses OAuth2 bearer tokens signed with HS256. Passwords are stored as bcrypt hashes.

### Demo accounts

| Username | Password | Role | Capabilities |
|---|---|---|---|
| `admin` | `Admin@123` | `ADMIN` | All reads and writes, including destructive deletes and user management |
| `responder` | `Responder@123` | `RESPONDER` | Operational writes, checklists, advisories and report review; no admin deletes |
| `viewer` | `Viewer@123` | `VIEWER` | Read-only access to public data and no write operations |

These credentials are demonstration-only and are created by `backend/app/database/seed.py`.

### Log in with JSON

```powershell
$login = Invoke-RestMethod -Method Post `
  -Uri http://localhost:8000/api/auth/login `
  -ContentType 'application/json' `
  -Body '{"username":"admin","password":"Admin@123"}'

$token = $login.access_token
$headers = @{ Authorization = "Bearer $token" }
```

Response shape:

```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "refresh_token": "3f2c...",
  "token_type": "bearer",
  "user": {
    "id": 1,
    "username": "admin",
    "email": "admin@floodsafe.demo",
    "full_name": "Command Administrator",
    "role": "ADMIN",
    "is_active": true,
    "created_at": "2026-11-18T17:28:01Z"
  }
}
```

Refresh tokens are single-use. `POST /auth/refresh` rotates the pair; replaying a consumed token
revokes the whole token family and returns `401`.

### Log in with the Swagger form

`POST /api/auth/token` accepts `application/x-www-form-urlencoded` fields `username` and `password`.
This is the endpoint used by the **Authorize** button in `/docs`.

### Use the token

```powershell
Invoke-RestMethod -Uri http://localhost:8000/api/auth/me -Headers $headers
```

Send `Authorization: Bearer <token>` on every protected request. Tokens expire after the configured
`ACCESS_TOKEN_EXPIRE_MINUTES` (default 480 minutes).

### Role matrix

| Capability | Public | VIEWER | RESPONDER | ADMIN |
|---|---|---|---|---|
| Read dashboards, telemetry, zones, map, operations, advisories, reports | Yes | Yes | Yes | Yes |
| Run prediction / simulation | No | Yes | Yes | Yes |
| Read prediction / simulation history | No | Yes | Yes | Yes |
| Select the optional ML engine | No | Yes | Yes | Yes |
| Read ML status and model card | Yes | Yes | Yes | Yes |
| Submit a citizen report | Yes | Yes | Yes | Yes |
| Acknowledge an advisory | Yes | Yes | Yes | Yes |
| Create / update stations, readings, shelters, units, routes, incidents | No | No | Yes | Yes |
| Create advisories, review citizen reports, sync adapters | No | No | Yes | Yes |
| Sandbox notification dispatch / retry | No | No | Yes | Yes |
| Read notification status and history | No | Yes | Yes | Yes |
| IoT reading ingestion | No | No | Yes (JWT) | Yes (JWT) |
| Read spatial capabilities and query zones | Yes | Yes | Yes | Yes |
| Delete incidents | No | No | No | Yes |
| Delete stations, zones, shelters, units, routes | No | No | No | Yes |
| Create / update zones | No | No | Update only | Yes |
| List / create users | No | No | No | Yes |

`401 Unauthorized` means the token is missing, invalid or expired. `403 Forbidden` means the token is
valid but the role is not allowed. `422 Unprocessable Entity` reports validation errors.

---

## 2. Endpoint reference

### System

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/health` | Public | Service, database, dialect and PostGIS status |
| GET | `/system/info` | Public | Version, engines, implemented/simulated/not-configured lists |
| GET | `/system/status` | Public | Unified capability object for spatial, ML, live data, notifications and ingestion |

### Authentication

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/auth/login` | Public | JSON login; returns access and refresh tokens plus profile |
| POST | `/auth/token` | Public | OAuth2 password-form login for Swagger |
| POST | `/auth/refresh` | Public (refresh token) | Rotate a refresh token; reuse revokes the family |
| POST | `/auth/logout` | Public (refresh token) | Revoke the presented refresh token |
| GET | `/auth/me` | Any role | Current authenticated user |
| GET | `/auth/users` | ADMIN | List users |
| POST | `/auth/users` | ADMIN | Create a user |

### Dashboard

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/dashboard/summary` | Public | KPIs, station summaries, zone distribution, charts, advisories, health |
| GET | `/dashboard/system-health` | Public | Health cards used by the dashboard |

### Stations and telemetry

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/stations` | Public | List stations with latest readings; filters `status`, `search` |
| POST | `/stations` | ADMIN | Create a station |
| GET | `/stations/{station_id}` | Public | Station detail |
| PUT | `/stations/{station_id}` | ADMIN, RESPONDER | Update a station |
| DELETE | `/stations/{station_id}` | ADMIN | Delete a station and cascade its readings |
| GET | `/stations/{station_id}/readings` | Public | Readings for one station; `limit` (1-5000), `offset`, `hours` |
| POST | `/stations/{station_id}/readings` | ADMIN, RESPONDER | Add a manual reading |
| GET | `/sensor-readings` | Public | Query readings; `station_id`, `limit`, `offset`, `hours`, `source` |
| POST | `/sensor-readings` | ADMIN, RESPONDER | Add a reading using the optional `station_id` field |
| GET | `/sensor-readings/export` | Public | CSV export; `station_id`, `hours` |
| GET | `/rainfall-records` | Public | Rainfall history; `station_id`, `limit` |

### Flood zones

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/flood-zones` | Public | List zones ordered by risk score; filter `risk_level` |
| GET | `/flood-zones/{zone_id}` | Public | Zone detail |
| POST | `/flood-zones` | ADMIN | Create a zone |
| PUT | `/flood-zones/{zone_id}` | ADMIN, RESPONDER | Update zone fields |
| DELETE | `/flood-zones/{zone_id}` | ADMIN | Delete a zone |

### Tactical GIS

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/map/geojson` | Public | Combined GeoJSON `FeatureCollection` for zones, stations, shelters, units, routes and reports |
| GET | `/map/layers` | Public | Layer names, counts and availability |
| GET | `/map/spatial/capabilities` | Public | Active engine (`postgis` or `geojson`), geometry columns and index status |
| GET | `/map/spatial/zones` | Public | Zones intersecting a bbox, radius or risk level |
| GET | `/map/spatial/nearest` | Public | Nearest zones, stations and shelters to a point |
| GET | `/map/spatial/zones/{zone_id}/features` | Public | Stations and shelters intersecting a zone |
| GET | `/map/spatial/nearby-reports` | Public | Citizen reports within a radius |
| GET | `/map/spatial/coverage` | Public | Per-zone station, shelter and report coverage |
| POST | `/map/spatial/validate-geometry` | Public | Validate a GeoJSON geometry and report bounds |

### Emergency operations

All list endpoints are public. Create and update require `ADMIN` or `RESPONDER`. Deleting shelters,
units, routes and incidents requires `ADMIN`. The frontend hides delete controls for responders and
viewers to match this backend policy.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/shelters` | Public | List shelters with available capacity |
| POST | `/shelters` | ADMIN, RESPONDER | Create a shelter |
| PUT | `/shelters/{shelter_id}` | ADMIN, RESPONDER | Update a shelter |
| DELETE | `/shelters/{shelter_id}` | ADMIN | Delete a shelter |
| GET | `/response-units` | Public | List response units |
| POST | `/response-units` | ADMIN, RESPONDER | Create a unit |
| PUT | `/response-units/{unit_id}` | ADMIN, RESPONDER | Update a unit |
| DELETE | `/response-units/{unit_id}` | ADMIN | Delete a unit |
| GET | `/evacuation-routes` | Public | List evacuation routes |
| POST | `/evacuation-routes` | ADMIN, RESPONDER | Create a route |
| PUT | `/evacuation-routes/{route_id}` | ADMIN, RESPONDER | Update a route |
| DELETE | `/evacuation-routes/{route_id}` | ADMIN | Delete a route |
| GET | `/incidents` | Public | List incidents |
| POST | `/incidents` | ADMIN, RESPONDER | Create an incident with the default checklist |
| PUT | `/incidents/{incident_id}` | ADMIN, RESPONDER | Update an incident or its checklist |
| DELETE | `/incidents/{incident_id}` | ADMIN | Delete an incident |

### Advisories

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/advisories` | Public | Advisory history; optional `status_filter` (`DRAFT`, `ACTIVE`, `ACKNOWLEDGED`, `EXPIRED`) |
| GET | `/advisories/{advisory_id}` | Public | Advisory detail |
| POST | `/advisories` | ADMIN, RESPONDER | Create a bilingual CAP-inspired advisory |
| POST | `/advisories/{advisory_id}/acknowledge` | Public or any role | Mark an advisory acknowledged |

### Notifications (sandbox)

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/notifications/status` | Any role | Provider mode, sandbox counters, retry policy and live-send flag |
| GET | `/notifications` | Any role | Delivery history; `limit`, `offset`, `status_filter`, `channel` |
| GET | `/notifications/{delivery_id}` | Any role | Delivery detail including attempts |
| POST | `/notifications/advisories/{advisory_id}/dispatch` | ADMIN, RESPONDER | Queue sandbox email/SMS for an advisory |
| POST | `/notifications/{delivery_id}/retry` | ADMIN, RESPONDER | Retry a failed sandbox delivery |

### Prediction and simulation

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/predictions/features` | Public | The eight model inputs and active engine |
| GET | `/predictions/methodology` | Public | Weights, thresholds, normalisation and limitations |
| POST | `/predictions/run?engine=baseline\|ml` | Any role | Run and store an explainable or optional ML assessment |
| GET | `/predictions/history` | Any role | Stored predictions; `limit` (1-100) |
| GET | `/ml/status` | Public | Model card, metrics, labels, provenance and artefact inventory |
| POST | `/simulations/run` | Any role | Run and store a conceptual scenario |
| GET | `/simulations/history` | Any role | Stored simulation runs; `limit` (1-100) |
| GET | `/simulations/disclaimer` | Public | Scenario disclaimer and engine notes |

### Community reports

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/citizen-reports` | Public | List reports; optional `status_filter` (`UNVERIFIED`, `VERIFIED`, `REJECTED`) |
| POST | `/citizen-reports` | Public | Submit a waterlogging report |
| PATCH | `/citizen-reports/{report_id}` | ADMIN, RESPONDER | Verify or reject a report |

### Data management

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/data-sources` | Public | Adapter registry, mode and configuration status |
| GET | `/data-sources/health` | Public | Unified provider health, last-run audit and sensor freshness |
| GET | `/data-management/stats` | Public | Table row counts, provenance breakdown and capability summary |
| POST | `/data-sources/{source_id}/sync` | ADMIN, RESPONDER | Run a live adapter or the simulated generator; rejected for unconfigured stubs |
| POST | `/data-sources/simulated-sensors/sync` | ADMIN, RESPONDER | Generate synthetic readings |

### IoT ingestion

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/ingest/status` | Public | Accepted auth modes, batch limits, age/skew policy and idempotency rule |
| POST | `/ingest/readings` | Shared `X-Ingest-Key` or ADMIN/RESPONDER bearer | Validate and store a reading batch with SHA-256 receipts |

Ingestion rejects future timestamps beyond the clock-skew allowance, readings older than the age
limit, unknown stations and out-of-range values. Duplicate items are reported, never overwritten.

---

## 3. Request examples

### Run a prediction

```powershell
$body = @{
  station_id = 1
  rainfall_intensity_mm_hr = 55
  rainfall_duration_hours = 6
  water_level_m = 4.1
  rate_of_rise_m_hr = 0.35
  soil_saturation_pct = 78
  elevation_m = 280
  drainage_capacity_index = 42
  land_use_runoff_coefficient = 0.72
} | ConvertTo-Json

Invoke-RestMethod -Method Post `
  -Uri http://localhost:8000/api/predictions/run `
  -Headers $headers -ContentType 'application/json' -Body $body
```

The response contains `risk_score`, `risk_category`, per-factor `factors`, `affected_zones`, `actions`,
`engine`, `data_provenance: "SCENARIO"` and the stored `prediction_id`.

### Run with the optional ML engine

```powershell
Invoke-RestMethod -Method Post `
  -Uri 'http://localhost:8000/api/predictions/run?engine=ml' `
  -Headers $headers -ContentType 'application/json' -Body $body
```

If an artefact is loaded, the response also contains `model` with `probabilities`, `dataset_provenance`,
`dataset_name`, a `synthetic` flag and a warning. The deployed artefact is trained on observed NYC
FloodNet detections with ERA5-Land weather features and a temporal holdout; its metrics are real but
modest and are not a validated flood-forecast result. If no artefact exists, the API returns `409`
rather than silently falling back.

### Refresh the session

```powershell
$rotated = Invoke-RestMethod -Method Post `
  -Uri http://localhost:8000/api/auth/refresh `
  -ContentType 'application/json' `
  -Body (@{ refresh_token = $login.refresh_token } | ConvertTo-Json)

$headers = @{ Authorization = "Bearer $($rotated.access_token)" }
```

### Ingest an authenticated reading batch

```powershell
$batch = @{
  readings = @(
    @{
      station_id = 1
      recorded_at = (Get-Date).ToUniversalTime().ToString('o')
      water_level_m = 3.85
      discharge_m3s = 22.4
      source = 'IMPORTED'
      external_id = 'gateway-01-000123'
    }
  )
} | ConvertTo-Json -Depth 5

Invoke-RestMethod -Method Post `
  -Uri http://localhost:8000/api/ingest/readings `
  -Headers @{ 'X-Ingest-Key' = $env:INGEST_API_KEY } `
  -ContentType 'application/json' -Body $batch
```

### Dispatch an advisory to the sandbox

```powershell
Invoke-RestMethod -Method Post `
  -Uri http://localhost:8000/api/notifications/advisories/1/dispatch `
  -Headers $headers -ContentType 'application/json' `
  -Body (@{ channels = @('EMAIL'); recipients = @('duty.officer@example.org') } | ConvertTo-Json)
```

The delivery is recorded and the email is written to the local outbox. No SMTP server is contacted
unless live sending is explicitly enabled and configured.

### Run a scenario simulation

```powershell
$scenario = @{
  scenario_name = "Demo cloudburst"
  rainfall_intensity_mm_hr = 85
  rainfall_duration_hours = 4
  dam_release_m3s = 120
  initial_water_level_m = 3.2
  soil_saturation_pct = 82
  catchment_area_km2 = 42
  runoff_coefficient = 0.68
  simulation_hours = 12
} | ConvertTo-Json

Invoke-RestMethod -Method Post `
  -Uri http://localhost:8000/api/simulations/run `
  -Headers $headers -ContentType 'application/json' -Body $scenario
```

### Submit a citizen report (public)

```json
{
  "reporter_alias": "Anonymous citizen",
  "location_text": "Ambazari Road near the lake garden",
  "latitude": 21.1325,
  "longitude": 79.0455,
  "water_depth_cm": 45,
  "description": "Knee-deep water across the road; two-wheelers are stalling.",
  "zone_id": 1
}
```

### Review a citizen report

```json
{
  "status": "VERIFIED",
  "review_note": "Confirmed by field responder; location matches Z-AMB."
}
```

### Create an advisory

```json
{
  "zone_id": 1,
  "severity": "SEVERE",
  "headline": "Move to higher ground in Ambazari Lakeside",
  "description": "Water level is rising near the lake and low-lying streets are flooding.",
  "instruction": "Avoid the lakeside road and follow marked evacuation routes to the nearest shelter.",
  "headline_hi": "अंबाझरी लेकसाइड में ऊंचे स्थान पर जाएं",
  "description_hi": "झील के पास जलस्तर बढ़ रहा है और निचली सड़कों में पानी भर रहा है।",
  "instruction_hi": "झील के किनारे की सड़क से बचें और चिह्नित मार्ग से निकटतम आश्रय स्थल जाएं।",
  "expires_at": "2026-11-19T12:00:00Z",
  "status": "ACTIVE"
}
```

### Create an incident

```json
{
  "title": "Water overtopping at Ambazari bridge",
  "incident_type": "FLOOD",
  "zone_id": 1,
  "severity": "SEVERE",
  "status": "OPEN",
  "description": "Bridge approach is submerged; traffic is being diverted.",
  "assigned_to": "Responder Team A"
}
```

### Create a shelter

```json
{
  "name": "Demo Higher Secondary School Shelter",
  "address": "Demo Road, Nagpur",
  "latitude": 21.14,
  "longitude": 79.06,
  "capacity": 250,
  "occupied": 40,
  "has_medical": true,
  "has_generator": true,
  "is_accessible": true,
  "status": "OPEN"
}
```

### Add a manual reading

```json
{
  "water_level_m": 4.25,
  "discharge_m3s": 38.5,
  "rate_of_rise_m_hr": 0.18,
  "rainfall_mm": 12.4,
  "rainfall_intensity_mm_hr": 9.2,
  "soil_moisture_pct": 72,
  "source": "MANUAL",
  "source_detail": "Field officer demo entry"
}
```

### Trigger the simulated generator

```powershell
Invoke-RestMethod -Method Post `
  -Uri 'http://localhost:8000/api/data-sources/simulated-sensors/sync?count=6' `
  -Headers $headers
```

The generated rows carry `source: "SIMULATED"` and are labelled as synthetic. Unconfigured stubs such
as the DEM or historical-flood adapters return `501 Not Implemented` with an explicit `NOT CONFIGURED`
message. Live adapters record their outcome in the sync-run audit and can be inspected at
`/data-sources/health`.

---

## 4. Response conventions

### Pagination

List endpoints return:

```json
{
  "items": [],
  "total": 0
}
```

### Errors

FastAPI returns `{"detail": "..."}` for handled errors and a structured validation list for `422`:

```json
{
  "detail": [
    {
      "type": "greater_than_equal",
      "loc": ["body", "water_level_m"],
      "msg": "Input should be greater than or equal to 0",
      "input": -1
    }
  ]
}
```

| Status | Meaning |
|---|---|
| 200 | Success |
| 201 | Created |
| 401 | Missing, invalid or expired token |
| 403 | Authenticated but role not permitted |
| 404 | Record not found |
| 409 | Duplicate username/email, or requested ML engine has no artefact |
| 422 | Validation or cross-field rule failure |
| 501 | Data-source adapter is not configured |

### Provenance fields

- Telemetry and rainfall rows carry `source: "SIMULATED"`, `"IMPORTED"` (authenticated ingestion) or
  `"MANUAL"`.
- Baseline predictions and simulations carry `data_provenance: "SCENARIO"`; ML predictions carry
  `"ML-INFERRED"` plus the model name and probabilities.
- Zones carry `data_source: "SIMULATED"`.
- Notification deliveries record their provider mode and sandbox/live state; sync runs record their
  outcome and latency.
- `/health`, `/system/info`, `/system/status` and `/data-management/stats` report PostGIS, ML, live
  provider and notification status honestly.

No endpoint invents a live integration, and no endpoint sends an operational emergency alert.

---

## 5. FloodSafe 2.0 Phase 2 — Express API gateway

The 2.0 service is separate from the legacy API and listens on port `4000`
under `/api/v2`. The current frontend uses Express for 2.0 authentication.
FastAPI now verifies each Express access token online before accepting it, which
makes Express session revocation effective across both services. Legacy FastAPI
authentication routes remain reachable and continue accepting legacy tokens, so
Express is still not the single issuer across the whole application. The staged
cutover and remaining bridge limits are described in
[`SECURITY.md`](SECURITY.md#8-known-limitations) and
[`ENVIRONMENT.md`](ENVIRONMENT.md#5-staged-legacy-authentication-migration).

### 5.1 Platform

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/` | public | Service description and links |
| `GET` | `/api/v2/health` | public | API and MongoDB summary; `200` with `degraded` if MongoDB is down |
| `GET` | `/api/v2/health/live` | public | Liveness; always `200` while the process is alive |
| `GET` | `/api/v2/health/ready` | public | Readiness; `200` when MongoDB is up, `503` otherwise |
| `GET` | `/api/v2/system/info` | public | Phase, capability, role and auth-policy report |

### 5.2 Authentication

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `POST` | `/api/v2/auth/register` | public | Create a `REGISTERED_CITIZEN` and start a session |
| `POST` | `/api/v2/auth/login` | public | Sign in with email and password |
| `POST` | `/api/v2/auth/refresh` | refresh cookie + CSRF | Rotate the refresh token, return a new access token |
| `POST` | `/api/v2/auth/logout` | refresh cookie + CSRF (or bearer + CSRF) | Revoke the token family and clear cookies |
| `GET` | `/api/v2/auth/me` | bearer | Current user and effective permissions |
| `POST` | `/api/v2/internal/auth/introspect` | RS256 service assertion | Internal: confirm an access token's current session state |

`register` accepts only `name`, `email` and `password`; a supplied `role` is
rejected with `400`. Registration always creates a `REGISTERED_CITIZEN`.

`login` accepts `email` and `password`. Failures return a generic
`INVALID_CREDENTIALS` error, and repeated failures lock the account with
`429 ACCOUNT_LOCKED`.

Both return:

```json
{
  "user": {
    "id": "66f1...",
    "name": "Aarav Citizen",
    "email": "aarav@example.com",
    "role": "REGISTERED_CITIZEN",
    "status": "ACTIVE",
    "legacyUserId": null,
    "lastLoginAt": "2026-11-29T09:15:00.000Z",
    "createdAt": "2026-11-29T09:15:00.000Z",
    "updatedAt": "2026-11-29T09:15:00.000Z",
    "permissions": ["public:read", "ai:use"]
  },
  "accessToken": "<jwt>",
  "csrfToken": "<random>",
  "tokenType": "Bearer",
  "expiresIn": 900,
  "refreshExpiresIn": 604800
}
```

The refresh token is only set as an `httpOnly` cookie (`fs_refresh`) scoped to
`/api/v2/auth`. A readable `fs_csrf` cookie must be echoed in the
`X-CSRF-Token` header on `refresh` and `logout`; a missing or mismatched value
returns `403 CSRF_INVALID`.

### 5.3 Administration

All administrative endpoints require a bearer token and enforce the central
permission matrix on the current database role.

| Method | Path | Permission | Purpose |
|---|---|---|---|
| `GET` | `/api/v2/admin/users` | `user:manage` | Paginated list; filters `role`, `status`, `page`, `limit` |
| `PATCH` | `/api/v2/admin/users/:id/role` | `user:manage` | Change role; revokes the target's sessions |
| `PATCH` | `/api/v2/admin/users/:id/status` | `user:manage` | `ACTIVE` or `SUSPENDED` |
| `PATCH` | `/api/v2/admin/users/:id/legacy-link` | `user:manage` | Set or clear the legacy PostgreSQL id |
| `GET` | `/api/v2/admin/audit-logs` | `audit:read` | Paginated trail; filters `action`, `actorId` |

Self-modification is blocked (`409 SELF_MODIFICATION_FORBIDDEN`), and the last
active administrator cannot be demoted or suspended (`409 LAST_ADMIN_PROTECTED`).

### 5.4 Roles and permissions

| Permission | ADMINISTRATOR | EMERGENCY_AUTHORITY | FIELD_RESPONDER | REGISTERED_CITIZEN |
|---|:---:|:---:|:---:|:---:|
| `user:manage` | yes | no | no | no |
| `alert:manage` | yes | yes | no | no |
| `incident:manage` | yes | yes | yes | no |
| `team:manage` | yes | yes | no | no |
| `advisory:manage` | yes | yes | no | no |
| `public:read` | yes | yes | yes | yes |
| `ai:use` | yes | yes | yes | yes |
| `audit:read` | yes | yes | no | no |

### 5.5 FastAPI bridge

Access tokens carry `sub` (MongoDB id), `legacySub` (PostgreSQL id, when
linked), `appRole`, `role` (legacy `ADMIN`/`RESPONDER`/`VIEWER`), `permissions`,
`sid` (refresh-token family id), `typ`, `iss`, `aud`, `jti`, `iat` and `exp`.

FastAPI verifies these tokens with `EXPRESS_JWT_SECRET`, then confirms the exact
token online with Express:

```http
POST /api/v2/internal/auth/introspect
Authorization: Bearer <RS256 service assertion>
Content-Type: application/json

{ "accessToken": "<Express access token>" }
```

The assertion is signed by FastAPI's private key and contains `sub`, `iss`,
`aud`, `typ=service-introspection`, `jti`, `iat`, `exp` (30 s) and `ath`
(base64url SHA-256 of the access token). Express verifies the RSA signature,
issuer, audience, purpose, 45-second maximum age and token binding before
answering.

Express responds with `{ "active": false }` or the current identity:

```json
{
  "active": true,
  "sub": "66f1...",
  "legacySub": "42",
  "appRole": "EMERGENCY_AUTHORITY",
  "role": "RESPONDER",
  "sid": "a1b2...",
  "jti": "8f3c..."
}
```

Introspection rejects expired tokens, revoked or reused refresh families,
suspended accounts, changed roles, removed/changed `legacySub` links and tokens
without a session family. FastAPI requires the response claims to equal the
signed token claims and returns `401` for `{active:false}`. Transport failures,
service-assertion rejection or a malformed response return `503`; FastAPI never
falls back to trusting the JWT alone.

FastAPI then resolves the PostgreSQL user named by `legacySub`. It validates the
Express `appRole` and compatibility `role` pair, then uses a least-privilege
in-memory role: Administrator → `ADMIN`, Emergency Authority → `RESPONDER`,
Field Responder and Registered Citizen → `VIEWER`. This does not overwrite the
role in PostgreSQL. A token without a linked legacy account returns `403`.

Legacy FastAPI-issued tokens still work, so direct legacy login remains enabled
until the staged cutover is approved. Configuration, key separation and rotation
are documented in [`ENVIRONMENT.md`](ENVIRONMENT.md).

### 5.6 Error envelope

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Route not found: GET /api/v2/missing",
    "requestId": "4d3f...",
    "details": {}
  }
}
```

`details` appears only when structured context exists. Unknown errors never
expose stack traces or database messages.

### 5.7 Scope

Phase 2 delivered authentication, RBAC, audit logging and the FastAPI bridge.
Phase 3 operational REST APIs are documented below, Phase 4 Socket.IO events
are in section 7, and Phase 5 advisory-only Gemini endpoints are implemented.
Legacy `/api` endpoints remain served by FastAPI during the staged authentication
migration; legacy login/token/refresh and legacy JWT acceptance remain enabled
pending dependency evidence and approval. See
`docs/FLOODSAFE_2.0_PHASE_2.md` and `docs/FLOODSAFE_2.0_PHASE_4.md`.
# Express Phase 3 APIs

Flood operations endpoints are served from `/api/v2`: `/alerts`, `/incidents`,
and `/teams` (including their item, status, assignment, and availability
subroutes). Public alert reads expose active unexpired alerts. Incident routes
require authentication; citizen reports are scoped to their authenticated
reporter. Mutations use the central Phase 2 permissions. Full endpoint table is
in [Phase 3 documentation](FLOODSAFE_2.0_PHASE_3.md). Existing FastAPI endpoints
remain available under `/api` and remain the source of truth for stations,
readings, predictions, and advisories.

## Express Phase 4 real-time events

Socket.IO is hosted by the Express HTTP server. A connection must provide an
Express access JWT in `auth.accessToken` (or `auth.token`); query-string tokens
are not accepted. The socket verifies issuer, audience, expiry and token type,
then reloads the active account and requires the database role to match the
claim. Connections are disconnected when their access token expires. Clients
should refresh credentials and reconnect, then reload REST snapshots after a
reconnection because event delivery is live-only and has no replay buffer.

The server automatically joins authenticated users to `user:{id}`,
`role:{role}`, `alerts:public`, and `teams:public`. Clients cannot select those
rooms. Incident rooms require `incident:join` with an ObjectId; the server
checks current ownership, team membership, or manager role on every join and
rechecks room members before sending a later private update. `incident:leave`
accepts the incident identifier.

| Event | Audience | Payload |
|---|---|---|
| `alert:updated` | Authenticated users | Approved active, unexpired alert projection |
| `alert:removed` | Authenticated users | Alert ID after it becomes inactive/expired |
| `operations:alert` | Current administrators and emergency authorities | Alert management projection, including issuer and PostgreSQL station reference |
| `operations:incident` | Current administrators and emergency authorities | Safe incident projection |
| `incident:updated` | Reporter, currently assigned team members, and authorized incident-room members | Safe incident projection without reporter/team identifiers |
| `team:availability` | Authenticated users | Public team projection |
| `operations:team` | Current administrators and emergency authorities | Public team projection |
| `auth:expired` | The expiring connection | `{code: "TOKEN_EXPIRED"}`, then disconnect |

Clients may send `incident:join` and `incident:leave`; all operational update
events are server-originated from the EventEmitter bridge.

## Express Phase 5 AI assistance

All routes require an access JWT and `ai:use` permission (currently granted to
all four application roles). Requests are limited to 10 per minute per client.
The Gemini key is read only from Express `GEMINI_API_KEY`; it is never sent to
the browser. Provider output is validated against a task-specific schema. The
response is `{item:{provider,output,advisoryOnly:true,humanReviewRequired:true}}`.
If no key is configured or the provider fails, the endpoint returns a
deterministic safe fallback with `provider:"fallback"`.

| Method | Endpoint | Request | Scope |
|---|---|---|---|
| POST | `/api/v2/ai/flood-summary` | `{context}` | Summarizes supplied situation text; it is not a verified forecast |
| POST | `/api/v2/ai/incident-summary` | `{incidentId}` | Applies the Phase 3 incident visibility/ownership rules |
| POST | `/api/v2/ai/response-suggestions` | `{incidentId}` | Non-binding options for human review; performs no dispatch or mutation |
| POST | `/api/v2/ai/safety-guidance` | `{question}` | General public safety information; defers to local authorities |

Input schemas are strict and bounded. Prompts treat supplied fields as
untrusted data and instruct the provider to ignore embedded instructions. The
backend uses the Google Gemini Interactions REST API with `store:false`, a
15-second default timeout, bounded response size, and strict local Zod
validation. Configure `GEMINI_MODEL` and `GEMINI_REQUEST_TIMEOUT_MS` in the
server environment. See [Phase 5 documentation](FLOODSAFE_2.0_PHASE_5.md).

## Phase 6 browser integration

The React Emergency Operations page calls the Express endpoints for public
alerts, incident reporting/feed, response-team listing/availability, alert
lifecycle controls, incident assignment/status, and team creation. Incident
feeds and AI safety guidance require an authenticated Express session; the
browser does not submit reporter identity. Public responses use approved
fields. The existing CAP advisory and PostgreSQL response-unit features
continue to use FastAPI. For local development, Vite routes `/api/v2/*` to
Express and legacy `/api/*` to FastAPI; `/socket.io` is proxied to Express.
See [Phase 6 documentation](FLOODSAFE_2.0_PHASE_6.md).
