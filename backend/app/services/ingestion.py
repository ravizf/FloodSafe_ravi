"""Authenticated IoT ingestion with idempotency and validation.

Two authentication modes are supported:

1. Shared key: set ``INGEST_API_KEY`` and send ``X-Ingest-Key``. Intended for a
   gateway or device fleet.
2. Bearer token: when no shared key is configured, an ADMIN or RESPONDER JWT is
   required.

Every batch item produces an ``ingest_receipts`` row with a deterministic dedup
key. Replaying the same ``(station, recorded_at, external_id)`` is reported as
a duplicate and does not create a second reading.
"""

from __future__ import annotations

import hashlib
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import IngestReceipt, MonitoringStation, SensorReading
from app.schemas.ingest import ReadingBatch, ReadingIngest


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _dedup_key(station_id: int, reading: ReadingIngest) -> str:
    recorded = reading.recorded_at.astimezone(timezone.utc).isoformat()
    raw = f"{station_id}|{recorded}|{(reading.external_id or '').strip()}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _resolve_station(db: Session, reading: ReadingIngest) -> MonitoringStation | None:
    if reading.station_id:
        return db.get(MonitoringStation, reading.station_id)
    if reading.station_code:
        return (
            db.query(MonitoringStation)
            .filter(MonitoringStation.code == reading.station_code)
            .first()
        )
    return None


def ingest_batch(db: Session, batch: ReadingBatch, actor: str) -> dict:
    now = _utcnow()
    max_skew = timedelta(minutes=max(1, settings.ingest_max_clock_skew_minutes))
    results: list[dict] = []
    accepted = duplicates = rejected = 0

    for index, reading in enumerate(batch.readings):
        station = _resolve_station(db, reading)
        if station is None:
            rejected += 1
            results.append(
                {
                    "index": index,
                    "status": "REJECTED",
                    "reason": "station_not_found",
                }
            )
            continue

        key = _dedup_key(station.id, reading)
        if db.query(IngestReceipt.id).filter(IngestReceipt.dedup_key == key).first():
            duplicates += 1
            results.append(
                {
                    "index": index,
                    "status": "DUPLICATE",
                    "station_id": station.id,
                    "recorded_at": reading.recorded_at.isoformat(),
                }
            )
            continue

        recorded_at = reading.recorded_at.astimezone(timezone.utc)
        reason = None
        if recorded_at > now + max_skew:
            reason = "recorded_at_too_far_in_future"
        elif recorded_at < now - timedelta(days=90):
            reason = "recorded_at_too_old"
        elif station.status == "OFFLINE":
            reason = "station_offline"

        if reason:
            rejected += 1
            db.add(
                IngestReceipt(
                    station_id=station.id,
                    dedup_key=key,
                    source="IMPORTED",
                    source_detail=(reading.source_detail or "")[:160],
                    recorded_at=recorded_at,
                    accepted=False,
                    rejection_reason=reason,
                )
            )
            db.commit()
            results.append(
                {"index": index, "status": "REJECTED", "station_id": station.id, "reason": reason}
            )
            continue

        sensor_reading = SensorReading(
            station_id=station.id,
            water_level_m=reading.water_level_m,
            discharge_m3s=reading.discharge_m3s,
            rate_of_rise_m_hr=reading.rate_of_rise_m_hr,
            rainfall_mm=reading.rainfall_mm,
            rainfall_intensity_mm_hr=reading.rainfall_intensity_mm_hr,
            soil_moisture_pct=reading.soil_moisture_pct,
            temperature_c=reading.temperature_c,
            source="IMPORTED",
            source_detail=f"{reading.source_detail} [{batch.sender}; {actor}]"[:160],
            recorded_at=recorded_at,
        )
        db.add(sensor_reading)
        db.flush()
        db.add(
            IngestReceipt(
                station_id=station.id,
                dedup_key=key,
                source="IMPORTED",
                source_detail=(reading.source_detail or "")[:160],
                recorded_at=recorded_at,
                accepted=True,
                reading_id=sensor_reading.id,
            )
        )
        db.commit()
        accepted += 1
        results.append(
            {
                "index": index,
                "status": "ACCEPTED",
                "station_id": station.id,
                "reading_id": sensor_reading.id,
                "recorded_at": recorded_at.isoformat(),
            }
        )

    return {
        "received": len(batch.readings),
        "accepted": accepted,
        "duplicates": duplicates,
        "rejected": rejected,
        "results": results,
        "provenance": "IMPORTED",
        "note": (
            "Accepted readings are stored with source=IMPORTED and their provider detail. "
            "Duplicates are idempotent and never overwrite an existing reading."
        ),
    }


def ingest_status() -> dict:
    return {
        "api_key_configured": settings.ingest_key_configured,
        "accepted_auth": (
            ["X-Ingest-Key shared key", "ADMIN/RESPONDER bearer token"]
            if settings.ingest_key_configured
            else ["ADMIN/RESPONDER bearer token"]
        ),
        "max_batch_size": 500,
        "max_clock_skew_minutes": settings.ingest_max_clock_skew_minutes,
        "max_age_days": 90,
        "idempotency": "sha256(station_id, recorded_at, external_id)",
        "note": (
            "Ingestion never creates a station. Register the station first, then send readings. "
            "All accepted readings are labelled IMPORTED."
        ),
    }
