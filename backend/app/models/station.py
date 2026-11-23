from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.session import Base
from app.models.user import utcnow


class MonitoringStation(Base):
    __tablename__ = "monitoring_stations"
    __table_args__ = (
        CheckConstraint("latitude BETWEEN -90 AND 90", name="ck_station_latitude"),
        CheckConstraint("longitude BETWEEN -180 AND 180", name="ck_station_longitude"),
        CheckConstraint("status IN ('ACTIVE','MAINTENANCE','OFFLINE')", name="ck_station_status"),
        CheckConstraint("alert_stage_m <= flood_stage_m", name="ck_station_alert_le_flood"),
        CheckConstraint("flood_stage_m <= major_flood_stage_m", name="ck_station_flood_le_major"),
        Index("ix_station_district", "district"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(30), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    river_name: Mapped[str] = mapped_column(String(120), nullable=False, default="Demo River")
    district: Mapped[str] = mapped_column(String(120), nullable=False, default="Demo District")
    catchment_area_km2: Mapped[float] = mapped_column(Float, nullable=False, default=12.0)
    alert_stage_m: Mapped[float] = mapped_column(Float, nullable=False, default=3.0)
    flood_stage_m: Mapped[float] = mapped_column(Float, nullable=False, default=4.5)
    major_flood_stage_m: Mapped[float] = mapped_column(Float, nullable=False, default=5.5)
    historical_crest_m: Mapped[float] = mapped_column(Float, nullable=False, default=6.2)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="ACTIVE", index=True)
    sensor_type: Mapped[str] = mapped_column(String(60), nullable=False, default="Radar water-level + tipping bucket")
    installed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_updated: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), default=utcnow, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), default=utcnow
    )

    readings: Mapped[list["SensorReading"]] = relationship(
        back_populates="station", cascade="all, delete-orphan", passive_deletes=True
    )
    predictions: Mapped[list["FloodPrediction"]] = relationship(back_populates="station")


class SensorReading(Base):
    __tablename__ = "sensor_readings"
    __table_args__ = (
        CheckConstraint("water_level_m >= 0", name="ck_reading_water_level"),
        CheckConstraint("rainfall_mm >= 0", name="ck_reading_rainfall"),
        CheckConstraint("soil_moisture_pct BETWEEN 0 AND 100", name="ck_reading_soil"),
        Index("ix_reading_station_time", "station_id", "recorded_at"),
        Index("ix_reading_recorded_at", "recorded_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    station_id: Mapped[int] = mapped_column(
        ForeignKey("monitoring_stations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    water_level_m: Mapped[float] = mapped_column(Float, nullable=False)
    discharge_m3s: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    rate_of_rise_m_hr: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    rainfall_mm: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    rainfall_intensity_mm_hr: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    soil_moisture_pct: Mapped[float] = mapped_column(Float, nullable=False, default=50.0)
    temperature_c: Mapped[float | None] = mapped_column(Float, nullable=True)
    source: Mapped[str] = mapped_column(String(20), nullable=False, default="SIMULATED", index=True)
    source_detail: Mapped[str | None] = mapped_column(String(160), nullable=True)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), default=utcnow
    )

    station: Mapped["MonitoringStation"] = relationship(back_populates="readings")


class RainfallRecord(Base):
    __tablename__ = "rainfall_records"
    __table_args__ = (Index("ix_rainfall_station_time", "station_id", "recorded_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    station_id: Mapped[int | None] = mapped_column(
        ForeignKey("monitoring_stations.id", ondelete="SET NULL"), nullable=True
    )
    rainfall_mm: Mapped[float] = mapped_column(Float, nullable=False)
    duration_hours: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    intensity_mm_hr: Mapped[float] = mapped_column(Float, nullable=False)
    source: Mapped[str] = mapped_column(String(20), nullable=False, default="SIMULATED")
    source_detail: Mapped[str | None] = mapped_column(Text, nullable=True)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)


from app.models.prediction import FloodPrediction  # noqa: E402  (resolves relationship)
