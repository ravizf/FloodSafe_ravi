"""Geospatial capabilities and portable geometry helpers.

The application stores zone polygons and route lines as GeoJSON documents so
that it works on any PostgreSQL installation. PostGIS is treated as an
*optional acceleration layer*: when the extension and geometry columns exist,
spatial predicates and GiST indexes are used; otherwise the same predicates are
evaluated in Python over the stored GeoJSON.

Everything here is EPSG:4326 (WGS 84 longitude/latitude). Distances are
spherical approximations in kilometres, not projected engineering distances.

Honesty note
------------
A server without PostGIS is reported as ``geojson-fallback``. The API must
never claim that native spatial indexing is active when it is not.
"""

from __future__ import annotations

import math
import time
from dataclasses import asdict, dataclass
from typing import Any, Iterable

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models import CitizenReport, FloodZone, MonitoringStation, Shelter

SRID = 4326
EARTH_RADIUS_KM = 6371.0088

_CAPABILITY_CACHE: dict[str, tuple[float, "SpatialCapability"]] = {}
_CAPABILITY_TTL_SECONDS = 30.0


# --------------------------------------------------------------------------- #
# Geometry helpers (GeoJSON uses [longitude, latitude])
# --------------------------------------------------------------------------- #
def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return round(2 * EARTH_RADIUS_KM * math.asin(math.sqrt(min(1.0, a))), 3)


def _iter_coordinates(geometry: Any) -> Iterable[tuple[float, float]]:
    """Yield ``(lon, lat)`` pairs from any GeoJSON geometry."""
    if not isinstance(geometry, dict):
        return
    kind = geometry.get("type")
    coordinates = geometry.get("coordinates")
    if kind == "GeometryCollection":
        for child in geometry.get("geometries") or []:
            yield from _iter_coordinates(child)
        return
    if coordinates is None:
        return
    stack = [coordinates]
    while stack:
        current = stack.pop()
        if not isinstance(current, (list, tuple)) or not current:
            continue
        if len(current) >= 2 and all(isinstance(value, (int, float)) for value in current[:2]):
            yield float(current[0]), float(current[1])
        else:
            stack.extend(current)


def geometry_bbox(geometry: Any) -> tuple[float, float, float, float] | None:
    points = list(_iter_coordinates(geometry))
    if not points:
        return None
    lons = [point[0] for point in points]
    lats = [point[1] for point in points]
    return min(lons), min(lats), max(lons), max(lats)


def bbox_intersects(
    left: tuple[float, float, float, float], right: tuple[float, float, float, float]
) -> bool:
    """Return True when two ``(min_lon, min_lat, max_lon, max_lat)`` boxes overlap."""
    return not (
        left[2] < right[0] or left[0] > right[2] or left[3] < right[1] or left[1] > right[3]
    )


def _point_in_ring(lon: float, lat: float, ring: list) -> bool:
    inside = False
    if len(ring) < 3:
        return False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = float(ring[i][0]), float(ring[i][1])
        xj, yj = float(ring[j][0]), float(ring[j][1])
        intersects = ((yi > lat) != (yj > lat)) and (
            lon < (xj - xi) * (lat - yi) / ((yj - yi) or 1e-12) + xi
        )
        if intersects:
            inside = not inside
        j = i
    return inside


def point_in_geometry(lon: float, lat: float, geometry: Any) -> bool:
    """Point-in-polygon test supporting Polygon and MultiPolygon."""
    if not isinstance(geometry, dict):
        return False
    kind = geometry.get("type")
    coordinates = geometry.get("coordinates") or []
    if kind == "Polygon":
        if not coordinates:
            return False
        if _point_in_ring(lon, lat, coordinates[0]):
            return not any(_point_in_ring(lon, lat, hole) for hole in coordinates[1:])
        return False
    if kind == "MultiPolygon":
        return any(
            point_in_geometry(lon, lat, {"type": "Polygon", "coordinates": polygon})
            for polygon in coordinates
        )
    return False


def geometry_centroid(geometry: Any) -> tuple[float, float] | None:
    points = list(_iter_coordinates(geometry))
    if not points:
        return None
    return (
        round(sum(point[0] for point in points) / len(points), 6),
        round(sum(point[1] for point in points) / len(points), 6),
    )


