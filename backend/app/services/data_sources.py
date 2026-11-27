"""Modular data-source adapters.

Implemented integrations
------------------------
* ``simulated-sensors`` – local synthetic telemetry generator (clearly labelled).
* ``open-meteo`` – keyless live weather/rainfall forecast.
* ``nasa-power`` – keyless daily precipitation reanalysis.
* ``nasa-gibs`` – keyless satellite imagery metadata availability check.
* ``usgs-nwis`` – keyless USGS gauge-height observations for US sites.

Interface stubs (explicitly NOT CONFIGURED)
-------------------------------------------
* ``dem`` – digital elevation model import.
* ``urban-gis`` – municipal drainage / land-use layers.
* ``historical-flood`` – labelled historical flood events for supervised ML.

No adapter fabricates a value. A provider failure returns an error and is
recorded in ``data_source_runs``. Dataset provenance is always returned.
"""

from __future__ import annotations

import random
import time
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import DataSourceRun, MonitoringStation, RainfallRecord, SensorReading
from app.services.providers import (
    ProviderUnavailable,
    fetch_nasa_power,
    fetch_open_meteo,
    fetch_satellite_imagery_metadata,
    fetch_usgs_gauge,
    live_provider_snapshot,
)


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
    keyless: bool = True
    mode: str = "SIMULATED"


class DataSourceAdapter(ABC):
    info: DataSourceInfo

    @abstractmethod
    def fetch(self, db: Session, **kwargs: Any) -> dict:
        raise NotImplementedError

    def enabled(self) -> bool:
        return self.info.configured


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
        mode="SIMULATED",
    )

    def fetch(self, db: Session, station_id: int | None = None, count: int = 1, **_: Any) -> dict:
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
        return {
            "created": created,
            "provenance": "SIMULATED",
            "note": "Generated demonstration data; not live sensor observations.",
        }


def _default_station(db: Session, station_id: int | None) -> MonitoringStation:
    if station_id:
        station = db.get(MonitoringStation, station_id)
        if station is None:
            raise ProviderUnavailable("Station not found")
        return station
    station = db.query(MonitoringStation).order_by(MonitoringStation.id).first()
    if station is None:
        raise ProviderUnavailable("No monitoring station exists to attach imported rainfall")
    return station


def _persist_rainfall(
    db: Session,
    *,
    station_id: int,
    rainfall_mm: float,
    duration_hours: float,
    recorded_at: datetime,
    source_detail: str,
) -> bool:
    """Insert one imported rainfall record, deduplicating on station/time/detail."""
    exists = (
        db.query(RainfallRecord.id)
        .filter(
            RainfallRecord.station_id == station_id,
            RainfallRecord.recorded_at == recorded_at,
            RainfallRecord.source_detail == source_detail,
        )
        .first()
    )
    if exists:
        return False
    db.add(
        RainfallRecord(
            station_id=station_id,
            rainfall_mm=round(max(0.0, rainfall_mm), 2),
            duration_hours=duration_hours,
            intensity_mm_hr=round(max(0.0, rainfall_mm) / max(duration_hours, 0.1), 3),
            source="IMPORTED",
            source_detail=source_detail[:160],
            recorded_at=recorded_at,
        )
    )
    return True


