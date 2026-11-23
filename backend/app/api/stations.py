import io
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.dependencies import require_roles
from app.database.session import get_db
from app.models import MonitoringStation, RainfallRecord, SensorReading, User
from app.schemas.common import Message, Page
from app.schemas.station import (
    RainfallOut,
    ReadingCreate,
    ReadingOut,
    StationCreate,
    StationOut,
    StationUpdate,
)
from app.services.serializers import reading_out, station_out

router = APIRouter(tags=["Stations & Telemetry"])


def _latest_map(db: Session) -> dict[int, SensorReading]:
    latest: dict[int, SensorReading] = {}
    for reading in db.query(SensorReading).order_by(SensorReading.recorded_at.desc()).limit(4000).all():
        latest.setdefault(reading.station_id, reading)
    return latest


@router.get("/stations", response_model=Page[StationOut], summary="List monitoring stations")
def list_stations(
    status_filter: str | None = Query(default=None, alias="status"),
    search: str | None = None,
    db: Session = Depends(get_db),
) -> Page[StationOut]:
    query = db.query(MonitoringStation)
    if status_filter:
        query = query.filter(MonitoringStation.status == status_filter.upper())
    if search:
        term = f"%{search}%"
        query = query.filter(
            (MonitoringStation.name.ilike(term))
            | (MonitoringStation.code.ilike(term))
            | (MonitoringStation.river_name.ilike(term))
        )
    stations = query.order_by(MonitoringStation.code).all()
    latest = _latest_map(db)
    return Page(items=[station_out(station, latest.get(station.id)) for station in stations], total=len(stations))


@router.post("/stations", response_model=StationOut, status_code=status.HTTP_201_CREATED, summary="Create station")
def create_station(
    payload: StationCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("ADMIN")),
) -> StationOut:
    if db.query(MonitoringStation).filter(MonitoringStation.code == payload.code).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Station code already exists")
    station = MonitoringStation(**payload.model_dump(), last_updated=datetime.now(timezone.utc))
    db.add(station)
    db.commit()
    db.refresh(station)
    return station_out(station)


@router.get("/stations/{station_id}", response_model=StationOut, summary="Get station detail")
def get_station(station_id: int, db: Session = Depends(get_db)) -> StationOut:
    station = db.get(MonitoringStation, station_id)
    if station is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Station not found")
    latest = (
        db.query(SensorReading)
        .filter(SensorReading.station_id == station_id)
        .order_by(SensorReading.recorded_at.desc())
        .first()
    )
    return station_out(station, latest)


@router.put("/stations/{station_id}", response_model=StationOut, summary="Update station")
def update_station(
    station_id: int,
    payload: StationUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("ADMIN", "RESPONDER")),
) -> StationOut:
    station = db.get(MonitoringStation, station_id)
    if station is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Station not found")
    updates = payload.model_dump(exclude_unset=True)
    alert_stage = updates.get("alert_stage_m", station.alert_stage_m)
    flood_stage = updates.get("flood_stage_m", station.flood_stage_m)
    major_stage = updates.get("major_flood_stage_m", station.major_flood_stage_m)
    if not alert_stage <= flood_stage <= major_stage:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Stage thresholds must satisfy alert_stage_m <= flood_stage_m <= major_flood_stage_m",
        )
    for key, value in updates.items():
        setattr(station, key, value)
    station.last_updated = datetime.now(timezone.utc)
    db.commit()
    db.refresh(station)
    return station_out(station)


@router.delete("/stations/{station_id}", response_model=Message, summary="Delete station (admin)")
def delete_station(
    station_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("ADMIN")),
) -> Message:
    station = db.get(MonitoringStation, station_id)
    if station is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Station not found")
    db.delete(station)
    db.commit()
    return Message(message="Station and associated readings deleted")


