from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.constants import DISCLAIMER
from app.core.dependencies import require_roles
from app.database.session import check_database, get_db
from app.models import User
from app.services.map_service import postgis_available

router = APIRouter(tags=["System"])


@router.get("/health", summary="Service and database health")
def health(db: Session = Depends(get_db)) -> dict:
    database_ok = check_database()
    backend = db.get_bind().dialect.name
    return {
        "status": "ok" if database_ok else "degraded",
        "app": settings.app_name,
        "version": settings.app_version,
        "environment": settings.environment,
        "database": "connected" if database_ok else "unavailable",
        "database_backend": backend,
        "postgis": postgis_available(db),
        "disclaimer": DISCLAIMER,
        "timestamp": __import__("datetime").datetime.now(__import__("datetime").timezone.utc),
    }


@router.get("/system/info", summary="Build and architecture metadata")
def system_info(db: Session = Depends(get_db)) -> dict:
    return {
        "name": "FloodSafe",
        "subtitle": "Urban Disaster Intelligence & Hydrological Command System",
        "version": settings.app_version,
        "environment": settings.environment,
        "prediction_engine": "explainable-weighted-v1",
        "simulation_engine": "scenario-hydrology-v1",
        "ml_status": "Training pipeline available; no trained production model is claimed.",
        "geospatial_storage": (
            "GeoJSON stored in PostgreSQL; PostGIS-ready migration included. "
            f"PostGIS extension installed: {postgis_available(db)}."
        ),
        "implemented": [
            "JWT authentication with role-based write protection",
            "Station, reading, zone, shelter, unit, route, incident and advisory APIs",
            "Explainable weighted flood-risk scoring",
            "Conceptual surge scenario simulator with stored runs",
            "Citizen reporting with verification workflow",
            "Dashboard aggregation and combined GIS feature collection",
        ],
        "simulated": [
            "All telemetry, rainfall, zones, shelters, units, routes and advisories in seed data",
            "Risk scores and simulation timelines",
            "Data-source adapters other than the simulated generator",
        ],
        "future_scope": [
            "Live weather and satellite rainfall integration",
            "Calibrated hydrological/hydraulic modelling",
            "PostGIS extension installation and spatial SQL indexing",
            "Trained and evaluated ML model on a labelled regional dataset",
            "Operational CAP alert distribution (SMS/email/cell broadcast)",
        ],
        "disclaimer": DISCLAIMER,
        "postgis": postgis_available(db),
    }
