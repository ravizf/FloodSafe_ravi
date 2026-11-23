from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.core.constants import DISCLAIMER
from app.models import (
    CitizenReport,
    EmergencyAdvisory,
    FloodPrediction,
    FloodZone,
    Incident,
    MonitoringStation,
    ResponseUnit,
    SensorReading,
    Shelter,
    SimulationRun,
)
from app.prediction.engine import RISK_COLORS, categorize
from app.schemas.station import ReadingOut


def _aware(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def _latest_readings(db: Session) -> dict[int, SensorReading]:
    latest: dict[int, SensorReading] = {}
    readings = db.query(SensorReading).order_by(SensorReading.recorded_at.desc()).limit(4000).all()
    for reading in readings:
        latest.setdefault(reading.station_id, reading)
    return latest


def _hour_buckets(db: Session, hours: int = 24) -> list[dict]:
    now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    start = now - timedelta(hours=hours - 1)
    readings = (
        db.query(SensorReading)
        .filter(SensorReading.recorded_at >= start - timedelta(hours=1))
        .order_by(SensorReading.recorded_at.asc())
        .all()
    )
    buckets: dict[datetime, dict[str, list[float]]] = {}
    for index in range(hours):
        buckets[start + timedelta(hours=index)] = {"rain": [], "level": []}
    for reading in readings:
        recorded = _aware(reading.recorded_at)
        if recorded is None:
            continue
        key = recorded.replace(minute=0, second=0, microsecond=0)
        if key in buckets:
            buckets[key]["rain"].append(reading.rainfall_intensity_mm_hr)
            buckets[key]["level"].append(reading.water_level_m)

    series = []
    for key, values in buckets.items():
        series.append(
            {
                "time": key.isoformat(),
                "label": key.strftime("%H:%M"),
                "rainfall_mm_hr": round(sum(values["rain"]) / len(values["rain"]), 2) if values["rain"] else 0,
                "water_level_m": round(sum(values["level"]) / len(values["level"]), 2) if values["level"] else 0,
            }
        )
    return series


def dashboard_summary(db: Session) -> dict:
    now = datetime.now(timezone.utc)
    stations = db.query(MonitoringStation).all()
    latest = _latest_readings(db)
    zones = db.query(FloodZone).all()
    shelters = db.query(Shelter).all()
    advisories = (
        db.query(EmergencyAdvisory).order_by(EmergencyAdvisory.issued_at.desc()).limit(6).all()
    )
    active_advisories = db.query(EmergencyAdvisory).filter(EmergencyAdvisory.status == "ACTIVE").count()
    incidents = db.query(Incident).all()

    latest_readings = list(latest.values())
    current_rainfall = (
        round(sum(r.rainfall_intensity_mm_hr for r in latest_readings) / len(latest_readings), 2)
        if latest_readings
        else 0
    )
    current_water = (
        round(sum(r.water_level_m for r in latest_readings) / len(latest_readings), 2)
        if latest_readings
        else 0
    )
    current_soil = (
        round(sum(r.soil_moisture_pct for r in latest_readings) / len(latest_readings), 1)
        if latest_readings
        else 0
    )
    overall_score = round(sum(zone.risk_score for zone in zones) / len(zones), 2) if zones else 0
    overall_category = categorize(overall_score)

    distribution = {
        level: {
            "level": level,
            "count": len([zone for zone in zones if zone.risk_level == level]),
            "color": RISK_COLORS[level],
        }
        for level in ("LOW", "MODERATE", "HIGH", "CRITICAL")
    }

    available_capacity = sum(shelter.available_capacity for shelter in shelters if shelter.status != "CLOSED")
    total_capacity = sum(shelter.capacity for shelter in shelters)
    occupied = sum(shelter.occupied for shelter in shelters)
    open_shelters = len([shelter for shelter in shelters if shelter.status == "OPEN"])

    recent_readings = []
    for reading in sorted(latest_readings, key=lambda r: _aware(r.recorded_at) or now, reverse=True)[:10]:
        station = next((s for s in stations if s.id == reading.station_id), None)
        item = ReadingOut.model_validate(reading)
        if station:
            item.station_name = station.name
            item.station_code = station.code
        recent_readings.append(item)

    newest = max((_aware(r.recorded_at) for r in latest_readings if r.recorded_at), default=None)
    freshness_minutes = round((now - newest).total_seconds() / 60, 1) if newest else None

    return {
        "generated_at": now,
        "disclaimer": DISCLAIMER,
        "data_provenance": "SIMULATED DEMONSTRATION DATA",
        "kpis": {
            "total_stations": len(stations),
            "active_stations": len([s for s in stations if s.status == "ACTIVE"]),
            "critical_zones": distribution["CRITICAL"]["count"],
            "severe_zones": distribution["HIGH"]["count"],
            "critical_and_high_zones": distribution["HIGH"]["count"] + distribution["CRITICAL"]["count"],
            "current_rainfall_mm_hr": current_rainfall,
            "current_water_level_m": current_water,
            "soil_moisture_pct": current_soil,
            "overall_risk_score": overall_score,
            "overall_risk_category": overall_category,
            "active_advisories": active_advisories,
            "available_shelter_capacity": available_capacity,
            "open_shelters": open_shelters,
            "shelter_total_capacity": total_capacity,
            "shelter_occupied": occupied,
            "open_incidents": len([i for i in incidents if i.status != "RESOLVED"]),
        },
        "risk_distribution": list(distribution.values()),
        "rainfall_series": _hour_buckets(db, 24),
        "water_level_series": _hour_buckets(db, 24),
        "recent_readings": recent_readings,
        "recent_advisories": [
            {
                "id": advisory.id,
                "identifier": advisory.identifier,
                "headline": advisory.headline,
                "severity": advisory.severity,
                "status": advisory.status,
                "is_demo": advisory.is_demo,
                "issued_at": advisory.issued_at,
                "zone_name": advisory.zone.name if advisory.zone else None,
            }
            for advisory in advisories
        ],
        "station_status": {
            status: len([s for s in stations if s.status == status])
            for status in ("ACTIVE", "MAINTENANCE", "OFFLINE")
        },
        "system_health": [
            {
                "name": "API service",
                "status": "OPERATIONAL",
                "detail": "FastAPI application responding",
            },
            {
                "name": "Database",
                "status": "OPERATIONAL",
                "detail": "PostgreSQL connection pool healthy",
            },
            {
                "name": "Telemetry freshness",
                "status": "OPERATIONAL" if freshness_minutes is not None and freshness_minutes < 180 else "DEGRADED",
                "detail": (
                    f"Newest reading {freshness_minutes:.0f} min ago"
                    if freshness_minutes is not None
                    else "No sensor readings available"
                ),
            },
            {
                "name": "Prediction engine",
                "status": "OPERATIONAL",
                "detail": "Explainable weighted-index baseline v1",
            },
            {
                "name": "External data feeds",
                "status": "SIMULATED",
                "detail": "No live weather, satellite or IoT integrations configured",
            },
        ],
        "quick_stats": {
            "predictions": db.query(FloodPrediction).count(),
            "simulations": db.query(SimulationRun).count(),
            "citizen_reports": db.query(CitizenReport).count(),
            "response_units": db.query(ResponseUnit).count(),
        },
    }
