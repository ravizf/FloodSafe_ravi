from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.database.session import get_db
from app.services.geo import (
    SRID,
    detect_spatial_capability,
    nearest_features,
    nearby_reports,
    query_zones,
    validate_geometry,
    zone_coverage,
    zone_intersections,
)
from app.services.map_service import layer_counts, map_feature_collection

router = APIRouter(prefix="/map", tags=["Tactical GIS"])


@router.get("/geojson", summary="Combined GIS feature collection")
def geojson(db: Session = Depends(get_db)) -> dict:
    data = map_feature_collection(db)
    capability = detect_spatial_capability(db)
    data["metadata"] = {
        "coordinate_system": f"EPSG:{SRID}",
        "data_provenance": "SIMULATED DEMONSTRATION DATA",
        "postgis": capability.storage_mode == "postgis",
        "spatial_storage_mode": capability.storage_mode,
        "spatial_detail": capability.reason,
        "geometry_columns": list(capability.geometry_columns),
        "gist_indexes": list(capability.gist_indexes),
        "note": "Demo coordinates for a demonstration basin around Nagpur. Not surveyed or operational.",
    }
    return data


@router.get("/layers", summary="Layer counts and availability")
def layers(db: Session = Depends(get_db)) -> dict:
    counts = layer_counts(db)
    return {
        "counts": counts,
        "provenance": "SIMULATED",
        "coordinate_system": f"EPSG:{SRID}",
    }


@router.get("/spatial/capabilities", summary="PostGIS capability and spatial storage mode")
def spatial_capabilities(db: Session = Depends(get_db)) -> dict:
    capability = detect_spatial_capability(db)
    return {
        "capability": capability.to_dict(),
        "postgis_required": settings.postgis_required,
        "endpoints": [
            "/api/map/spatial/zones",
            "/api/map/spatial/nearest",
            "/api/map/spatial/zones/{zone_id}/features",
            "/api/map/spatial/nearby-reports",
            "/api/map/spatial/coverage",
        ],
        "note": (
            "Native geometry columns and GiST indexes are used when available. Otherwise the "
            "same predicates run over stored GeoJSON, and the response says so."
        ),
    }


def _parse_bbox(value: str | None) -> tuple[float, float, float, float] | None:
    if not value:
        return None
    parts = [part.strip() for part in value.split(",")]
    if len(parts) != 4:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="bbox must be minLon,minLat,maxLon,maxLat",
        )
    try:
        min_lon, min_lat, max_lon, max_lat = (float(part) for part in parts)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="bbox values must be numeric",
        ) from exc
    if not (-180 <= min_lon < max_lon <= 180 and -90 <= min_lat < max_lat <= 90):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="bbox is out of range or min values exceed max values",
        )
    return min_lon, min_lat, max_lon, max_lat


@router.get("/spatial/zones", summary="Spatial zone filter using PostGIS or GeoJSON fallback")
def spatial_zones(
    bbox: str | None = Query(default=None, description="minLon,minLat,maxLon,maxLat"),
    lat: float | None = Query(default=None, ge=-90, le=90),
    lon: float | None = Query(default=None, ge=-180, le=180),
    radius_km: float | None = Query(default=None, gt=0, le=1000),
    risk_level: str | None = Query(default=None, pattern="^(LOW|MODERATE|HIGH|CRITICAL)$"),
    limit: int = Query(default=50, ge=1, le=500),
    db: Session = Depends(get_db),
) -> dict:
    if (lat is None) != (lon is None):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Provide both lat and lon, or neither",
        )
    effective_radius = radius_km
    if effective_radius is None and lat is not None:
        effective_radius = min(settings.spatial_default_radius_km, settings.spatial_max_radius_km)
    if effective_radius is not None and effective_radius > settings.spatial_max_radius_km:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"radius_km must not exceed {settings.spatial_max_radius_km}",
        )
    return query_zones(
        db,
        bbox=_parse_bbox(bbox),
        center=(lat, lon) if lat is not None and lon is not None else None,
        radius_km=effective_radius,
        risk_level=risk_level,
        limit=limit,
    )


@router.get("/spatial/nearest", summary="Nearest zones, stations and shelters to a point")
def spatial_nearest(
    lat: float = Query(ge=-90, le=90),
    lon: float = Query(ge=-180, le=180),
    limit: int = Query(default=10, ge=1, le=100),
    layers: str = Query(default="flood_zones,monitoring_stations,shelters"),
    db: Session = Depends(get_db),
) -> dict:
    allowed = {"flood_zones", "monitoring_stations", "shelters"}
    requested = tuple(part.strip() for part in layers.split(",") if part.strip())
    invalid = [layer for layer in requested if layer not in allowed]
    if invalid or not requested:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"layers must be a comma-separated subset of {', '.join(sorted(allowed))}",
        )
    return nearest_features(db, lat, lon, limit=limit, layers=requested)


@router.get(
    "/spatial/zones/{zone_id}/features",
    summary="Stations and shelters intersecting a flood zone",
)
def spatial_zone_features(zone_id: int, db: Session = Depends(get_db)) -> dict:
    result = zone_intersections(db, zone_id)
    if result is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Flood zone not found"
        )
    return result


@router.get("/spatial/nearby-reports", summary="Citizen reports within a radius")
def spatial_nearby_reports(
    lat: float = Query(ge=-90, le=90),
    lon: float = Query(ge=-180, le=180),
    radius_km: float = Query(default=5.0, gt=0, le=250),
    limit: int = Query(default=25, ge=1, le=200),
    db: Session = Depends(get_db),
) -> dict:
    return nearby_reports(db, lat, lon, radius_km=radius_km, limit=limit)


@router.get("/spatial/coverage", summary="Per-zone station, shelter and report coverage")
def spatial_coverage(db: Session = Depends(get_db)) -> dict:
    return zone_coverage(db)


@router.post("/spatial/validate-geometry", summary="Validate a GeoJSON geometry (EPSG:4326)")
def validate_geojson(payload: dict) -> dict:
    geometry = payload.get("geometry", payload)
    valid, message = validate_geometry(geometry)
    capability_note = (
        "Accepted geometries use EPSG:4326 longitude/latitude ordering. "
        "This endpoint validates structure and coordinate ranges, not topology."
    )
    return {"valid": valid, "message": message, "note": capability_note}