def distance_to_geometry_km(lon: float, lat: float, geometry: Any) -> float | None:
    """Distance to the nearest vertex. A demonstration proximity estimate."""
    points = list(_iter_coordinates(geometry))
    if not points:
        return None
    return min(haversine_km(lat, lon, point[1], point[0]) for point in points)


def validate_geometry(geometry: Any) -> tuple[bool, str]:
    """Validate the subset of GeoJSON geometry the platform accepts."""
    if not isinstance(geometry, dict):
        return False, "geometry must be an object"
    kind = geometry.get("type")
    allowed = {"Point", "LineString", "Polygon", "MultiPolygon", "MultiLineString"}
    if kind not in allowed:
        return False, f"geometry type must be one of {', '.join(sorted(allowed))}"
    points = list(_iter_coordinates(geometry))
    if not points:
        return False, "geometry has no coordinates"
    for lon, lat in points:
        if not (-180 <= lon <= 180 and -90 <= lat <= 90):
            return False, "coordinates must be valid longitude/latitude in EPSG:4326"
    if kind in {"Polygon", "MultiPolygon"} and len(points) < 3:
        return False, "polygon geometry needs at least three coordinates"
    return True, "ok"


# --------------------------------------------------------------------------- #
# Capability detection
# --------------------------------------------------------------------------- #
@dataclass(frozen=True)
class SpatialCapability:
    dialect: str
    postgis_installed: bool
    postgis_version: str | None
    geometry_columns: tuple[str, ...]
    gist_indexes: tuple[str, ...]
    srid: int
    storage_mode: str
    reason: str

    def to_dict(self) -> dict:
        data = asdict(self)
        data["geometry_columns"] = list(self.geometry_columns)
        data["gist_indexes"] = list(self.gist_indexes)
        return data


def _cache_key(db: Session) -> str:
    bind = db.get_bind()
    return bind.url.render_as_string(hide_password=True)


def invalidate_capability_cache() -> None:
    _CAPABILITY_CACHE.clear()


def detect_spatial_capability(db: Session, use_cache: bool = True) -> SpatialCapability:
    """Inspect the live database for PostGIS and populated geometry columns."""
    key = _cache_key(db)
    now = time.monotonic()
    if use_cache:
        cached = _CAPABILITY_CACHE.get(key)
        if cached and now - cached[0] < _CAPABILITY_TTL_SECONDS:
            return cached[1]

    dialect = db.get_bind().dialect.name
    capability = SpatialCapability(
        dialect=dialect,
        postgis_installed=False,
        postgis_version=None,
        geometry_columns=(),
        gist_indexes=(),
        srid=SRID,
        storage_mode="geojson-fallback",
        reason="SQLite or non-PostgreSQL backend uses the portable GeoJSON fallback.",
    )

    if dialect == "postgresql":
        try:
            installed = bool(
                db.execute(
                    text("SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'postgis')")
                ).scalar()
            )
        except Exception:
            installed = False

        if not installed:
            capability = SpatialCapability(
                dialect=dialect,
                postgis_installed=False,
                postgis_version=None,
                geometry_columns=(),
                gist_indexes=(),
                srid=SRID,
                storage_mode="geojson-fallback",
                reason=(
                    "PostGIS extension is not installed on this PostgreSQL server. "
                    "GeoJSON documents are queried in Python; no spatial index is claimed."
                ),
            )
        else:
            try:
                version = db.execute(text("SELECT PostGIS_Version()")).scalar()
                columns = tuple(
                    row[0]
                    for row in db.execute(
                        text(
                            "SELECT f_table_name || '.' || f_geometry_column "
                            "FROM geometry_columns "
                            "WHERE f_table_name IN ('flood_zones','evacuation_routes',"
                            "'monitoring_stations','shelters','citizen_reports') "
                            "ORDER BY f_table_name"
                        )
                    ).fetchall()
                )
                indexes = tuple(
                    row[0]
                    for row in db.execute(
                        text(
                            "SELECT indexname FROM pg_indexes "
                            "WHERE tablename IN ('flood_zones','evacuation_routes',"
                            "'monitoring_stations','shelters','citizen_reports') "
                            "AND indexdef ILIKE '%gist%' ORDER BY indexname"
                        )
                    ).fetchall()
                )
            except Exception as exc:
                # The extension can be registered while its shared library is
                # unavailable (for example an OS code-integrity policy blocking
                # an unsigned PostGIS DLL). Never turn that into a 503: report
                # the portable fallback and keep the spatial endpoints usable.
                try:
                    db.rollback()
                except Exception:
                    pass
                capability = SpatialCapability(
                    dialect=dialect,
                    postgis_installed=True,
                    postgis_version=None,
                    geometry_columns=(),
                    gist_indexes=(),
                    srid=SRID,
                    storage_mode="geojson-fallback",
                    reason=(
                        "The PostGIS extension is registered but its library could not be "
                        f"loaded ({type(exc).__name__}). GeoJSON documents are queried in "
                        "Python; no spatial index is claimed."
                    ),
                )
            else:
                if columns:
                    capability = SpatialCapability(
                        dialect=dialect,
                        postgis_installed=True,
                        postgis_version=str(version),
                        geometry_columns=columns,
                        gist_indexes=indexes,
                        srid=SRID,
                        storage_mode="postgis",
                        reason="PostGIS is installed and native geometry columns are available.",
                    )
                else:
                    capability = SpatialCapability(
                        dialect=dialect,
                        postgis_installed=True,
                        postgis_version=str(version),
                        geometry_columns=(),
                        gist_indexes=indexes,
                        srid=SRID,
                        storage_mode="geojson-fallback",
                        reason=(
                            "PostGIS is installed but native geometry columns are missing. "
                            "Run `python -m app.database.geo_setup` to enable spatial indexing."
                        ),
                    )

    if use_cache:
        _CAPABILITY_CACHE[key] = (now, capability)
    return capability


