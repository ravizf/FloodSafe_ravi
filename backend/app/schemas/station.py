from datetime import datetime

from pydantic import BaseModel, Field, field_validator

from app.core.constants import SENSOR_SOURCES, STATION_STATUS
from app.schemas.common import ORMModel


class StationBase(BaseModel):
    code: str = Field(min_length=2, max_length=30, pattern=r"^[A-Za-z0-9_-]+$")
    name: str = Field(min_length=2, max_length=120)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    river_name: str = Field(default="Demo River", max_length=120)
    district: str = Field(default="Demo District", max_length=120)
    catchment_area_km2: float = Field(default=12.0, gt=0, le=100000)
    alert_stage_m: float = Field(default=3.0, ge=0, le=100)
    flood_stage_m: float = Field(default=4.5, ge=0, le=100)
    major_flood_stage_m: float = Field(default=5.5, ge=0, le=100)
    historical_crest_m: float = Field(default=6.2, ge=0, le=100)
    status: str = "ACTIVE"
    sensor_type: str = Field(default="Radar water-level + tipping bucket", max_length=60)

    @field_validator("status")
    @classmethod
    def validate_status(cls, value: str) -> str:
        value = value.upper()
        if value not in STATION_STATUS:
            raise ValueError(f"status must be one of {', '.join(STATION_STATUS)}")
        return value

    @field_validator("code")
    @classmethod
    def normalize_code(cls, value: str) -> str:
        return value.upper()

    @field_validator("major_flood_stage_m")
    @classmethod
    def validate_stages(cls, value: float, info):
        flood = info.data.get("flood_stage_m", 4.5)
        if value < flood:
            raise ValueError("major_flood_stage_m must be greater than or equal to flood_stage_m")
        return value

    @field_validator("flood_stage_m")
    @classmethod
    def validate_alert_stage(cls, value: float, info):
        alert = info.data.get("alert_stage_m", 3.0)
        if value < alert:
            raise ValueError("flood_stage_m must be greater than or equal to alert_stage_m")
        return value


class StationCreate(StationBase):
    pass


class StationUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    river_name: str | None = Field(default=None, max_length=120)
    district: str | None = Field(default=None, max_length=120)
    catchment_area_km2: float | None = Field(default=None, gt=0, le=100000)
    alert_stage_m: float | None = Field(default=None, ge=0, le=100)
    flood_stage_m: float | None = Field(default=None, ge=0, le=100)
    major_flood_stage_m: float | None = Field(default=None, ge=0, le=100)
    historical_crest_m: float | None = Field(default=None, ge=0, le=100)
    status: str | None = None
    sensor_type: str | None = Field(default=None, max_length=60)

    @field_validator("status")
    @classmethod
    def validate_status(cls, value: str | None) -> str | None:
        if value is None:
            return value
        value = value.upper()
        if value not in STATION_STATUS:
            raise ValueError(f"status must be one of {', '.join(STATION_STATUS)}")
        return value


class StationOut(ORMModel):
    id: int
    code: str
    name: str
    latitude: float
    longitude: float
    river_name: str
    district: str
    catchment_area_km2: float
    alert_stage_m: float
    flood_stage_m: float
    major_flood_stage_m: float
    historical_crest_m: float
    status: str
    sensor_type: str
    last_updated: datetime
    created_at: datetime
    latest_water_level_m: float | None = None
    latest_rainfall_mm: float | None = None
    latest_rate_of_rise_m_hr: float | None = None
    latest_soil_moisture_pct: float | None = None
    latest_reading_at: datetime | None = None


class ReadingCreate(BaseModel):
    station_id: int | None = None
    water_level_m: float = Field(ge=0, le=50)
    discharge_m3s: float = Field(default=0.0, ge=0, le=100000)
    rate_of_rise_m_hr: float = Field(default=0.0, ge=-10, le=10)
    rainfall_mm: float = Field(default=0.0, ge=0, le=1000)
    rainfall_intensity_mm_hr: float = Field(default=0.0, ge=0, le=500)
    soil_moisture_pct: float = Field(default=50.0, ge=0, le=100)
    temperature_c: float | None = Field(default=None, ge=-50, le=60)
    source: str = "MANUAL"
    source_detail: str | None = Field(default=None, max_length=160)
    recorded_at: datetime | None = None

    @field_validator("source")
    @classmethod
    def validate_source(cls, value: str) -> str:
        value = value.upper()
        if value not in SENSOR_SOURCES:
            raise ValueError(f"source must be one of {', '.join(SENSOR_SOURCES)}")
        return value


class ReadingOut(ORMModel):
    id: int
    station_id: int
    station_name: str | None = None
    station_code: str | None = None
    water_level_m: float
    discharge_m3s: float
    rate_of_rise_m_hr: float
    rainfall_mm: float
    rainfall_intensity_mm_hr: float
    soil_moisture_pct: float
    temperature_c: float | None
    source: str
    source_detail: str | None
    recorded_at: datetime
    created_at: datetime


class RainfallOut(ORMModel):
    id: int
    station_id: int | None
    rainfall_mm: float
    duration_hours: float
    intensity_mm_hr: float
    source: str
    source_detail: str | None
    recorded_at: datetime
