# FloodSafe Database ER Diagram

The production schema is defined by the SQLAlchemy models in `backend/app/models/` and the Alembic revisions in `backend/migrations/versions/`. This diagram reflects the implemented relational schema.

- GeoJSON geometry is stored in portable `JSON` columns. When PostGIS is available, migration `0002_optional_postgis` adds optional geometry columns and GiST indexes; the application continues to use the JSON representation.
- `users` are not linked by foreign keys to operational records. Names such as `issued_by`, `acknowledged_by`, `reviewed_by`, `assigned_to` and `created_by` are display/audit strings.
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

    MONITORING_STATIONS ||--o{ SENSOR_READINGS : "records"
    MONITORING_STATIONS |o--o{ RAINFALL_RECORDS : "records"
    MONITORING_STATIONS |o--o{ FLOOD_PREDICTIONS : "evaluated at"
    FLOOD_ZONES ||--o{ RESPONSE_UNITS : "assigned zone"
    FLOOD_ZONES ||--o{ INCIDENTS : "affects"
    FLOOD_ZONES ||--o{ EMERGENCY_ADVISORIES : "covers"
    FLOOD_ZONES ||--o{ CITIZEN_REPORTS : "located in"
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

`users`, `shelters`, `evacuation_routes` and `simulation_runs` are independent tables. `shelters` and `routes` are map features, not zone children. `simulation_runs` stores scenario output and has no zone/station foreign key.

## Indexes and constraints

- Unique: `users.username`, `users.email`, `monitoring_stations.code`, `flood_zones.code`, `response_units.unit_code`, `emergency_advisories.identifier`.
- Time-series indexes: `sensor_readings(station_id, recorded_at)`, `sensor_readings(recorded_at)`, `rainfall_records(station_id, recorded_at)`.
- Status indexes: stations, zones, units, reports, predictions.
- Check constraints include station coordinate ranges, non-negative water/rainfall values, soil moisture 0–100, zone/prediction scores 0–100, shelter capacity/occupancy, and allowed enum strings.
- The optional PostGIS migration adds `geom` columns and GiST indexes for zones and routes when the extension exists.
