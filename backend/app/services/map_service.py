from sqlalchemy.orm import Session

from app.models import (
    CitizenReport,
    EvacuationRoute,
    FloodZone,
    Incident,
    MonitoringStation,
    ResponseUnit,
    SensorReading,
    Shelter,
)
from app.services.geo import detect_spatial_capability
from app.services.serializers import zone_feature


def postgis_available(db: Session | None = None) -> bool:
    if db is None:
        return False
    return detect_spatial_capability(db).storage_mode == "postgis"


def map_feature_collection(db: Session) -> dict:
    features: list[dict] = []
    zones = db.query(FloodZone).all()
    features.extend(zone_feature(zone) for zone in zones)

    latest: dict[int, SensorReading] = {}
    for reading in db.query(SensorReading).order_by(SensorReading.recorded_at.desc()).limit(4000).all():
        latest.setdefault(reading.station_id, reading)

    for station in db.query(MonitoringStation).all():
        reading = latest.get(station.id)
        stage_status = "NORMAL"
        if reading:
            if reading.water_level_m >= station.major_flood_stage_m:
                stage_status = "MAJOR_FLOOD"
            elif reading.water_level_m >= station.flood_stage_m:
                stage_status = "FLOOD"
            elif reading.water_level_m >= station.alert_stage_m:
                stage_status = "ALERT"
        features.append(
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [station.longitude, station.latitude]},
                "properties": {
                    "feature_type": "monitoring_station",
                    "id": station.id,
                    "code": station.code,
                    "name": station.name,
                    "status": station.status,
                    "river_name": station.river_name,
                    "district": station.district,
                    "water_level_m": reading.water_level_m if reading else None,
                    "rainfall_mm": reading.rainfall_mm if reading else None,
                    "rate_of_rise_m_hr": reading.rate_of_rise_m_hr if reading else None,
                    "stage_status": stage_status,
                    "alert_stage_m": station.alert_stage_m,
                    "flood_stage_m": station.flood_stage_m,
                    "major_flood_stage_m": station.major_flood_stage_m,
                    "last_updated": (reading.recorded_at.isoformat() if reading else station.last_updated.isoformat()),
                    "data_source": reading.source if reading else "SIMULATED",
                },
            }
        )

    for shelter in db.query(Shelter).all():
        features.append(
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [shelter.longitude, shelter.latitude]},
                "properties": {
                    "feature_type": "shelter",
                    "id": shelter.id,
                    "name": shelter.name,
                    "address": shelter.address,
                    "capacity": shelter.capacity,
                    "occupied": shelter.occupied,
                    "available_capacity": shelter.available_capacity,
                    "has_medical": shelter.has_medical,
                    "has_generator": shelter.has_generator,
                    "is_accessible": shelter.is_accessible,
                    "status": shelter.status,
                    "safe_zone": shelter.status == "OPEN",
                },
            }
        )

    for unit in db.query(ResponseUnit).all():
        features.append(
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [unit.longitude, unit.latitude]},
                "properties": {
                    "feature_type": "response_unit",
                    "id": unit.id,
                    "unit_code": unit.unit_code,
                    "unit_type": unit.unit_type,
                    "status": unit.status,
                    "assigned_zone": unit.assigned_zone.name if unit.assigned_zone else None,
                    "personnel_count": unit.personnel_count,
                },
            }
        )

    for route in db.query(EvacuationRoute).all():
        features.append(
            {
                "type": "Feature",
                "geometry": route.geometry_geojson,
                "properties": {
                    "feature_type": "evacuation_route",
                    "id": route.id,
                    "route_name": route.route_name,
                    "start_point": route.start_point,
                    "end_point": route.end_point,
                    "status": route.status,
                    "risk_level": route.risk_level,
                    "distance_km": route.distance_km,
                    "blocked_road": route.status == "BLOCKED",
                },
            }
        )

    for report in db.query(CitizenReport).filter(CitizenReport.status == "VERIFIED").all():
        features.append(
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [report.longitude, report.latitude]},
                "properties": {
                    "feature_type": "verified_citizen_report",
                    "id": report.id,
                    "location_text": report.location_text,
                    "water_depth_cm": report.water_depth_cm,
                    "description": report.description,
                    "reported_at": report.created_at.isoformat(),
                },
            }
        )

    for incident in db.query(Incident).all():
        if incident.zone:
            features.append(
                {
                    "type": "Feature",
                    "geometry": {
                        "type": "Point",
                        "coordinates": [incident.zone.centroid_lon, incident.zone.centroid_lat],
                    },
                    "properties": {
                        "feature_type": "incident",
                        "id": incident.id,
                        "title": incident.title,
                        "severity": incident.severity,
                        "status": incident.status,
                    },
                }
            )

    return {"type": "FeatureCollection", "features": features}


def layer_counts(db: Session) -> dict:
    capability = detect_spatial_capability(db)
    return {
        "flood_zones": db.query(FloodZone).count(),
        "monitoring_stations": db.query(MonitoringStation).count(),
        "shelters": db.query(Shelter).count(),
        "response_units": db.query(ResponseUnit).count(),
        "evacuation_routes": db.query(EvacuationRoute).count(),
        "blocked_routes": db.query(EvacuationRoute).filter(EvacuationRoute.status == "BLOCKED").count(),
        "verified_citizen_reports": db.query(CitizenReport).filter(CitizenReport.status == "VERIFIED").count(),
        "postgis": capability.storage_mode == "postgis",
        "spatial_storage_mode": capability.storage_mode,
    }
