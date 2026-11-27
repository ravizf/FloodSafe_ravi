"""Provision the optional PostGIS spatial layer, then report the result.

Run from ``backend``:

    .\\.venv\\Scripts\\python.exe -m app.database.geo_setup

The command is idempotent and non-destructive. On a PostgreSQL server without
the PostGIS package it prints an explicit ``skipped`` report and exits 0,
because the application intentionally supports a GeoJSON fallback.

This is a *capability* setup, not a data migration: it only adds nullable
geometry columns, GiST indexes and copies coordinates out of the existing
GeoJSON/latitude/longitude columns. Dropping or rewriting business data is
never performed.
"""

from __future__ import annotations

import json
import sys

from sqlalchemy.exc import SQLAlchemyError

from app.core.config import settings
from app.database.session import engine
from app.services.geo import detect_spatial_capability, invalidate_capability_cache, provision_postgis

# ORM model imports register the tables used below.
from app.models import FloodZone, MonitoringStation, Shelter  # noqa: F401


def main() -> int:
    report: dict = {
        "database": engine.url.render_as_string(hide_password=True),
        "environment": settings.environment,
        "requested_mode": "postgis-if-available",
    }
    try:
        with engine.begin() as connection:
            report["provisioning"] = provision_postgis(connection)
    except SQLAlchemyError as exc:
        report["status"] = "FAILED"
        report["error"] = f"{exc.__class__.__name__}: {exc}"
        print(json.dumps(report, indent=2))
        return 1

    invalidate_capability_cache()
    from app.database.session import SessionLocal

    with SessionLocal() as db:
        capability = detect_spatial_capability(db, use_cache=False)
        report["capability"] = capability.to_dict()

    if settings.postgis_required and capability.storage_mode != "postgis":
        report["status"] = "REQUIRED_BUT_UNAVAILABLE"
        print(json.dumps(report, indent=2))
        return 2

    report["status"] = "OK" if capability.storage_mode == "postgis" else "FALLBACK"
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