class OpenMeteoAdapter(DataSourceAdapter):
    info = DataSourceInfo(
        id="open-meteo",
        name="Open-Meteo weather & rainfall",
        category="Weather API",
        status="AVAILABLE (KEYLESS)",
        description=(
            "Live current conditions and hourly rainfall forecast from the keyless "
            "Open-Meteo API. Forecast rainfall can be imported as a clearly labelled "
            "IMPORTED rainfall record; it is not treated as observed gauge rainfall."
        ),
        provenance="LIVE FORECAST",
        configured=True,
        capabilities=["current weather", "hourly rain", "24-hour rain total", "import forecast rainfall"],
        mode="LIVE",
    )

    def enabled(self) -> bool:
        return settings.open_meteo_enabled

    def fetch(
        self,
        db: Session,
        station_id: int | None = None,
        latitude: float | None = None,
        longitude: float | None = None,
        persist: bool = True,
        **_: Any,
    ) -> dict:
        station = _default_station(db, station_id) if persist else None
        lat = latitude if latitude is not None else (station.latitude if station else None)
        lon = longitude if longitude is not None else (station.longitude if station else None)
        data = fetch_open_meteo(lat, lon)
        created = 0
        if persist and station is not None:
            recorded_at = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
            if _persist_rainfall(
                db,
                station_id=station.id,
                rainfall_mm=float(data.get("rain_next_24h_mm") or 0),
                duration_hours=24.0,
                recorded_at=recorded_at,
                source_detail="Open-Meteo 24h forecast rainfall (IMPORTED, not observed)",
            ):
                created = 1
                db.commit()
        return {
            "created": created,
            "provenance": data["provenance"],
            "provider": data,
            "note": (
                "Live provider response returned. Imported forecast rainfall is labelled IMPORTED "
                "and must not be described as observed telemetry."
            ),
        }


class NasaPowerAdapter(DataSourceAdapter):
    info = DataSourceInfo(
        id="nasa-power",
        name="NASA POWER daily precipitation",
        category="Satellite rainfall",
        status="AVAILABLE (KEYLESS)",
        description=(
            "Daily bias-corrected precipitation reanalysis for a point, retrieved from NASA "
            "POWER. It is assimilated/reanalysis rainfall, not a live satellite overpass and "
            "not calibrated for this basin."
        ),
        provenance="LIVE REANALYSIS",
        configured=True,
        capabilities=["daily precipitation", "7-30 day history", "import as rainfall records"],
        mode="LIVE",
    )

    def enabled(self) -> bool:
        return settings.nasa_power_enabled

    def fetch(
        self,
        db: Session,
        station_id: int | None = None,
        latitude: float | None = None,
        longitude: float | None = None,
        days: int = 7,
        persist: bool = True,
        **_: Any,
    ) -> dict:
        station = _default_station(db, station_id) if persist else None
        lat = latitude if latitude is not None else (station.latitude if station else None)
        lon = longitude if longitude is not None else (station.longitude if station else None)
        data = fetch_nasa_power(lat, lon, days=days)
        created = 0
        if persist and station is not None:
            for item in data.get("daily", []):
                if item.get("precipitation_mm") is None:
                    continue
                recorded_at = datetime.fromisoformat(item["date"]).replace(tzinfo=timezone.utc)
                if _persist_rainfall(
                    db,
                    station_id=station.id,
                    rainfall_mm=float(item["precipitation_mm"]),
                    duration_hours=24.0,
                    recorded_at=recorded_at,
                    source_detail="NASA POWER PRECTOTCORR daily reanalysis (IMPORTED)",
                ):
                    created += 1
            if created:
                db.commit()
        return {
            "created": created,
            "provenance": data["provenance"],
            "provider": data,
            "note": (
                "Imported records are reanalysis rainfall labelled IMPORTED. They are not "
                "observed rain-gauge measurements."
            ),
        }


class SatelliteImageryAdapter(DataSourceAdapter):
    info = DataSourceInfo(
        id="nasa-gibs",
        name="NASA GIBS satellite imagery metadata",
        category="Satellite imagery",
        status="AVAILABLE (METADATA)",
        description=(
            "Checks NASA GIBS WMTS availability and exposes true-colour / IMERG layer metadata "
            "for visual context. No automated flood-extent segmentation is performed."
        ),
        provenance="LIVE METADATA",
        configured=True,
        capabilities=["WMTS availability", "imagery layer metadata", "visual context"],
        mode="LIVE",
    )

    def fetch(self, db: Session, **_: Any) -> dict:
        data = fetch_satellite_imagery_metadata()
        return {
            "created": 0,
            "provenance": data["provenance"],
            "provider": data,
            "note": "Imagery metadata only. No water detection or flood extent is derived.",
        }