def postgis_available(db: Session) -> bool:
    return detect_spatial_capability(db).storage_mode == "postgis"


# --------------------------------------------------------------------------- #
# Portable spatial queries
# --------------------------------------------------------------------------- #
def query_zones(
    db: Session,
    *,
    bbox: tuple[float, float, float, float] | None = None,
    center: tuple[float, float] | None = None,
    radius_km: float | None = None,
    risk_level: str | None = None,
    limit: int | None = None,
) -> dict:
    """Filter zones by bounding box and/or radius around a point.

    Uses PostGIS when available, otherwise evaluates the identical predicates
    over stored GeoJSON. The response always states which path was used.
    """
    capability = detect_spatial_capability(db)
    params: dict[str, Any] = {}
    clauses: list[str] = []

    if capability.storage_mode == "postgis":
        sql = (
            "SELECT z.id, z.code, z.name, z.risk_level, z.risk_score, z.population, "
            "ST_AsGeoJSON(z.geom) AS geometry"
            + (
                ", ST_Distance(z.geom::geography, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography) / 1000.0 AS distance_km"
                if center
                else ""
            )
            + " FROM flood_zones z WHERE z.geom IS NOT NULL"
        )
        if bbox:
            sql += " AND ST_Intersects(z.geom, ST_MakeEnvelope(:min_lon, :min_lat, :max_lon, :max_lat, 4326))"
            params.update(
                min_lon=bbox[0], min_lat=bbox[1], max_lon=bbox[2], max_lat=bbox[3]
            )
        if center:
            lat, lon = center
            params.update(lat=lat, lon=lon)
            if radius_km is not None:
                sql += (
                    " AND ST_DWithin(z.geom::geography, "
                    "ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography, :radius_m)"
                )
                params["radius_m"] = radius_km * 1000.0
        if risk_level:
            sql += " AND z.risk_level = :risk_level"
            params["risk_level"] = risk_level
        sql += " ORDER BY z.risk_score DESC"
        if limit:
            sql += " LIMIT :limit"
            params["limit"] = int(limit)
        try:
            rows = db.execute(text(sql), params).mappings().all()
            items = []
            for row in rows:
                item = dict(row)
                geometry = item.pop("geometry", None)
                item["distance_km"] = (
                    round(float(item["distance_km"]), 3)
                    if item.get("distance_km") is not None
                    else None
                )
                item["geometry"] = _loads_geometry(geometry)
                items.append(item)
            return {
                "items": items,
                "count": len(items),
                "engine": "postgis",
                "storage_mode": capability.storage_mode,
                "filters": _filters(bbox, center, radius_km, risk_level),
            }
        except Exception:
            # A stale geometry column or permission problem must degrade, not fail.
            capability = SpatialCapability(
                **{**capability.to_dict(),
                   "storage_mode": "geojson-fallback",
                   "reason": "PostGIS query failed; used the GeoJSON fallback."}
            )

    query = db.query(FloodZone)
    if risk_level:
        query = query.filter(FloodZone.risk_level == risk_level)
    zones = query.order_by(FloodZone.risk_score.desc()).all()

    items: list[dict] = []
    for zone in zones:
        zone_bbox = geometry_bbox(zone.geometry_geojson)
        if bbox and (zone_bbox is None or not bbox_intersects(zone_bbox, bbox)):
            continue
        distance = None
        if center:
            lat, lon = center
            inside = point_in_geometry(lon, lat, zone.geometry_geojson)
            distance = distance_to_geometry_km(lon, lat, zone.geometry_geojson)
            if distance is None:
                distance = haversine_km(lat, lon, zone.centroid_lat, zone.centroid_lon)
            if radius_km is not None and not inside and distance > radius_km:
                continue
        items.append(
            {
                "id": zone.id,
                "code": zone.code,
                "name": zone.name,
                "risk_level": zone.risk_level,
                "risk_score": zone.risk_score,
                "population": zone.population,
                "geometry": zone.geometry_geojson,
                "distance_km": distance,
            }
        )

    if limit:
        items = items[: int(limit)]
    return {
        "items": items,
        "count": len(items),
        "engine": "geojson-fallback",
        "storage_mode": "geojson-fallback",
        "filters": _filters(bbox, center, radius_km, risk_level),
    }


