# FloodSafe API Reference

Base URL (development): `http://localhost:8000/api`
Interactive OpenAPI documentation: `http://localhost:8000/docs` and `http://localhost:8000/redoc`

The FastAPI routers live in `backend/app/api/` and are mounted by `backend/app/api/router.py`.
All request and response bodies are JSON unless noted. Every endpoint below is implemented in this repository.

> FloodSafe is an academic prototype. Telemetry is synthetic, predictions are `SCENARIO`, and no live weather, satellite or emergency-alert integration is configured.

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
| Submit a citizen report | Yes | Yes | Yes | Yes |
| Acknowledge an advisory | Yes | Yes | Yes | Yes |
| Create / update stations, readings, shelters, units, routes, incidents | No | No | Yes | Yes |
| Create advisories, review citizen reports, sync simulated data | No | No | Yes | Yes |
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
| GET | `/system/info` | Public | Version, engines, implemented/simulated/future lists |

### Authentication

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/auth/login` | Public | JSON login; returns JWT and profile |
| POST | `/auth/token` | Public | OAuth2 password-form login for Swagger |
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

### Prediction and simulation

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/predictions/features` | Public | The eight model inputs and active engine |
| GET | `/predictions/methodology` | Public | Weights, thresholds, normalisation and limitations |
| POST | `/predictions/run` | Any role | Run and store an explainable risk assessment |
| GET | `/predictions/history` | Any role | Stored predictions; `limit` (1-100) |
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
| GET | `/data-sources` | Public | Adapter registry and honest configuration status |
| GET | `/data-management/stats` | Public | Table row counts, provenance breakdown and PostGIS status |
| POST | `/data-sources/{source_id}/sync` | ADMIN, RESPONDER | Run an adapter; only `simulated-sensors` is configured |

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

The generated rows carry `source: "SIMULATED"` and are labelled as synthetic. Calling a stub adapter
such as `weather-service` returns `501 Not Implemented` with an explicit `NOT CONFIGURED` message.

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
| 409 | Duplicate username or email |
| 422 | Validation or cross-field rule failure |
| 501 | Data-source adapter is not configured |

### Provenance fields

- Telemetry and rainfall rows carry `source: "SIMULATED"` (or `MANUAL` / `IMPORTED` for entries you add).
- Predictions and simulations carry `data_provenance: "SCENARIO"`.
- Zones carry `data_source: "SIMULATED"`.
- `/health`, `/system/info` and `/data-management/stats` report PostGIS availability and integration status honestly.

No endpoint returns real weather, satellite, municipal GIS or emergency-broadcast data.
