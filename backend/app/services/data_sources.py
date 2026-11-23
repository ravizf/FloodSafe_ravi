"""Modular data-source adapters.

Only the simulated adapter actually produces data. The other adapters expose
the interface required for future integrations and return an explicit NOT
CONFIGURED status. They must not be presented as live integrations.
"""

from __future__ import annotations

import random
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy.orm import Session

from app.models import MonitoringStation, RainfallRecord, SensorReading


@dataclass
class DataSourceInfo:
    id: str
    name: str
    category: str
    status: str
    description: str
    provenance: str
    configured: bool = False
    capabilities: list[str] = field(default_factory=list)


class DataSourceAdapter(ABC):
    info: DataSourceInfo

    @abstractmethod
    def fetch(self, db: Session, **kwargs: Any) -> dict:
        raise NotImplementedError


class SimulatedStationAdapter(DataSourceAdapter):
    info = DataSourceInfo(
        id="simulated-sensors",
        name="FloodSafe simulated telemetry generator",
        category="IoT water-level sensors",
        status="AVAILABLE",
        description=(
            "Generates synthetic station readings for demonstration. Every record is "
            "marked source=SIMULATED and is not live IoT data."
        ),
        provenance="SIMULATED",
        configured=True,
        capabilities=["generate station readings", "generate rainfall records"],
    )

    def fetch(self, db: Session, station_id: int | None = None, count: int = 1) -> dict:
        query = db.query(MonitoringStation).filter(MonitoringStation.status == "ACTIVE")
        if station_id:
            query = query.filter(MonitoringStation.id == station_id)
        stations = query.all()
        if not stations:
            return {"created": 0, "records": [], "provenance": "SIMULATED"}

        count = max(1, min(count, 24))
        rng = random.Random()  # non-deterministic demo stream, explicitly simulated
        created = 0
        now = datetime.now(timezone.utc)
        for station in stations:
            last = (
                db.query(SensorReading)
                .filter(SensorReading.station_id == station.id)
                .order_by(SensorReading.recorded_at.desc())
                .first()
            )
            base = last.water_level_m if last else station.alert_stage_m * 0.65
            for index in range(count):
                recorded_at = now - timedelta(minutes=15 * (count - index - 1))
                rainfall = round(max(0.0, rng.gauss(8, 9)), 1)
                reading = SensorReading(
                    station_id=station.id,
                    water_level_m=round(max(0.0, base + rng.uniform(-0.08, 0.16)), 2),
                    discharge_m3s=round(max(0.0, base * 18 + rng.uniform(-4, 7)), 1),
                    rate_of_rise_m_hr=round(rng.uniform(-0.08, 0.22), 2),
                    rainfall_mm=rainfall,
                    rainfall_intensity_mm_hr=round(rainfall * 4, 1),
                    soil_moisture_pct=round(min(100, max(0, 58 + rng.uniform(-12, 22))), 1),
                    temperature_c=round(26 + rng.uniform(-2, 3), 1),
                    source="SIMULATED",
                    source_detail="FloodSafe synthetic telemetry generator",
                    recorded_at=recorded_at,
                )
                db.add(reading)
                created += 1
        db.commit()
        return {"created": created, "provenance": "SIMULATED", "note": "Generated demonstration data."}


class WeatherApiAdapter(DataSourceAdapter):
    info = DataSourceInfo(
        id="weather-api",
        name="External weather API adapter",
        category="Weather API",
        status="NOT CONFIGURED",
        description="Interface reserved for a future authenticated weather provider. No API key is configured.",
        provenance="FUTURE",
        capabilities=["hourly rainfall", "forecast rainfall"],
    )

    def fetch(self, db: Session, **kwargs: Any) -> dict:
        return {
            "created": 0,
            "provenance": "FUTURE",
            "status": "NOT CONFIGURED",
            "note": "No external weather API credentials or endpoint are configured.",
        }