def nearest_features(
    db: Session,
    latitude: float,
    longitude: float,
    *,
    limit: int = 10,
    layers: tuple[str, ...] = ("flood_zones", "monitoring_stations", "shelters"),
) -> dict:
    """Nearest features across the point layers.

    With PostGIS this is a single ``ST_Distance`` (geography) query over GiST
    indexed geometry. Without it the identical ranking is computed in Python
    with the haversine formula, and the response states which path ran.
    """
    capability = detect_spatial_capability(db)
    if capability.storage_mode == "postgis":
        native = _postgis_nearest(db, latitude, longitude, limit=limit, layers=layers)
        if native is not None:
            return native

    results: list[dict] = []

    if "flood_zones" in layers:
        for zone in db.query(FloodZone).all():
            distance = distance_to_geometry_km(longitude, latitude, zone.geometry_geojson)
            results.append(
                {
                    "layer": "flood_zones",
                    "id": zone.id,
                    "name": zone.name,
                    "code": zone.code,
                    "risk_level": zone.risk_level,
                    "latitude": zone.centroid_lat,
                    "longitude": zone.centroid_lon,
                    "distance_km": distance,
                }
            )
    if "monitoring_stations" in layers:
        for station in db.query(MonitoringStation).all():
            results.append(
                {
                    "layer": "monitoring_stations",
                    "id": station.id,
                    "name": station.name,
                    "code": station.code,
                    "status": station.status,
                    "latitude": station.latitude,
                    "longitude": station.longitude,
                    "distance_km": haversine_km(latitude, longitude, station.latitude, station.longitude),
                }
            )
    if "shelters" in layers:
        for shelter in db.query(Shelter).all():
            results.append(
                {
                    "layer": "shelters",
                    "id": shelter.id,
                    "name": shelter.name,
                    "status": shelter.status,
                    "latitude": shelter.latitude,
                    "longitude": shelter.longitude,
                    "distance_km": haversine_km(latitude, longitude, shelter.latitude, shelter.longitude),
                }
            )

    results.sort(key=lambda item: item["distance_km"] if item["distance_km"] is not None else 1e9)
    closest = results[: max(1, min(limit, 100))]
    return {
        "origin": {"latitude": latitude, "longitude": longitude, "srid": SRID},
        "items": closest,
        "count": len(closest),
        "engine": "haversine-fallback",
        "storage_mode": capability.storage_mode,
        "note": (
            "Spherical distance to feature vertices or centroids. This is a prioritisation aid, "
            "not a road-network or hydrological travel distance."
        ),
    }


