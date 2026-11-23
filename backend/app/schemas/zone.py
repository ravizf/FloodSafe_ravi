from datetime import datetime

from pydantic import BaseModel, Field, field_validator

from app.core.constants import RISK_LEVELS
from app.schemas.common import ORMModel


class ZoneBase(BaseModel):
    code: str = Field(min_length=2, max_length=30)
    name: str = Field(min_length=2, max_length=140)
    description: str | None = None
    risk_level: str = "LOW"
    risk_score: float = Field(default=0.0, ge=0, le=100)
    population: int = Field(default=0, ge=0)
    area_km2: float = Field(default=1.0, gt=0)
    centroid_lat: float = Field(ge=-90, le=90)
    centroid_lon: float = Field(ge=-180, le=180)
    geometry_geojson: dict
    elevation_m: float = Field(default=250.0, ge=0, le=9000)
    drainage_capacity_index: float = Field(default=60.0, ge=0, le=100)
    land_use: str = "Mixed urban"
    data_source: str = "SIMULATED"

    @field_validator("risk_level")
    @classmethod
    def validate_risk(cls, value: str) -> str:
        value = value.upper()
        if value not in RISK_LEVELS:
            raise ValueError(f"risk_level must be one of {', '.join(RISK_LEVELS)}")
        return value


class ZoneCreate(ZoneBase):
    pass


class ZoneUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=140)
    description: str | None = Field(default=None, max_length=2000)
    risk_level: str | None = None
    risk_score: float | None = Field(default=None, ge=0, le=100)
    population: int | None = Field(default=None, ge=0, le=100_000_000)
    geometry_geojson: dict | None = None

    @field_validator("risk_level")
    @classmethod
    def validate_risk(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.upper()
        if value not in RISK_LEVELS:
            raise ValueError(f"risk_level must be one of {', '.join(RISK_LEVELS)}")
        return value


class ZoneOut(ORMModel):
    id: int
    code: str
    name: str
    description: str | None
    risk_level: str
    risk_score: float
    population: int
    area_km2: float
    centroid_lat: float
    centroid_lon: float
    geometry_geojson: dict
    elevation_m: float
    drainage_capacity_index: float
    land_use: str
    data_source: str
    updated_at: datetime
