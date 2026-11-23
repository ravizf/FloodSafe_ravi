from datetime import datetime

from pydantic import BaseModel, Field

from app.schemas.common import ORMModel


class CitizenReportCreate(BaseModel):
    reporter_alias: str = Field(default="Anonymous citizen", max_length=80)
    location_text: str = Field(min_length=3, max_length=220)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    water_depth_cm: float = Field(default=0, ge=0, le=1000)
    description: str = Field(min_length=10, max_length=2000)
    zone_id: int | None = None


class CitizenReportOut(ORMModel):
    id: int
    reporter_alias: str
    location_text: str
    latitude: float
    longitude: float
    water_depth_cm: float
    description: str
    zone_id: int | None
    zone_name: str | None = None
    status: str
    reviewed_by: str | None
    review_note: str | None
    created_at: datetime
    reviewed_at: datetime | None


class CitizenReportReview(BaseModel):
    status: str = Field(pattern="^(VERIFIED|REJECTED)$")
    review_note: str | None = Field(default=None, max_length=500)