def _postgis_nearest(
    db: Session,
    latitude: float,
    longitude: float,
    *,
    limit: int,
    layers: tuple[str, ...],
) -> dict | None:
    point = "ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography"
    parts: list[str] = []
    if "flood_zones" in layers:
        parts.append(
            "SELECT 'flood_zones' AS layer, z.id, z.name, z.code, z.risk_level, "
            "NULL::text AS status, z.centroid_lat AS latitude, z.centroid_lon AS longitude, "
            f"ST_Distance(z.geom::geography, {point}) / 1000.0 AS distance_km "
            "FROM flood_zones z WHERE z.geom IS NOT NULL"
        )
    if "monitoring_stations" in layers:
        parts.append(
            "SELECT 'monitoring_stations' AS layer, s.id, s.name, s.code, NULL::text AS risk_level, "
            f"s.status, s.latitude, s.longitude, ST_Distance(s.geom::geography, {point}) / 1000.0 "
            "AS distance_km FROM monitoring_stations s WHERE s.geom IS NOT NULL"
        )
    if "shelters" in layers:
        parts.append(
            "SELECT 'shelters' AS layer, sh.id, sh.name, NULL::text AS code, NULL::text AS risk_level, "
            f"sh.status, sh.latitude, sh.longitude, ST_Distance(sh.geom::geography, {point}) / 1000.0 "
            "AS distance_km FROM shelters sh WHERE sh.geom IS NOT NULL"
        )
    if not parts:
        return None
    sql = (
        " UNION ALL ".join(parts)
        + " ORDER BY distance_km ASC LIMIT :limit"
    )
    try:
        rows = db.execute(
            text(sql), {"lat": latitude, "lon": longitude, "limit": int(limit)}
        ).mappings().all()
    except Exception:
        return None
    items = []
    for row in rows:
        item = dict(row)
        if item.get("distance_km") is not None:
            item["distance_km"] = round(float(item["distance_km"]), 3)
        items.append(item)
    return {
        "origin": {"latitude": latitude, "longitude": longitude, "srid": SRID},
        "items": items,
        "count": len(items),
        "engine": "postgis-st-distance",
        "storage_mode": "postgis",
        "note": (
            "ST_Distance on the geography type with GiST indexes. Distances are geodesic "
            "metres converted to kilometres; not a road-network travel distance."
        ),
    }


def nearby_reports(
    db: Session,
    latitude: float,
    longitude: float,
    *,
    radius_km: float = 5.0,
    limit: int = 25,
) -> dict:
    """Verified/any citizen reports within ``radius_km`` of a point."""
    capability = detect_spatial_capability(db)
    engine = "haversine-fallback"
    items: list[dict] = []
    if capability.storage_mode == "postgis":
        try:
            rows = db.execute(
                text(
                    "SELECT r.id, r.location_text, r.water_depth_cm, r.description, r.status, "
                    "r.latitude, r.longitude, "
                    "ST_Distance(r.geom::geography, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography)"
                    " / 1000.0 AS distance_km "
                    "FROM citizen_reports r WHERE r.geom IS NOT NULL "
                    "AND ST_DWithin(r.geom::geography, "
                    "ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography, :radius_m) "
                    "ORDER BY distance_km ASC LIMIT :limit"
                ),
                {
                    "lat": latitude,
                    "lon": longitude,
                    "radius_m": radius_km * 1000.0,
                    "limit": int(limit),
                },
            ).mappings().all()
            items = [
                {**dict(row), "distance_km": round(float(row["distance_km"]), 3)} for row in rows
            ]
            engine = "postgis-st-dwithin"
        except Exception:
            items = []

    if engine != "postgis-st-dwithin":
        for report in db.query(CitizenReport).all():
            distance = haversine_km(latitude, longitude, report.latitude, report.longitude)
            if distance <= radius_km:
                items.append(
                    {
                        "id": report.id,
                        "location_text": report.location_text,
                        "water_depth_cm": report.water_depth_cm,
                        "description": report.description,
                        "status": report.status,
                        "latitude": report.latitude,
                        "longitude": report.longitude,
                        "distance_km": distance,
                    }
                )
        items.sort(key=lambda item: item["distance_km"])
        items = items[: int(limit)]

    return {
        "origin": {"latitude": latitude, "longitude": longitude, "srid": SRID},
        "radius_km": radius_km,
        "items": items,
        "count": len(items),
        "engine": engine,
        "storage_mode": capability.storage_mode,
        "note": "Straight-line proximity to citizen reports; not a routing distance.",
    }


