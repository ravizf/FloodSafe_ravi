from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.constants import DISCLAIMER
from app.core.dependencies import require_roles
from app.database.session import check_database, get_db
from app.models import User
from app.services import ml_registry
from app.services.geo import detect_spatial_capability
from app.services.legacy_auth_monitor import legacy_auth_usage
from app.services.platform_status import platform_status

router = APIRouter(tags=["System"])


@router.get("/health", summary="Service and database health")
def health(db: Session = Depends(get_db)) -> dict:
    database_ok = check_database()
    backend = db.get_bind().dialect.name
    capability = detect_spatial_capability(db)
    ml = ml_registry.status()
    return {
        "status": "ok" if database_ok else "degraded",
        "app": settings.app_name,
        "version": settings.app_version,
        "environment": settings.environment,
        "database": "connected" if database_ok else "unavailable",
        "database_backend": backend,
        "postgis": capability.storage_mode == "postgis",
        "postgis_installed": capability.postgis_installed,
        "spatial_storage_mode": capability.storage_mode,
        "ml_available": bool(ml.get("available")),
        "notification_live_send": settings.notifications_live,
        "disclaimer": DISCLAIMER,
        "timestamp": __import__("datetime").datetime.now(__import__("datetime").timezone.utc),
    }


@router.get("/system/status", summary="Unified capability and verification status")
def system_status(db: Session = Depends(get_db)) -> dict:
    return platform_status(db)


@router.get(
    "/system/legacy-auth-usage",
    summary="Legacy FastAPI authentication usage counters (admin)",
)
def system_legacy_auth_usage(_: User = Depends(require_roles("ADMIN"))) -> dict:
    """Evidence for the staged legacy-auth retirement decision.

    Counts are process-local and contain no credentials or client identifiers.
    """
    return legacy_auth_usage()


@router.get("/system/info", summary="Build and architecture metadata")
def system_info(db: Session = Depends(get_db)) -> dict:
    capability = detect_spatial_capability(db)
    ml = ml_registry.status()
    return {
        "name": "FloodSafe",
        "subtitle": "Urban Disaster Intelligence & Hydrological Command System",
        "version": settings.app_version,
        "environment": settings.environment,
        "prediction_engine": "explainable-weighted-v1",
        "simulation_engine": "scenario-hydrology-v1",
        "ml_status": (
            f"Trained artifact available ({ml.get('selected_model')}); provenance "
            f"{(ml.get('dataset') or {}).get('provenance')}. Metrics are not an operational validation."
            if ml.get("available")
            else "No trained artifact loaded. The weighted baseline is active; the training pipeline is included."
        ),
        "geospatial_storage": (
            f"Storage mode: {capability.storage_mode}. {capability.reason}"
        ),
        "coordinate_system": "EPSG:4326",
        "implemented": [
            "JWT authentication with role-based write protection",
            "Refresh-token rotation with reuse detection and login lockout",
            "Station, reading, zone, shelter, unit, route, incident and advisory APIs",
            "Explainable weighted flood-risk scoring",
            "Optional Scikit-learn classifier with an honest model card and evaluation",
            "Conceptual surge scenario simulator with stored runs",
            "Citizen reporting with verification workflow",
            "Dashboard aggregation and combined GIS feature collection",
            "Spatial zone filtering with PostGIS or GeoJSON fallback",
            "Open-Meteo, NASA POWER, NASA GIBS and USGS keyless provider adapters",
            "Authenticated IoT ingestion with idempotent receipts",
            "Sandboxed email/SMS notification workflow with delivery audit and retries",
        ],
        "simulated": [
            "All telemetry, rainfall, zones, shelters, units, routes and advisories in seed data",
            "Risk scores and simulation timelines",
            "Notification recipients used by the demo",
            "The bundled ML dataset, which is generated locally",
        ],
        "not_configured": [
            "Digital Elevation Model import",
            "Municipal urban GIS layers",
            "Labelled historical flood-event dataset",
            "Live SMS gateway credentials",
            "PostGIS on this local PostgreSQL instance (package unavailable)",
        ],
        "limitations": [
            "No hydrodynamic or calibrated hydrological model",
            "No operational CAP/Common Alerting Protocol distribution",
            "No validation of the ML classifier against observed flood outcomes",
            "In-process rate limiting is not distributed across replicas",
        ],
        "disclaimer": DISCLAIMER,
        "postgis": capability.storage_mode == "postgis",
        "spatial_storage_mode": capability.storage_mode,
    }
