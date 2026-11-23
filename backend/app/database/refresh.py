"""Refresh demonstration timestamps without changing the underlying records.

The seed script is intentionally idempotent: it does not overwrite an existing
database. This utility is for local demonstrations where the seeded telemetry
has become stale. It shifts all demonstration timestamps forward by the same
offset so the newest sensor reading is "now", preserving relative history.

Every generated row is explicitly labelled SIMULATED or SCENARIO. No live data
is fetched and no value is fabricated as a real observation.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.database.session import SessionLocal
from app.models import (
    CitizenReport,
    EmergencyAdvisory,
    EvacuationRoute,
    FloodPrediction,
    FloodZone,
    Incident,
    MonitoringStation,
    RainfallRecord,
    ResponseUnit,
    SensorReading,
    Shelter,
    SimulationRun,
)


def _shift(value: datetime | None, delta: timedelta) -> datetime | None:
    return value + delta if value is not None else None


def refresh_demo_data(db: Session) -> dict:
    """Shift demonstration timestamps so the newest reading is current."""
    newest = (
        db.query(SensorReading.recorded_at)
        .order_by(SensorReading.recorded_at.desc())
        .limit(1)
        .scalar()
    )
    now = datetime.now(timezone.utc)
    if newest is None:
        delta = timedelta(0)
    else:
        if newest.tzinfo is None:
            newest = newest.replace(tzinfo=timezone.utc)
        delta = now - newest

    readings = db.query(SensorReading).all()
    for reading in readings:
        reading.recorded_at = _shift(reading.recorded_at, delta) or now
        reading.created_at = _shift(reading.created_at, delta) or now
        reading.source = "SIMULATED"
        if not reading.source_detail:
            reading.source_detail = "FloodSafe seed generator"

    rainfall = db.query(RainfallRecord).all()
    for record in rainfall:
        record.recorded_at = _shift(record.recorded_at, delta) or now
        record.source = "SIMULATED"
        if not record.source_detail:
            record.source_detail = "FloodSafe seed rainfall generator"

    for station in db.query(MonitoringStation).all():
        station.last_updated = now

    for zone in db.query(FloodZone).all():
        zone.updated_at = now
        zone.data_source = "SIMULATED"

    for shelter in db.query(Shelter).all():
        shelter.updated_at = now

    for unit in db.query(ResponseUnit).all():
        unit.updated_at = now

    for route in db.query(EvacuationRoute).all():
        route.updated_at = now

    for incident in db.query(Incident).all():
        incident.created_at = _shift(incident.created_at, delta) or now
        incident.updated_at = _shift(incident.updated_at, delta) or now

    for advisory in db.query(EmergencyAdvisory).all():
        advisory.issued_at = _shift(advisory.issued_at, delta) or now
        advisory.expires_at = _shift(advisory.expires_at, delta)
        advisory.acknowledged_at = _shift(advisory.acknowledged_at, delta)
        advisory.created_at = _shift(advisory.created_at, delta) or now
        advisory.is_demo = True

    for report in db.query(CitizenReport).all():
        report.created_at = _shift(report.created_at, delta) or now
        report.reviewed_at = _shift(report.reviewed_at, delta)

    for prediction in db.query(FloodPrediction).all():
        prediction.created_at = _shift(prediction.created_at, delta) or now
        prediction.data_provenance = "SCENARIO"

    for simulation in db.query(SimulationRun).all():
        simulation.created_at = _shift(simulation.created_at, delta) or now
        simulation.data_provenance = "SCENARIO"

    db.commit()

    return {
        "shifted_by": str(delta),
        "latest_reading_at": now.isoformat(),
        "sensor_readings": len(readings),
        "rainfall_records": len(rainfall),
        "provenance": "SIMULATED",
        "note": "Demonstration timestamps refreshed; no live data was imported.",
    }


def main() -> None:
    with SessionLocal() as db:
        summary = refresh_demo_data(db)
    print("FloodSafe demonstration data refreshed (SIMULATED / SCENARIO only).")
    for key, value in summary.items():
        print(f"  {key}: {value}")


if __name__ == "__main__":
    main()
