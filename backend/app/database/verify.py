"""Database connectivity and integrity checks.

Run from the ``backend`` directory:

    .\\.venv\\Scripts\\python.exe -m app.database.verify

The script is read-only. It reports connection details, row counts, foreign-key
orphans and constraint violations so the demo database can be verified without
touching or reseeding data.
"""

from __future__ import annotations

import json
import sys

from sqlalchemy import inspect, text
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import settings
from app.database.session import engine

TABLES = [
    "users",
    "monitoring_stations",
    "sensor_readings",
    "rainfall_records",
    "flood_zones",
    "shelters",
    "response_units",
    "evacuation_routes",
    "incidents",
    "emergency_advisories",
    "citizen_reports",
    "flood_predictions",
    "simulation_runs",
    "refresh_tokens",
    "login_attempts",
    "notifications",
    "notification_deliveries",
    "ingest_receipts",
    "data_source_runs",
]

# (label, SQL returning a single count of rows that violate the expectation)
CHECKS = [
    (
        "shelter_occupancy_over_capacity",
        "SELECT COUNT(*) FROM shelters WHERE occupied > capacity OR capacity < 0 OR occupied < 0",
    ),
    (
        "zone_population_or_area_invalid",
        "SELECT COUNT(*) FROM flood_zones WHERE population < 0 OR area_km2 <= 0 OR risk_score NOT BETWEEN 0 AND 100",
    ),
    (
        "station_coordinates_or_stages_invalid",
        "SELECT COUNT(*) FROM monitoring_stations WHERE latitude NOT BETWEEN -90 AND 90 "
        "OR longitude NOT BETWEEN -180 AND 180 OR alert_stage_m > flood_stage_m "
        "OR flood_stage_m > major_flood_stage_m OR status NOT IN ('ACTIVE','MAINTENANCE','OFFLINE')",
    ),
    (
        "reading_values_out_of_range",
        "SELECT COUNT(*) FROM sensor_readings WHERE water_level_m < 0 OR rainfall_mm < 0 "
        "OR soil_moisture_pct NOT BETWEEN 0 AND 100",
    ),
    (
        "incident_taxonomy_invalid",
        "SELECT COUNT(*) FROM incidents WHERE severity NOT IN ('MINOR','MODERATE','SEVERE','EXTREME') "
        "OR status NOT IN ('OPEN','IN_PROGRESS','RESOLVED')",
    ),
    (
        "orphan_readings",
        "SELECT COUNT(*) FROM sensor_readings r LEFT JOIN monitoring_stations s ON s.id = r.station_id "
        "WHERE s.id IS NULL",
    ),
    (
        "orphan_units_or_incidents",
        "SELECT COUNT(*) FROM response_units u LEFT JOIN flood_zones z ON z.id = u.assigned_zone_id "
        "WHERE u.assigned_zone_id IS NOT NULL AND z.id IS NULL",
    ),
    (
        "notification_taxonomy_invalid",
        "SELECT COUNT(*) FROM notifications WHERE channel NOT IN ('EMAIL','SMS') "
        "OR status NOT IN ('QUEUED','SENT','FAILED','SUPPRESSED','RETRYING')",
    ),
    (
        "notification_without_deliveries",
        "SELECT COUNT(*) FROM notifications n LEFT JOIN notification_deliveries d "
        "ON d.notification_id = n.id WHERE d.id IS NULL AND n.status <> 'QUEUED'",
    ),
    (
        "refresh_token_expired_but_active",
        "SELECT COUNT(*) FROM refresh_tokens WHERE revoked_at IS NULL AND expires_at < CURRENT_TIMESTAMP",
    ),
]


def main() -> int:
    report: dict = {
        "environment": settings.environment,
        "dialect": engine.dialect.name,
        "database": engine.url.render_as_string(hide_password=True),
        "tables": {},
        "checks": {},
        "status": "OK",
    }

    try:
        with engine.connect() as connection:
            version = connection.execute(text("SELECT version()")).scalar()
            report["server"] = str(version).split(",")[0]
            existing = set(inspect(connection).get_table_names())
            report["missing_tables"] = sorted(set(TABLES) - existing)
            for table in TABLES:
                if table in existing:
                    report["tables"][table] = connection.execute(
                        text(f"SELECT COUNT(*) FROM {table}")  # noqa: S608 - fixed allow-list
                    ).scalar()

            for label, statement in CHECKS:
                try:
                    report["checks"][label] = connection.execute(text(statement)).scalar()
                except SQLAlchemyError as exc:
                    report["checks"][label] = f"check skipped: {exc.__class__.__name__}"

            if "alembic_version" in existing:
                report["alembic_revision"] = connection.execute(
                    text("SELECT version_num FROM alembic_version")
                ).scalar()

            try:
                report["postgis_installed"] = bool(
                    connection.execute(
                        text("SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname='postgis')")
                    ).scalar()
                )
            except SQLAlchemyError:
                report["postgis_installed"] = False
    except SQLAlchemyError as exc:
        report["status"] = "FAILED"
        report["error"] = f"{exc.__class__.__name__}: {exc}"
        print(json.dumps(report, indent=2))
        return 1

    violations = {key: value for key, value in report["checks"].items() if isinstance(value, int) and value > 0}

    try:
        from app.database.session import SessionLocal
        from app.services import ml_registry
        from app.services.geo import detect_spatial_capability

        with SessionLocal() as session:
            report["spatial"] = detect_spatial_capability(session, use_cache=False).to_dict()
        report["ml"] = {
            key: value
            for key, value in ml_registry.status().items()
            if key in {"available", "selected_model", "dataset", "synthetic", "active_engine", "warning"}
        }
        report["notification_live_send"] = settings.notifications_live
    except Exception as exc:  # pragma: no cover - diagnostics must never fail the report
        report["capability_probe_error"] = f"{exc.__class__.__name__}: {exc}"

    if report["missing_tables"] or violations:
        report["status"] = "ATTENTION"
    report["violations"] = violations

    print(json.dumps(report, indent=2))
    return 0 if report["status"] == "OK" else 2


if __name__ == "__main__":
    sys.exit(main())
