# FloodSafe Database ER Diagram

The production schema is defined by the SQLAlchemy models in `backend/app/models/` and the Alembic revisions in `backend/migrations/versions/`. This diagram reflects the implemented relational schema.

- GeoJSON geometry is stored in portable `JSON` columns. When PostGIS is available, migration `0005_postgis_spatial_layer` adds geometry columns, GiST indexes and sync triggers; native spatial SQL is used only when the probe confirms the extension, otherwise the JSON representation is queried in Python.
- Migration `0004_platform_extensions` adds the security, notification, ingestion and provider-audit tables shown below. It is additive: no existing table is dropped or rewritten, and its downgrade removes only the new tables.
- `users` are linked to `refresh_tokens`; operational records keep display/audit strings rather than user foreign keys.
- Check constraints enforce statuses, risk levels, ranges and capacity rules.

```mermaid
erDiagram
    USERS {
        int id PK
        string username UK "unique, indexed"
        string email UK "unique"
        string full_name
        string hashed_password "bcrypt hash"
        string role "ADMIN | RESPONDER | VIEWER"
        boolean is_active
        datetime created_at
    }

    MONITORING_STATIONS {
        int id PK
        string code UK "unique station code"
        string name
        float latitude "check -90..90"
        float longitude "check -180..180"
        string river_name
        string district "indexed"
        float catchment_area_km2
        float alert_stage_m
        float flood_stage_m
        float major_flood_stage_m
        float historical_crest_m
        string status "ACTIVE | MAINTENANCE | OFFLINE"
        string sensor_type
        datetime installed_at
        datetime last_updated "indexed"
        datetime created_at
    }

    SENSOR_READINGS {
        int id PK
        int station_id FK "monitoring_stations.id, CASCADE"
        float water_level_m "check >= 0"
        float discharge_m3s
        float rate_of_rise_m_hr
        float rainfall_mm "check >= 0"
        float rainfall_intensity_mm_hr
        float soil_moisture_pct "check 0..100"
        float temperature_c
        string source "SIMULATED | IMPORTED"
        string source_detail
        datetime recorded_at "indexed"
        datetime created_at
    }

    RAINFALL_RECORDS {
        int id PK
        int station_id FK "monitoring_stations.id, SET NULL"
        float rainfall_mm
        float duration_hours
        float intensity_mm_hr
        string source "SIMULATED"
        text source_detail
        datetime recorded_at "indexed"
    }

    FLOOD_ZONES {
        int id PK
        string code UK
        string name
        text description
        string risk_level "LOW | MODERATE | HIGH | CRITICAL"
        float risk_score "check 0..100"
        int population
        float area_km2
        float centroid_lat
        float centroid_lon
        json geometry_geojson "portable GeoJSON polygon"
        float elevation_m
        float drainage_capacity_index
        string land_use
        string data_source "SIMULATED"
        datetime updated_at
    }

    SHELTERS {
        int id PK
        string name
        string address
        float latitude
        float longitude
        int capacity "check >= 0"
        int occupied "check >= 0"
        boolean has_medical
        boolean has_generator
        boolean is_accessible
        string status "OPEN | FULL | CLOSED"
        text notes
        datetime created_at
        datetime updated_at
    }

    RESPONSE_UNITS {
        int id PK
        string unit_code UK
        string unit_type
        string status "AVAILABLE | ASSIGNED | EN_ROUTE | OFFLINE"
        int assigned_zone_id FK "flood_zones.id, SET NULL"
        float latitude
        float longitude
        int personnel_count
        string contact_channel
        datetime updated_at
    }

    EVACUATION_ROUTES {
        int id PK
        string route_name
        string start_point
        string end_point
        float start_lat
        float start_lon
        float end_lat
        float end_lon
        float distance_km
        string status "OPEN | RESTRICTED | BLOCKED"
        string risk_level "LOW | MODERATE | HIGH | CRITICAL"
        json geometry_geojson "portable GeoJSON LineString"
        text notes
        datetime updated_at
    }

    INCIDENTS {
        int id PK
        string title
        string incident_type
        int zone_id FK "flood_zones.id, SET NULL"
        string severity "MINOR | MODERATE | SEVERE | EXTREME"
        string status "OPEN | IN_PROGRESS | RESOLVED"
        text description
        json checklist "five-step response checklist"
        string assigned_to
        datetime created_at
        datetime updated_at
    }

    EMERGENCY_ADVISORIES {
        int id PK
        string identifier UK
        int zone_id FK "flood_zones.id, SET NULL"
        string severity "MINOR | MODERATE | SEVERE | EXTREME"
        string headline
        text description
        text instruction
        string headline_hi
        text description_hi
        text instruction_hi
        string status "DRAFT | ACTIVE | ACKNOWLEDGED | EXPIRED"
        boolean is_demo
        string issued_by
        datetime issued_at "indexed"
        datetime expires_at
        datetime acknowledged_at
        string acknowledged_by
        datetime created_at
    }

    FLOOD_PREDICTIONS {
        int id PK
        int station_id FK "monitoring_stations.id, SET NULL"
        json inputs "eight model inputs"
        float risk_score "check 0..100"
        string risk_category "indexed"
        json factors "per-factor contributions"
        json affected_zones
        json actions
        string engine "explainable-weighted-v1"
        string data_provenance "SCENARIO"
        string created_by
        datetime created_at "indexed"
    }

    SIMULATION_RUNS {
        int id PK
        string scenario_name
        json inputs
        float risk_score
        string risk_category
        json factors
        json affected_zones
        json actions
        json timeline "hourly scenario timeline"
        float peak_water_level_m
        float runoff_volume_m3
        string engine "scenario-hydrology-v1"
        string data_provenance "SCENARIO"
        string created_by
        datetime created_at "indexed"
    }

    CITIZEN_REPORTS {
        int id PK
        string reporter_alias
        string location_text
        float latitude
        float longitude
        float water_depth_cm "check >= 0"
        text description
        int zone_id FK "flood_zones.id, SET NULL"
        string status "UNVERIFIED | VERIFIED | REJECTED"
        string reviewed_by
        text review_note
        datetime created_at "indexed"
        datetime reviewed_at
    }

    REFRESH_TOKENS {
        int id PK
        int user_id FK "users.id, CASCADE"
        string token_hash UK "SHA-256 hash"
        string family_id "rotation family"
        datetime issued_at
        datetime expires_at
        datetime revoked_at
        string replaced_by_hash
        string user_agent
        string ip_address
        datetime last_used_at
    }

    LOGIN_ATTEMPTS {
        int id PK
        string username "indexed"
        string ip_address
        boolean success
        string failure_reason
        datetime created_at "indexed"
    }

    NOTIFICATIONS {
        int id PK
        string alert_ref "indexed"
        int advisory_id FK "emergency_advisories.id, SET NULL"
        string channel "EMAIL | SMS"
        string recipient
        string subject
        text body
        string status "QUEUED | SENT | FAILED | SUPPRESSED | RETRYING"
        string provider
        string provenance "SANDBOX | LIVE"
        boolean live_send
        string idempotency_key UK
        int attempts
        int max_attempts
        text last_error
        string external_id
        json payload
        string created_by
        datetime sent_at
        datetime created_at
        datetime updated_at
    }

    NOTIFICATION_DELIVERIES {
        int id PK
        int notification_id FK "notifications.id, CASCADE"
        int attempt
        string status
        string provider
        text detail
        datetime created_at
    }

    INGEST_RECEIPTS {
        int id PK
        int station_id FK "monitoring_stations.id, SET NULL"
        string dedup_key UK "SHA-256 receipt"
        string source "IMPORTED"
        string source_detail
        datetime recorded_at
        boolean accepted
        string rejection_reason
        int reading_id
        datetime created_at
    }

    DATA_SOURCE_RUNS {
        int id PK
        string source_id "indexed"
        string status
        string provenance
        int records_created
        int latency_ms
        text detail
        datetime started_at "indexed"
        datetime finished_at
    }

    MONITORING_STATIONS ||--o{ SENSOR_READINGS : "records"
    MONITORING_STATIONS |o--o{ RAINFALL_RECORDS : "records"
    MONITORING_STATIONS |o--o{ FLOOD_PREDICTIONS : "evaluated at"
    MONITORING_STATIONS |o--o{ INGEST_RECEIPTS : "receipt"
    FLOOD_ZONES ||--o{ RESPONSE_UNITS : "assigned zone"
    FLOOD_ZONES ||--o{ INCIDENTS : "affects"
    FLOOD_ZONES ||--o{ EMERGENCY_ADVISORIES : "covers"
    FLOOD_ZONES ||--o{ CITIZEN_REPORTS : "located in"
    USERS ||--o{ REFRESH_TOKENS : "owns sessions"
    EMERGENCY_ADVISORIES |o--o{ NOTIFICATIONS : "dispatched as"
    NOTIFICATIONS ||--o{ NOTIFICATION_DELIVERIES : "attempts"
```