class UsgsGaugeAdapter(DataSourceAdapter):
    info = DataSourceInfo(
        id="usgs-nwis",
        name="USGS NWIS river gauge",
        category="River gauge observations",
        status="AVAILABLE (US SITES)",
        description=(
            "Keyless observed gauge height (parameter 00065) for a USGS site identifier. "
            "Not mapped to the demonstration basin; values are returned for the requested site only."
        ),
        provenance="LIVE OBSERVATION",
        configured=True,
        capabilities=["observed gauge height", "48-hour series"],
        mode="LIVE",
    )

    def fetch(self, db: Session, site_id: str = "", **_: Any) -> dict:
        data = fetch_usgs_gauge(site_id)
        return {
            "created": 0,
            "provenance": data["provenance"],
            "provider": data,
            "note": "Returned observation belongs to the requested USGS site only.",
        }


class DemAdapter(DataSourceAdapter):
    info = DataSourceInfo(
        id="dem",
        name="Digital Elevation Model adapter",
        category="Digital Elevation Model",
        status="NOT CONFIGURED",
        description="Reserved for DEM import and terrain derivatives. Demo elevation attributes are synthetic.",
        provenance="FUTURE",
        capabilities=["terrain import", "slope derivation"],
        configured=False,
        mode="STUB",
    )

    def fetch(self, db: Session, **kwargs: Any) -> dict:
        return {"created": 0, "provenance": "FUTURE", "status": "NOT CONFIGURED", "note": "Adapter stub only."}


class HistoricalFloodAdapter(DataSourceAdapter):
    info = DataSourceInfo(
        id="historical-flood",
        name="Historical flood dataset adapter",
        category="Historical flood dataset",
        status="NOT CONFIGURED",
        description=(
            "Reserved for labelled historical flood-event import, which is also required to "
            "validate a supervised ML model against observed outcomes."
        ),
        provenance="FUTURE",
        capabilities=["labelled event import"],
        configured=False,
        mode="STUB",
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
        configured=False,
        mode="STUB",
    )

    def fetch(self, db: Session, **kwargs: Any) -> dict:
        return {"created": 0, "provenance": "FUTURE", "status": "NOT CONFIGURED", "note": "Adapter stub only."}


ADAPTERS: dict[str, DataSourceAdapter] = {
    adapter.info.id: adapter
    for adapter in [
        SimulatedStationAdapter(),
        OpenMeteoAdapter(),
        NasaPowerAdapter(),
        SatelliteImageryAdapter(),
        UsgsGaugeAdapter(),
        DemAdapter(),
        HistoricalFloodAdapter(),
        UrbanGisAdapter(),
    ]
}


def _serialise_source(adapter: DataSourceAdapter) -> dict:
    info = adapter.info.__dict__.copy()
    enabled = adapter.enabled()
    info["enabled"] = enabled
    if info["configured"] and not enabled:
        info["status"] = "DISABLED"
    return info


def list_sources() -> list[dict]:
    return [_serialise_source(adapter) for adapter in ADAPTERS.values()]


def fetch_source(source_id: str, db: Session, **kwargs: Any) -> dict:
    adapter = ADAPTERS.get(source_id)
    if adapter is None:
        raise KeyError(source_id)
    if not adapter.enabled():
        return {
            "created": 0,
            "provenance": adapter.info.provenance,
            "status": "DISABLED",
            "note": f"{adapter.info.name} is disabled by configuration.",
        }

    started = time.monotonic()
    started_at = datetime.now(timezone.utc)
    try:
        result = adapter.fetch(db, **kwargs)
    except ProviderUnavailable as exc:
        latency = int((time.monotonic() - started) * 1000)
        _record_run(
            db,
            source_id=source_id,
            status="FAILED",
            provenance="UNAVAILABLE",
            records=0,
            latency=latency,
            detail=str(exc)[:2000],
            started_at=started_at,
        )
        return {
            "created": 0,
            "provenance": "UNAVAILABLE",
            "status": "FAILED",
            "error": str(exc),
            "note": "The live provider could not be reached; no value was substituted.",
        }

    latency = int((time.monotonic() - started) * 1000)
    _record_run(
        db,
        source_id=source_id,
        status="SUCCESS",
        provenance=str(result.get("provenance", "UNKNOWN")),
        records=int(result.get("created", 0)),
        latency=latency,
        detail=str(result.get("note", ""))[:2000],
        started_at=started_at,
    )
    return result


