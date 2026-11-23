from datetime import datetime

from sqlalchemy import JSON, CheckConstraint, DateTime, Float, Index, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.database.session import Base
from app.models.user import utcnow


class FloodZone(Base):
    __tablename__ = "flood_zones"
    __table_args__ = (
        CheckConstraint("risk_level IN ('LOW','MODERATE','HIGH','CRITICAL')", name="ck_zone_risk"),
        CheckConstraint("risk_score BETWEEN 0 AND 100", name="ck_zone_score"),
        CheckConstraint("population >= 0", name="ck_zone_population"),
        CheckConstraint("area_km2 > 0", name="ck_zone_area"),
        Index("ix_zone_risk_level", "risk_level"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(30), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(140), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    risk_level: Mapped[str] = mapped_column(String(20), nullable=False, default="LOW", index=True)
    risk_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    population: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    area_km2: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    centroid_lat: Mapped[float] = mapped_column(Float, nullable=False)
    centroid_lon: Mapped[float] = mapped_column(Float, nullable=False)
    # GeoJSON geometry. PostGIS geometry column is added by migration 0002 when
    # the PostGIS extension is available; this JSONB/JSON field is the portable
    # application representation used by the API in both modes.
    geometry_geojson: Mapped[dict] = mapped_column(JSON, nullable=False)
    elevation_m: Mapped[float] = mapped_column(Float, nullable=False, default=250.0)
    drainage_capacity_index: Mapped[float] = mapped_column(Float, nullable=False, default=60.0)
    land_use: Mapped[str] = mapped_column(String(80), nullable=False, default="Mixed urban")
    data_source: Mapped[str] = mapped_column(String(40), nullable=False, default="SIMULATED")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), default=utcnow, onupdate=utcnow
    )
