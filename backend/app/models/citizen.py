from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, Float, ForeignKey, Index, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.session import Base
from app.models.user import utcnow


class CitizenReport(Base):
    __tablename__ = "citizen_reports"
    __table_args__ = (
        CheckConstraint("status IN ('UNVERIFIED','VERIFIED','REJECTED')", name="ck_report_status"),
        CheckConstraint("water_depth_cm >= 0", name="ck_report_depth"),
        Index("ix_report_status", "status"),
        Index("ix_report_created_at", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    reporter_alias: Mapped[str] = mapped_column(String(80), nullable=False, default="Anonymous citizen")
    location_text: Mapped[str] = mapped_column(String(220), nullable=False)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    water_depth_cm: Mapped[float] = mapped_column(Float, nullable=False, default=0)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    zone_id: Mapped[int | None] = mapped_column(
        ForeignKey("flood_zones.id", ondelete="SET NULL"), nullable=True
    )
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="UNVERIFIED", index=True)
    reviewed_by: Mapped[str | None] = mapped_column(String(120), nullable=True)
    review_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), default=utcnow
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    zone = relationship("FloodZone")