def zone_intersections(db: Session, zone_id: int) -> dict | None:
    """Stations and shelters whose geometry intersects a flood zone."""
    zone = db.get(FloodZone, zone_id)
    if zone is None:
        return None
    capability = detect_spatial_capability(db)
    engine = "geojson-fallback"
    stations: list[dict] = []
    shelters: list[dict] = []

    if capability.storage_mode == "postgis":
        try:
            station_rows = db.execute(
                text(
                    "SELECT s.id, s.code, s.name, s.status, s.latitude, s.longitude "
                    "FROM monitoring_stations s JOIN flood_zones z ON z.id = :zone_id "
                    "WHERE s.geom IS NOT NULL AND z.geom IS NOT NULL "
                    "AND ST_Intersects(s.geom, z.geom) ORDER BY s.code"
                ),
                {"zone_id": zone_id},
            ).mappings().all()
            shelter_rows = db.execute(
                text(
                    "SELECT sh.id, sh.name, sh.status, sh.capacity, sh.occupied, "
                    "sh.latitude, sh.longitude "
                    "FROM shelters sh JOIN flood_zones z ON z.id = :zone_id "
                    "WHERE sh.geom IS NOT NULL AND z.geom IS NOT NULL "
                    "AND ST_Intersects(sh.geom, z.geom) ORDER BY sh.name"
                ),
                {"zone_id": zone_id},
            ).mappings().all()
            stations = [dict(row) for row in station_rows]
            shelters = [dict(row) for row in shelter_rows]
            engine = "postgis-st-intersects"
        except Exception:
            stations, shelters = [], []

    if engine != "postgis-st-intersects":
        for station in db.query(MonitoringStation).all():
            if point_in_geometry(station.longitude, station.latitude, zone.geometry_geojson):
                stations.append(
                    {
                        "id": station.id,
                        "code": station.code,
                        "name": station.name,
                        "status": station.status,
                        "latitude": station.latitude,
                        "longitude": station.longitude,
                    }
                )
        for shelter in db.query(Shelter).all():
            if point_in_geometry(shelter.longitude, shelter.latitude, zone.geometry_geojson):
                shelters.append(
                    {
                        "id": shelter.id,
                        "name": shelter.name,
                        "status": shelter.status,
                        "capacity": shelter.capacity,
                        "occupied": shelter.occupied,
                        "latitude": shelter.latitude,
                        "longitude": shelter.longitude,
                    }
                )

    return {
        "zone": {
            "id": zone.id,
            "code": zone.code,
            "name": zone.name,
            "risk_level": zone.risk_level,
            "risk_score": zone.risk_score,
        },
        "stations": stations,
        "shelters": shelters,
        "station_count": len(stations),
        "shelter_count": len(shelters),
        "engine": engine,
        "storage_mode": capability.storage_mode,
    }


