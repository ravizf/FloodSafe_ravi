"""Ingestion receipts and data-source run telemetry.

``IngestReceipt`` provides idempotent IoT ingestion without adding a unique
constraint to the existing ``sensor_readings`` table (which could fail on
historic duplicates). A deterministic dedup hash makes retries safe.
"""

from datetime import datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.database.session import Base
from app.models.user import utcnow


class IngestReceipt(Base):
    __tablename__ = "ingest_receipts"
    __table_args__ = (
        Index("ix_ingest_station_time", "station_id", "recorded_at"),
        Index("ix_ingest_created_at", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    station_id: Mapped[int | None] = mapped_column(
        ForeignKey("monitoring_stations.id", ondelete="SET NULL"), nullable=True
    )
    dedup_key: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    source: Mapped[str] = mapped_column(String(20), nullable=False, default="IMPORTED")
    source_detail: Mapped[str | None] = mapped_column(String(160), nullable=True)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    accepted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    rejection_reason: Mapped[str | None] = mapped_column(String(160), nullable=True)
    reading_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), default=utcnow, index=True
    )


class DataSourceRun(Base):
    __tablename__ = "data_source_runs"
    __table_args__ = (
        Index("ix_source_run_source_time", "source_id", "started_at"),
        Index("ix_source_run_started_at", "started_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    source_id: Mapped[str] = mapped_column(String(60), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="UNKNOWN")
    provenance: Mapped[str] = mapped_column(String(40), nullable=False, default="UNKNOWN")
    records_created: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    detail: Mapped[str | None] = mapped_column(Text, nullable=True)
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), default=utcnow, index=True
    )
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
