from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.session import Base
from app.models.user import utcnow


class EmergencyAdvisory(Base):
    __tablename__ = "emergency_advisories"
    __table_args__ = (
        CheckConstraint(
            "severity IN ('MINOR','MODERATE','SEVERE','EXTREME')", name="ck_advisory_severity"
        ),
        CheckConstraint(
            "status IN ('DRAFT','ACTIVE','ACKNOWLEDGED','EXPIRED')", name="ck_advisory_status"
        ),
        Index("ix_advisory_issued_at", "issued_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    identifier: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)
    zone_id: Mapped[int | None] = mapped_column(
        ForeignKey("flood_zones.id", ondelete="SET NULL"), nullable=True
    )
    severity: Mapped[str] = mapped_column(String(20), nullable=False)
    headline: Mapped[str] = mapped_column(String(220), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    instruction: Mapped[str] = mapped_column(Text, nullable=False)
    headline_hi: Mapped[str | None] = mapped_column(String(260), nullable=True)
    description_hi: Mapped[str | None] = mapped_column(Text, nullable=True)
    instruction_hi: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="ACTIVE")
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    issued_by: Mapped[str | None] = mapped_column(String(120), nullable=True)
    issued_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), default=utcnow, index=True
    )
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    acknowledged_by: Mapped[str | None] = mapped_column(String(120), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), default=utcnow
    )

    zone = relationship("FloodZone")