## Relationship summary

| Parent | Child | Foreign key | On delete |
|---|---|---|---|
| `monitoring_stations` | `sensor_readings` | `station_id` | CASCADE |
| `monitoring_stations` | `rainfall_records` | `station_id` | SET NULL |
| `monitoring_stations` | `flood_predictions` | `station_id` | SET NULL |
| `flood_zones` | `response_units` | `assigned_zone_id` | SET NULL |
| `flood_zones` | `incidents` | `zone_id` | SET NULL |
| `flood_zones` | `emergency_advisories` | `zone_id` | SET NULL |
| `flood_zones` | `citizen_reports` | `zone_id` | SET NULL |
| `users` | `refresh_tokens` | `user_id` | CASCADE |
| `monitoring_stations` | `ingest_receipts` | `station_id` | SET NULL |
| `emergency_advisories` | `notifications` | `advisory_id` | SET NULL |
| `notifications` | `notification_deliveries` | `notification_id` | CASCADE |

`users`, `shelters`, `evacuation_routes`, `simulation_runs`, `login_attempts` and `data_source_runs` are otherwise independent tables. `shelters` and `routes` are map features, not zone children. `simulation_runs` stores scenario output and has no zone/station foreign key.

## Indexes and constraints

- Unique: `users.username`, `users.email`, `monitoring_stations.code`, `flood_zones.code`, `response_units.unit_code`, `emergency_advisories.identifier`.
- Time-series indexes: `sensor_readings(station_id, recorded_at)`, `sensor_readings(recorded_at)`, `rainfall_records(station_id, recorded_at)`.
- Status indexes: stations, zones, units, reports, predictions.
- Check constraints include station coordinate ranges, non-negative water/rainfall values, soil moisture 0–100, zone/prediction scores 0–100, shelter capacity/occupancy, and allowed enum strings.
- The optional PostGIS migration adds `geom` columns and GiST indexes for zones and routes when the extension exists.
- Platform tables add unique `refresh_tokens.token_hash`, `notifications.idempotency_key` and `ingest_receipts.dedup_key`, plus indexes on token families, login attempts, notification status/time, source-run time and ingest station/time.

