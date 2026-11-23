from datetime import datetime

from sqlalchemy import JSON, CheckConstraint, DateTime, Float, ForeignKey, Index, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.session import Base
from app.models.user import utcnow


class FloodPrediction(Base):
    __tablename__ = "flood_predictions"
    __table_args__ = (
        CheckConstraint("risk_score BETWEEN 0 AND 100", name="ck_prediction_score"),
        Index("ix_prediction_created_at", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    station_id: Mapped[int | None] = mapped_column(
        ForeignKey("monitoring_stations.id", ondelete="SET NULL"), nullable=True
    )
    inputs: Mapped[dict] = mapped_column(JSON, nullable=False)
    risk_score: Mapped[float] = mapped_column(Float, nullable=False)
    risk_category: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    factors: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    affected_zones: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    actions: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    engine: Mapped[str] = mapped_column(String(60), nullable=False, default="explainable-weighted-v1")
    data_provenance: Mapped[str] = mapped_column(String(40), nullable=False, default="SCENARIO")
    created_by: Mapped[str | None] = mapped_column(String(120), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), default=utcnow
    )

    station = relationship("MonitoringStation", back_populates="predictions")


class SimulationRun(Base):
    __tablename__ = "simulation_runs"
    __table_args__ = (Index("ix_simulation_created_at", "created_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    scenario_name: Mapped[str] = mapped_column(String(160), nullable=False)
    inputs: Mapped[dict] = mapped_column(JSON, nullable=False)
    risk_score: Mapped[float] = mapped_column(Float, nullable=False)
    risk_category: Mapped[str] = mapped_column(String(20), nullable=False)
    factors: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    affected_zones: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    actions: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    timeline: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    peak_water_level_m: Mapped[float] = mapped_column(Float, nullable=False, default=0)
    runoff_volume_m3: Mapped[float] = mapped_column(Float, nullable=False, default=0)
    engine: Mapped[str] = mapped_column(String(60), nullable=False, default="scenario-hydrology-v1")
    data_provenance: Mapped[str] = mapped_column(String(40), nullable=False, default="SCENARIO")
    created_by: Mapped[str | None] = mapped_column(String(120), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), default=utcnow
    )