def _record_run(
    db: Session,
    *,
    source_id: str,
    status: str,
    provenance: str,
    records: int,
    latency: int | None,
    detail: str | None,
    started_at: datetime,
) -> None:
    db.add(
        DataSourceRun(
            source_id=source_id,
            status=status,
            provenance=provenance,
            records_created=records,
            latency_ms=latency,
            detail=detail,
            started_at=started_at,
            finished_at=datetime.now(timezone.utc),
        )
    )
    db.commit()


def data_stats(db: Session) -> dict:
    from sqlalchemy import func

    from app.models import CitizenReport, FloodPrediction, FloodZone, SensorReading, SimulationRun
    from app.services.geo import detect_spatial_capability

    latest = db.query(func.max(SensorReading.recorded_at)).scalar()
    sources = (
        db.query(SensorReading.source, func.count(SensorReading.id))
        .group_by(SensorReading.source)
        .all()
    )
    capability = detect_spatial_capability(db)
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
        "postgis": capability.storage_mode == "postgis",
        "spatial_storage_mode": capability.storage_mode,
    }


def source_health(db: Session) -> dict:
    """Unified provider + sensor freshness report.

    Provider reachability is not probed here (that would add network latency to
    a status endpoint). Last known run outcomes are reported instead, and the
    frontend can trigger an explicit sync to establish live reachability.
    """
    from sqlalchemy import func

    from app.models import SensorReading

    latest_by_source = {}
    for source_id, run in (
        db.query(DataSourceRun.source_id, DataSourceRun)
        .order_by(DataSourceRun.started_at.desc())
        .all()
    ):
        latest_by_source.setdefault(source_id, run)

    latest_reading = db.query(func.max(SensorReading.recorded_at)).scalar()
    now = datetime.now(timezone.utc)
    age_hours = None
    freshness = "NO_DATA"
    if latest_reading is not None:
        observed = latest_reading if latest_reading.tzinfo else latest_reading.replace(tzinfo=timezone.utc)
        age_hours = round((now - observed).total_seconds() / 3600, 1)
        freshness = "FRESH" if age_hours <= 6 else "STALE" if age_hours <= 72 else "HISTORICAL"

    items = []
    for adapter in ADAPTERS.values():
        run = latest_by_source.get(adapter.info.id)
        enabled = adapter.enabled()
        if not adapter.info.configured:
            status = "NOT CONFIGURED"
        elif not enabled:
            status = "DISABLED"
        elif run is None:
            status = "LIVE CAPABLE" if adapter.info.mode in {"LIVE"} else "AVAILABLE"
        else:
            status = run.status
        items.append(
            {
                **adapter.info.__dict__,
                "enabled": enabled,
                "health_status": status,
                "last_run_at": run.started_at.isoformat() if run else None,
                "last_run_status": run.status if run else None,
                "last_latency_ms": run.latency_ms if run else None,
                "last_records_created": run.records_created if run else None,
                "last_detail": run.detail if run else None,
            }
        )

    degraded = freshness in {"STALE", "HISTORICAL", "NO_DATA"} or any(
        item["health_status"] in {"FAILED", "DISABLED"} for item in items
    )
    return {
        "generated_at": now.isoformat(),
        "overall": "ATTENTION" if degraded else "OK",
        "items": items,
        "live_providers": live_provider_snapshot(),
        "sensor_freshness": {
            "latest_reading_at": latest_reading.isoformat() if latest_reading else None,
            "age_hours": age_hours,
            "status": freshness,
            "fresh_within_hours": 6,
            "stale_after_hours": 72,
            "note": (
                "Seeded demonstration telemetry ages quickly. STALE/HISTORICAL means the stored "
                "readings are not current; it is not a live sensor outage report."
            ),
        },
        "provenance_policy": (
            "SIMULATED rows come from the local generator. IMPORTED rows come from a named live "
            "provider and keep their provider detail. No value is presented as observed gauge "
            "telemetry unless source=IMPORTED from a gauge provider."
        ),
    }