def zone_coverage(db: Session) -> dict:
    """Per-zone counts of stations, shelters and verified reports inside the polygon."""
    capability = detect_spatial_capability(db)
    items: list[dict] = []
    engine = "geojson-fallback"

    if capability.storage_mode == "postgis":
        try:
            rows = db.execute(
                text(
                    "SELECT z.id, z.code, z.name, z.risk_level, z.risk_score, z.population, "
                    "(SELECT COUNT(*) FROM monitoring_stations s "
                    " WHERE s.geom IS NOT NULL AND ST_Intersects(s.geom, z.geom)) AS station_count, "
                    "(SELECT COUNT(*) FROM shelters sh "
                    " WHERE sh.geom IS NOT NULL AND ST_Intersects(sh.geom, z.geom)) AS shelter_count, "
                    "(SELECT COUNT(*) FROM citizen_reports r "
                    " WHERE r.geom IS NOT NULL AND r.status = 'VERIFIED' "
                    " AND ST_Intersects(r.geom, z.geom)) AS verified_report_count "
                    "FROM flood_zones z WHERE z.geom IS NOT NULL "
                    "ORDER BY z.risk_score DESC"
                )
            ).mappings().all()
            items = [dict(row) for row in rows]
            engine = "postgis-st-intersects"
        except Exception:
            items = []

    if engine != "postgis-st-intersects":
        for zone in db.query(FloodZone).order_by(FloodZone.risk_score.desc()).all():
            station_count = sum(
                1
                for station in db.query(MonitoringStation).all()
                if point_in_geometry(station.longitude, station.latitude, zone.geometry_geojson)
            )
            shelter_count = sum(
                1
                for shelter in db.query(Shelter).all()
                if point_in_geometry(shelter.longitude, shelter.latitude, zone.geometry_geojson)
            )
            verified_count = sum(
                1
                for report in db.query(CitizenReport).filter(CitizenReport.status == "VERIFIED").all()
                if point_in_geometry(report.longitude, report.latitude, zone.geometry_geojson)
            )
            items.append(
                {
                    "id": zone.id,
                    "code": zone.code,
                    "name": zone.name,
                    "risk_level": zone.risk_level,
                    "risk_score": zone.risk_score,
                    "population": zone.population,
                    "station_count": station_count,
                    "shelter_count": shelter_count,
                    "verified_report_count": verified_count,
                }
            )

    return {
        "items": items,
        "count": len(items),
        "engine": engine,
        "storage_mode": capability.storage_mode,
        "note": (
            "Point-in-polygon coverage of the stored demonstration basin. Counts are "
            "inventory facts, not a measure of evacuation coverage."
        ),
    }


def _filters(
    bbox: tuple[float, float, float, float] | None,
    center: tuple[float, float] | None,
    radius_km: float | None,
    risk_level: str | None,
) -> dict:
    return {
        "bbox": list(bbox) if bbox else None,
        "center": {"latitude": center[0], "longitude": center[1]} if center else None,
        "radius_km": radius_km,
        "risk_level": risk_level,
    }


def _loads_geometry(value: Any) -> Any:
    if value is None:
        return None
    if isinstance(value, dict):
        return value
    import json

    try:
        return json.loads(value)
    except (TypeError, ValueError):
        return None


# --------------------------------------------------------------------------- #
# Optional PostGIS provisioning
# --------------------------------------------------------------------------- #
_SYNC_TRIGGERS = (
    (
        "flood_zones",
        "floodsafe_sync_flood_zone_geom",
        "geometry_geojson",
        "ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(NEW.geometry_geojson::text), 4326))",
    ),
    (
        "evacuation_routes",
        "floodsafe_sync_route_geom",
        "geometry_geojson",
        "ST_SetSRID(ST_GeomFromGeoJSON(NEW.geometry_geojson::text), 4326)",
    ),
    (
        "monitoring_stations",
        "floodsafe_sync_station_geom",
        "latitude, longitude",
        "ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326)",
    ),
    (
        "shelters",
        "floodsafe_sync_shelter_geom",
        "latitude, longitude",
        "ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326)",
    ),
    (
        "citizen_reports",
        "floodsafe_sync_report_geom",
        "latitude, longitude",
        "ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326)",
    ),
)


def _sync_trigger_statements() -> list[str]:
    """DDL that keeps ``geom`` derived from the canonical GeoJSON/lat-lon columns.

    Triggers make the native layer self-maintaining, so new zones, stations,
    shelters and citizen reports are spatially queryable without an extra
    application write path. A malformed geometry sets ``geom`` to NULL instead
    of rejecting the business row.
    """
    statements: list[str] = []
    for table, function, source, expression in _SYNC_TRIGGERS:
        statements.extend(
            [
                f"""
                CREATE OR REPLACE FUNCTION {function}() RETURNS trigger
                LANGUAGE plpgsql AS $$
                BEGIN
                    BEGIN
                        NEW.geom := {expression};
                    EXCEPTION WHEN OTHERS THEN
                        NEW.geom := NULL;
                    END;
                    RETURN NEW;
                END;
                $$;
                """,
                f"DROP TRIGGER IF EXISTS trg_{table}_geom ON {table}",
                f"""
                CREATE TRIGGER trg_{table}_geom
                BEFORE INSERT OR UPDATE OF {source} ON {table}
                FOR EACH ROW EXECUTE FUNCTION {function}()
                """,
            ]
        )
    return statements


