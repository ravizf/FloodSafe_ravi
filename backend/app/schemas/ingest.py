from datetime import datetime

from pydantic import BaseModel, Field, field_validator, model_validator


class ReadingIngest(BaseModel):
    station_id: int | None = Field(default=None, ge=1)
    station_code: str | None = Field(default=None, min_length=1, max_length=30)
    water_level_m: float = Field(ge=0, le=50)
    discharge_m3s: float = Field(default=0.0, ge=0, le=100000)
    rate_of_rise_m_hr: float = Field(default=0.0, ge=-10, le=10)
    rainfall_mm: float = Field(default=0.0, ge=0, le=500)
    rainfall_intensity_mm_hr: float = Field(default=0.0, ge=0, le=1000)
    soil_moisture_pct: float = Field(default=50.0, ge=0, le=100)
    temperature_c: float | None = Field(default=None, ge=-60, le=60)
    recorded_at: datetime
    source_detail: str = Field(default="Authenticated IoT ingestion", max_length=160)
    external_id: str | None = Field(default=None, max_length=120)

    @model_validator(mode="after")
    def _require_station(self) -> "ReadingIngest":
        if not self.station_id and not self.station_code:
            raise ValueError("station_id or station_code is required")
        return self

    @field_validator("recorded_at")
    @classmethod
    def _require_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None:
            raise ValueError("recorded_at must include a timezone offset")
        return value


class ReadingBatch(BaseModel):
    readings: list[ReadingIngest] = Field(min_length=1, max_length=500)
    sender: str = Field(default="unspecified-device", max_length=120)


class IngestResult(BaseModel):
    received: int
    accepted: int
    duplicates: int
    rejected: int
    results: list[dict]
    provenance: str = "IMPORTED"
    note: str
