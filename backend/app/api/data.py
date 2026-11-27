from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.dependencies import require_roles
from app.database.session import get_db
from app.models import User
from app.services.data_sources import data_stats, fetch_source, list_sources, source_health
from app.services.providers import (
    ProviderUnavailable,
    fetch_nasa_power,
    fetch_open_meteo,
    fetch_satellite_imagery_metadata,
    fetch_usgs_gauge,
    provider_catalog,
)

router = APIRouter(tags=["Data Management"])


@router.get("/data-sources", summary="List modular data-source adapters")
def sources() -> dict:
    items = list_sources()
    return {
        "items": items,
        "note": (
            "Simulated telemetry, Open-Meteo weather, NASA POWER precipitation, NASA GIBS "
            "imagery metadata and USGS gauge observations are implemented. DEM, urban GIS and "
            "historical labelled flood events remain explicit interface stubs."
        ),
        "configured_count": sum(1 for item in items if item["configured"]),
        "stub_count": sum(1 for item in items if not item["configured"]),
    }


@router.get("/data-sources/health", summary="Unified provider and sensor-freshness health")
def health(db: Session = Depends(get_db)) -> dict:
    return source_health(db)


@router.get("/live-providers", summary="Implemented keyless data providers")
def live_providers() -> dict:
    return {
        "items": provider_catalog(),
        "note": (
            "Keyless public providers. A provider is only 'live' after an actual successful "
            "request; configured metadata alone is not a live-data claim."
        ),
    }


@router.get("/live-providers/weather", summary="Fetch live Open-Meteo conditions")
def live_weather(
    latitude: float | None = Query(default=None, ge=-90, le=90),
    longitude: float | None = Query(default=None, ge=-180, le=180),
) -> dict:
    try:
        return fetch_open_meteo(latitude, longitude)
    except ProviderUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Open-Meteo is unavailable: {exc}",
        ) from exc


@router.get("/live-providers/rainfall", summary="Fetch NASA POWER reanalysis rainfall")
def live_rainfall(
    latitude: float | None = Query(default=None, ge=-90, le=90),
    longitude: float | None = Query(default=None, ge=-180, le=180),
    days: int = Query(default=7, ge=1, le=30),
) -> dict:
    try:
        return fetch_nasa_power(latitude, longitude, days=days)
    except ProviderUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"NASA POWER is unavailable: {exc}",
        ) from exc


@router.get("/live-providers/satellite", summary="Check NASA GIBS imagery metadata")
def live_satellite() -> dict:
    try:
        return fetch_satellite_imagery_metadata()
    except ProviderUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Satellite imagery metadata is unavailable: {exc}",
        ) from exc


@router.get("/live-providers/usgs/{site_id}", summary="Fetch a USGS gauge-height observation")
def live_usgs(site_id: str) -> dict:
    try:
        return fetch_usgs_gauge(site_id)
    except ProviderUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"USGS NWIS is unavailable: {exc}",
        ) from exc


@router.get("/data-management/stats", summary="Database row counts and provenance")
def stats(db: Session = Depends(get_db)) -> dict:
    data = data_stats(db)
    data["provenance_note"] = (
        "All demonstration telemetry is synthetic unless explicitly imported. Imported rows keep "
        "source=IMPORTED and a provider detail string."
    )
    return data


@router.post("/data-sources/{source_id}/sync", summary="Run a data-source adapter")
def sync_source(
    source_id: str,
    station_id: int | None = None,
    count: int = 1,
    latitude: float | None = None,
    longitude: float | None = None,
    days: int = 7,
    persist: bool = True,
    site_id: str = "",
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("ADMIN", "RESPONDER")),
) -> dict:
    try:
        result = fetch_source(
            source_id,
            db,
            station_id=station_id,
            count=count,
            latitude=latitude,
            longitude=longitude,
            days=days,
            persist=persist,
            site_id=site_id,
        )
    except KeyError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Data source not found") from exc
    if result.get("status") == "NOT CONFIGURED":
        raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail=result["note"])
    if result.get("status") == "DISABLED":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=result["note"])
    return result