---

## FloodSafe 2.0 MongoDB collections

Phase 2 creates the identity, session and audit collections. The remaining
collections are the approved Phase 3 domain model. Ownership is recorded in
`docs/ADR/0003-data-ownership.md`; PostgreSQL remains the system of record for
stations, readings, zones, predictions, simulations, shelters, response units,
routes, legacy incidents, advisories and citizen reports.

```mermaid
erDiagram
    USERS ||--o{ REFRESH_TOKENS : "rotates"
    USERS ||--o{ AUDIT_LOGS : "acts"
    USERS ||--o{ NOTIFICATIONS : "receives"
    USERS ||--o{ AI_CONVERSATIONS : "starts"
    USERS ||--o{ FLOOD_ALERTS : "creates"
    FLOOD_ALERTS ||--o{ EMERGENCY_INCIDENTS : "escalates to"
    EMERGENCY_INCIDENTS ||--o{ RESPONSE_TEAMS : "assigns"
    EMERGENCY_INCIDENTS ||--o{ NOTIFICATIONS : "triggers"
    FLOOD_ALERTS ||--o{ AI_CONVERSATIONS : "drafts"
```

| Collection | Purpose | Key fields | Phase |
|---|---|---|---|
| `users` | 2.0 identity | `email` (unique), `passwordHash`, `role`, `status`, `legacyUserId`, `failedLoginAttempts`, `lockoutUntil`, `lastLoginAt` | 2 |
| `refreshTokens` | rotating refresh families | `tokenHash` (unique), `familyId`, `userId`, `expiresAt`, `revokedAt`, `replacedByTokenHash`, `lastUsedAt` | 2 |
| `auditLogs` | append-only operational audit | `actorId`, `actorEmail`, `action`, `outcome`, `resourceType`, `resourceId`, `requestId`, `ip`, `userAgent`, `metadata` | 2 |
| `floodAlerts` | 2.0 alert lifecycle | `alertCode` (unique), `severity`, `status`, `zoneCode`, `legacyAdvisoryId`, `createdBy` | 3 |
| `emergencyIncidents` | 2.0 command record | `incidentCode` (unique), `alertId`, `legacyIncidentId`, `status`, `commander`, `timeline` | 3 |
| `responseTeams` | 2.0 team assignment | `teamCode` (unique), `responseUnitCode`, `incidentId`, `status`, `members`, `location` | 3 |
| `notifications` | realtime delivery record | `recipientId`, `channel`, `incidentId`, `status`, `readAt`, `deliveredAt` | 3 |
| `aiConversations` | AI traceability | `userId`, `alertId`, `provider`, `prompt`, `response`, `approvalStatus`, `approvedBy` | 5 |

