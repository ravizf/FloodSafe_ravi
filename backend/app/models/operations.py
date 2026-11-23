from datetime import datetime

from sqlalchemy import (
    JSON,
    Boolean,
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


class Shelter(Base):
    __tablename__ = "shelters"
    __table_args__ = (
        CheckConstraint("capacity >= 0", name="ck_shelter_capacity"),
        CheckConstraint("occupied >= 0", name="ck_shelter_occupied"),
        CheckConstraint("occupied <= capacity", name="ck_shelter_occupied_capacity"),
        CheckConstraint("status IN ('OPEN','FULL','CLOSED')", name="ck_shelter_status"),
        Index("ix_shelter_status", "status"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(140), nullable=False)
    address: Mapped[str] = mapped_column(String(220), nullable=False)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    capacity: Mapped[int] = mapped_column(Integer, nullable=False)
    occupied: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    has_medical: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    has_generator: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_accessible: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="OPEN")
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), default=utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), default=utcnow, onupdate=utcnow
    )

    @property
    def available_capacity(self) -> int:
        return max(self.capacity - self.occupied, 0)


class ResponseUnit(Base):
    __tablename__ = "response_units"
    __table_args__ = (
        CheckConstraint(
            "status IN ('AVAILABLE','ASSIGNED','EN_ROUTE','OFFLINE')", name="ck_unit_status"
        ),
        CheckConstraint("personnel_count >= 0", name="ck_unit_personnel"),
        Index("ix_unit_status", "status"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    unit_code: Mapped[str] = mapped_column(String(30), unique=True, nullable=False)
    unit_type: Mapped[str] = mapped_column(String(60), nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="AVAILABLE")
    assigned_zone_id: Mapped[int | None] = mapped_column(
        ForeignKey("flood_zones.id", ondelete="SET NULL"), nullable=True
    )
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    personnel_count: Mapped[int] = mapped_column(Integer, nullable=False, default=4)
    contact_channel: Mapped[str] = mapped_column(String(60), nullable=False, default="DEMO radio net")
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), default=utcnow, onupdate=utcnow
    )

    assigned_zone = relationship("FloodZone")


class EvacuationRoute(Base):
    __tablename__ = "evacuation_routes"
    __table_args__ = (
        CheckConstraint("status IN ('OPEN','RESTRICTED','BLOCKED')", name="ck_route_status"),
        CheckConstraint("risk_level IN ('LOW','MODERATE','HIGH','CRITICAL')", name="ck_route_risk"),
        CheckConstraint("distance_km > 0", name="ck_route_distance"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    route_name: Mapped[str] = mapped_column(String(140), nullable=False)
    start_point: Mapped[str] = mapped_column(String(160), nullable=False)
    end_point: Mapped[str] = mapped_column(String(160), nullable=False)
    start_lat: Mapped[float] = mapped_column(Float, nullable=False)
    start_lon: Mapped[float] = mapped_column(Float, nullable=False)
    end_lat: Mapped[float] = mapped_column(Float, nullable=False)
    end_lon: Mapped[float] = mapped_column(Float, nullable=False)
    distance_km: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="OPEN")
    risk_level: Mapped[str] = mapped_column(String(20), nullable=False, default="LOW")
    geometry_geojson: Mapped[dict] = mapped_column(JSON, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), default=utcnow, onupdate=utcnow
    )


class Incident(Base):
    __tablename__ = "incidents"
    __table_args__ = (
        CheckConstraint(
            "severity IN ('MINOR','MODERATE','SEVERE','EXTREME')", name="ck_incident_severity"
        ),
        CheckConstraint(
            "status IN ('OPEN','IN_PROGRESS','RESOLVED')", name="ck_incident_status"
        ),
        Index("ix_incident_status", "status"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    incident_type: Mapped[str] = mapped_column(String(60), nullable=False, default="FLOOD")
    zone_id: Mapped[int | None] = mapped_column(
        ForeignKey("flood_zones.id", ondelete="SET NULL"), nullable=True
    )
    severity: Mapped[str] = mapped_column(String(20), nullable=False, default="MODERATE")
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="OPEN")
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    checklist: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    assigned_to: Mapped[str | None] = mapped_column(String(120), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), default=utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), default=utcnow, onupdate=utcnow
    )

    zone = relationship("FloodZone")