def provision_postgis(connection) -> dict:
    """Idempotently create the extension, geometry columns, GiST indexes.

    Safe to run repeatedly. On a server without the PostGIS package this
    returns a ``skipped`` report instead of raising, so deployment automation
    can continue with the GeoJSON fallback.
    """
    dialect = connection.dialect.name
    report: dict[str, Any] = {
        "dialect": dialect,
        "postgis_installed": False,
        "extension_created": False,
        "columns": [],
        "indexes": [],
        "mode": "geojson-fallback",
    }
    if dialect != "postgresql":
        report["reason"] = "PostGIS provisioning only applies to PostgreSQL."
        return report

    try:
        available = bool(
            connection.execute(
                text("SELECT EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'postgis')")
            ).scalar()
        )
    except Exception as exc:  # pragma: no cover - connection-level failure
        report["reason"] = f"Could not inspect available extensions: {exc.__class__.__name__}"
        return report

    if not available:
        report["reason"] = (
            "The PostGIS package is not available on this PostgreSQL server. "
            "Install postgis for this database version or use the postgis/postgis image."
        )
        return report

    connection.execute(text("CREATE EXTENSION IF NOT EXISTS postgis"))
    report["extension_created"] = True

    statements = [
        "ALTER TABLE flood_zones ADD COLUMN IF NOT EXISTS geom geometry(MultiPolygon, 4326)",
        "ALTER TABLE evacuation_routes ADD COLUMN IF NOT EXISTS geom geometry(LineString, 4326)",
        "ALTER TABLE monitoring_stations ADD COLUMN IF NOT EXISTS geom geometry(Point, 4326)",
        "ALTER TABLE shelters ADD COLUMN IF NOT EXISTS geom geometry(Point, 4326)",
        "ALTER TABLE citizen_reports ADD COLUMN IF NOT EXISTS geom geometry(Point, 4326)",
        "CREATE INDEX IF NOT EXISTS ix_flood_zones_geom ON flood_zones USING GIST (geom)",
        "CREATE INDEX IF NOT EXISTS ix_evacuation_routes_geom ON evacuation_routes USING GIST (geom)",
        "CREATE INDEX IF NOT EXISTS ix_monitoring_stations_geom ON monitoring_stations USING GIST (geom)",
        "CREATE INDEX IF NOT EXISTS ix_shelters_geom ON shelters USING GIST (geom)",
        "CREATE INDEX IF NOT EXISTS ix_citizen_reports_geom ON citizen_reports USING GIST (geom)",
        "UPDATE flood_zones SET geom = ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(geometry_geojson::text), 4326)) "
        "WHERE geom IS NULL AND geometry_geojson IS NOT NULL",
        "UPDATE evacuation_routes SET geom = ST_SetSRID(ST_GeomFromGeoJSON(geometry_geojson::text), 4326) "
        "WHERE geom IS NULL AND geometry_geojson IS NOT NULL",
        "UPDATE monitoring_stations SET geom = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326) "
        "WHERE geom IS NULL",
        "UPDATE shelters SET geom = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326) WHERE geom IS NULL",
        "UPDATE citizen_reports SET geom = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326) "
        "WHERE geom IS NULL",
    ]
    statements.extend(_sync_trigger_statements())
    errors: list[str] = []
    for statement in statements:
        try:
            connection.execute(text(statement))
        except Exception as exc:  # pragma: no cover - depends on server state
            errors.append(f"{statement.split('(')[0].strip()}: {exc.__class__.__name__}")

    report["postgis_installed"] = True
    report["mode"] = "postgis" if not errors else "partial"
    report["columns"] = [
        "flood_zones.geom",
        "evacuation_routes.geom",
        "monitoring_stations.geom",
        "shelters.geom",
        "citizen_reports.geom",
    ]
    report["indexes"] = [
        "ix_flood_zones_geom",
        "ix_evacuation_routes_geom",
        "ix_monitoring_stations_geom",
        "ix_shelters_geom",
        "ix_citizen_reports_geom",
    ]
    if errors:
        report["errors"] = errors
    return report