### Cross-store references

- `users.legacyUserId` → PostgreSQL `users.id` (compatibility mirror only).
- `floodAlerts.legacyAdvisoryId` → PostgreSQL `emergency_advisories.id`.
- `emergencyIncidents.legacyIncidentId` → PostgreSQL `incidents.id`.
- `responseTeams.responseUnitCode` → PostgreSQL `response_units.unit_code`.
- `floodAlerts.zoneCode` → PostgreSQL `flood_zones.code`.

No field is written by both stores. Values are stored as stable identifiers, not
embedded copies of mutable legacy rows.

### Indexes

Implemented in Phase 2:

- `users.email` unique; `users.legacyUserId` unique **partial** on string values
  so unlinked accounts storing `null` do not collide; `users.role + status`;
  `users.createdAt`.
- `refreshTokens.tokenHash` unique; `refreshTokens.familyId`;
  `refreshTokens.userId + revokedAt`; `refreshTokens.expiresAt`.
- `auditLogs.createdAt`; `auditLogs.actorId + createdAt`;
  `auditLogs.action + createdAt`.

Planned for Phase 3/5:

- `floodAlerts.alertCode` unique; `floodAlerts.status + severity + createdAt`.
- `emergencyIncidents.incidentCode` unique; `emergencyIncidents.status + createdAt`.
- `responseTeams.teamCode` unique; `responseTeams.incidentId`.
- `notifications.recipientId + createdAt`; `notifications.status`.
- `auditLogs.resourceType + resourceId`.
- `aiConversations.userId + createdAt`; `aiConversations.approvalStatus`.

These remaining indexes are defined with their Mongoose schemas and validation
tests in the phase that introduces each collection.
# Phase 3 MongoDB operational relationships

```mermaid
erDiagram
  USER ||--o{ INCIDENT : reports
  USER ||--o{ FLOOD_ALERT : issues
  RESPONSE_TEAM o|--o{ INCIDENT : assigned_to
  INCIDENT o|--o| RESPONSE_TEAM : current_assignment
  POSTGRES_STATION ||--o{ FLOOD_ALERT : referenced_by
```

`POSTGRES_STATION` is an external reference only; it is not a MongoDB collection.
See [Phase 3](FLOODSAFE_2.0_PHASE_3.md) for fields and indexes.