@router.get("/stations/{station_id}/readings", response_model=Page[ReadingOut], summary="Station readings")
def station_readings(
    station_id: int,
    hours: int = Query(default=24, ge=1, le=720),
    limit: int = Query(default=1000, ge=1, le=5000),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> Page[ReadingOut]:
    if db.get(MonitoringStation, station_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Station not found")
    since = datetime.now(timezone.utc) - timedelta(hours=hours)
    query = db.query(SensorReading).filter(
        SensorReading.station_id == station_id, SensorReading.recorded_at >= since
    )
    total = query.count()
    readings = (
        query.order_by(SensorReading.recorded_at.asc()).offset(offset).limit(limit).all()
    )
    return Page(items=[reading_out(reading) for reading in readings], total=total)


@router.post(
    "/stations/{station_id}/readings",
    response_model=ReadingOut,
    status_code=status.HTTP_201_CREATED,
    summary="Add a station reading",
)
def create_station_reading(
    station_id: int,
    payload: ReadingCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("ADMIN", "RESPONDER")),
) -> ReadingOut:
    station = db.get(MonitoringStation, station_id)
    if station is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Station not found")
    data = payload.model_dump(exclude={"station_id", "recorded_at"})
    reading = SensorReading(
        station_id=station_id,
        recorded_at=payload.recorded_at or datetime.now(timezone.utc),
        **data,
    )
    station.last_updated = reading.recorded_at
    db.add(reading)
    db.commit()
    db.refresh(reading)
    return reading_out(reading)


@router.get("/sensor-readings", response_model=Page[ReadingOut], summary="Query sensor readings")
def list_readings(
    station_id: int | None = None,
    hours: int = Query(default=24, ge=1, le=720),
    source: str | None = None,
    limit: int = Query(default=200, ge=1, le=2000),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> Page[ReadingOut]:
    since = datetime.now(timezone.utc) - timedelta(hours=hours)
    query = db.query(SensorReading).filter(SensorReading.recorded_at >= since)
    if station_id:
        query = query.filter(SensorReading.station_id == station_id)
    if source:
        query = query.filter(SensorReading.source == source.upper())
    total = query.count()
    readings = query.order_by(SensorReading.recorded_at.desc()).offset(offset).limit(limit).all()
    return Page(items=[reading_out(reading) for reading in readings], total=total)


@router.post(
    "/sensor-readings",
    response_model=ReadingOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create sensor reading",
)
def create_reading(
    payload: ReadingCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("ADMIN", "RESPONDER")),
) -> ReadingOut:
    if not payload.station_id or db.get(MonitoringStation, payload.station_id) is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Valid station_id is required")
    data = payload.model_dump(exclude={"station_id", "recorded_at"})
    reading = SensorReading(
        station_id=payload.station_id,
        recorded_at=payload.recorded_at or datetime.now(timezone.utc),
        **data,
    )
    station = db.get(MonitoringStation, payload.station_id)
    if station:
        station.last_updated = reading.recorded_at
    db.add(reading)
    db.commit()
    db.refresh(reading)
    return reading_out(reading)


@router.get("/sensor-readings/export", summary="Export readings as CSV")
def export_readings(
    station_id: int | None = None,
    hours: int = Query(default=24, ge=1, le=720),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    since = datetime.now(timezone.utc) - timedelta(hours=hours)
    query = db.query(SensorReading).filter(SensorReading.recorded_at >= since)
    if station_id:
        query = query.filter(SensorReading.station_id == station_id)
    readings = query.order_by(SensorReading.recorded_at.desc()).limit(10000).all()
    buffer = io.StringIO()
    buffer.write(
        "reading_id,station_id,station_code,recorded_at,water_level_m,discharge_m3s,"
        "rate_of_rise_m_hr,rainfall_mm,rainfall_intensity_mm_hr,soil_moisture_pct,source\n"
    )
    for reading in readings:
        buffer.write(
            f"{reading.id},{reading.station_id},{reading.station.code if reading.station else ''},"
            f"{reading.recorded_at.isoformat()},{reading.water_level_m},{reading.discharge_m3s},"
            f"{reading.rate_of_rise_m_hr},{reading.rainfall_mm},{reading.rainfall_intensity_mm_hr},"
            f"{reading.soil_moisture_pct},{reading.source}\n"
        )
    buffer.seek(0)
    return StreamingResponse(
        iter([buffer.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="floodsafe-readings.csv"'},
    )


@router.get("/rainfall-records", response_model=Page[RainfallOut], summary="List rainfall records")
def list_rainfall(
    hours: int = Query(default=48, ge=1, le=720),
    db: Session = Depends(get_db),
) -> Page[RainfallOut]:
    since = datetime.now(timezone.utc) - timedelta(hours=hours)
    records = (
        db.query(RainfallRecord)
        .filter(RainfallRecord.recorded_at >= since)
        .order_by(RainfallRecord.recorded_at.desc())
        .limit(1000)
        .all()
    )
    return Page(items=[RainfallOut.model_validate(record) for record in records], total=len(records))