class SatelliteRainfallAdapter(DataSourceAdapter):
    info = DataSourceInfo(
        id="satellite-rainfall",
        name="Satellite rainfall product adapter",
        category="Satellite rainfall",
        status="NOT CONFIGURED",
        description="Reserved for gridded satellite rainfall ingestion. No product endpoint is configured.",
        provenance="FUTURE",
        capabilities=["gridded rainfall import"],
    )

    def fetch(self, db: Session, **kwargs: Any) -> dict:
        return {"created": 0, "provenance": "FUTURE", "status": "NOT CONFIGURED", "note": "Adapter stub only."}


class DemAdapter(DataSourceAdapter):
    info = DataSourceInfo(
        id="dem",
        name="Digital Elevation Model adapter",
        category="Digital Elevation Model",
        status="NOT CONFIGURED",
        description="Reserved for DEM import and terrain derivatives. Demo elevation attributes are synthetic.",
        provenance="FUTURE",
        capabilities=["terrain import", "slope derivation"],
    )

    def fetch(self, db: Session, **kwargs: Any) -> dict:
        return {"created": 0, "provenance": "FUTURE", "status": "NOT CONFIGURED", "note": "Adapter stub only."}


class HistoricalFloodAdapter(DataSourceAdapter):
    info = DataSourceInfo(
        id="historical-flood",
        name="Historical flood dataset adapter",
        category="Historical flood dataset",
        status="NOT CONFIGURED",
        description="Reserved for labelled historical flood-event import, which is also required to train a real ML model.",
        provenance="FUTURE",
        capabilities=["labelled event import"],
    )

    def fetch(self, db: Session, **kwargs: Any) -> dict:
        return {"created": 0, "provenance": "FUTURE", "status": "NOT CONFIGURED", "note": "Adapter stub only."}


class UrbanGisAdapter(DataSourceAdapter):
    info = DataSourceInfo(
        id="urban-gis",
        name="Urban GIS dataset adapter",
        category="Urban GIS",
        status="NOT CONFIGURED",
        description="Reserved for municipal drainage, land-use and building-footprint layers.",
        provenance="FUTURE",
        capabilities=["drainage network import", "land-use import"],
    )

    def fetch(self, db: Session, **kwargs: Any) -> dict:
        return {"created": 0, "provenance": "FUTURE", "status": "NOT CONFIGURED", "note": "Adapter stub only."}


ADAPTERS: dict[str, DataSourceAdapter] = {
    adapter.info.id: adapter
    for adapter in [
        SimulatedStationAdapter(),
        WeatherApiAdapter(),
        SatelliteRainfallAdapter(),
        DemAdapter(),
        HistoricalFloodAdapter(),
        UrbanGisAdapter(),
    ]
}


def list_sources() -> list[dict]:
    return [adapter.info.__dict__ for adapter in ADAPTERS.values()]


def fetch_source(source_id: str, db: Session, **kwargs: Any) -> dict:
    adapter = ADAPTERS.get(source_id)
    if adapter is None:
        raise KeyError(source_id)
    return adapter.fetch(db, **kwargs)


def data_stats(db: Session) -> dict:
    from sqlalchemy import func

    from app.models import CitizenReport, FloodPrediction, FloodZone, SensorReading, SimulationRun
    from app.services.map_service import postgis_available

    latest = db.query(func.max(SensorReading.recorded_at)).scalar()
    sources = (
        db.query(SensorReading.source, func.count(SensorReading.id))
        .group_by(SensorReading.source)
        .all()
    )
    return {
        "stations": db.query(MonitoringStation).count(),
        "sensor_readings": db.query(SensorReading).count(),
        "rainfall_records": db.query(RainfallRecord).count(),
        "flood_zones": db.query(FloodZone).count(),
        "predictions": db.query(FloodPrediction).count(),
        "simulations": db.query(SimulationRun).count(),
        "citizen_reports": db.query(CitizenReport).count(),
        "latest_reading_at": latest,
        "reading_sources": {source: count for source, count in sources},
        "postgis": postgis_available(db),
    }
