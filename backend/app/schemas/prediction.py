from datetime import datetime

from pydantic import BaseModel, Field, field_validator

from app.schemas.common import ORMModel


class RiskInput(BaseModel):
    """Inputs for the transparent, explainable baseline risk model."""

    station_id: int | None = None
    rainfall_intensity_mm_hr: float = Field(default=20, ge=0, le=500)
    rainfall_duration_hours: float = Field(default=3, ge=0, le=168)
    water_level_m: float = Field(default=2.5, ge=0, le=50)
    rate_of_rise_m_hr: float = Field(default=0.1, ge=-10, le=10)
    soil_saturation_pct: float = Field(default=55, ge=0, le=100)
    elevation_m: float = Field(default=250, ge=0, le=9000)
    drainage_capacity_index: float = Field(default=60, ge=0, le=100)
    land_use_runoff_coefficient: float = Field(default=0.55, ge=0.05, le=0.95)
    alert_stage_m: float = Field(default=3.0, ge=0, le=100)
    flood_stage_m: float = Field(default=4.5, ge=0, le=100)
    major_flood_stage_m: float = Field(default=5.5, ge=0, le=100)

    @field_validator("major_flood_stage_m")
    @classmethod
    def validate_stages(cls, value: float, info):
        flood = info.data.get("flood_stage_m", 4.5)
        if value < flood:
            raise ValueError("major_flood_stage_m must be >= flood_stage_m")
        return value

    @field_validator("flood_stage_m")
    @classmethod
    def validate_alert_stage(cls, value: float, info):
        alert = info.data.get("alert_stage_m", 3.0)
        if value < alert:
            raise ValueError("flood_stage_m must be >= alert_stage_m")
        return value


class RiskFactor(BaseModel):
    key: str
    label: str
    raw_value: float
    unit: str
    normalized: float
    weight: float
    contribution: float
    description: str


class AffectedZone(BaseModel):
    id: int
    code: str
    name: str
    risk_level: str
    risk_score: float
    population: int
    distance_km: float | None = None


class PredictionResult(BaseModel):
    risk_score: float
    risk_category: str
    risk_color: str
    factors: list[RiskFactor]
    affected_zones: list[AffectedZone]
    actions: list[str]
    engine: str
    data_provenance: str
    disclaimer: str
    inputs: dict
    model: dict | None = None
    created_at: datetime | None = None
    prediction_id: int | None = None


class PredictionOut(ORMModel):
    id: int
    station_id: int | None
    inputs: dict
    risk_score: float
    risk_category: str
    factors: list
    affected_zones: list
    actions: list
    engine: str
    data_provenance: str
    created_by: str | None
    created_at: datetime


class SimulationInput(BaseModel):
    scenario_name: str = Field(default="Unnamed scenario", min_length=2, max_length=160)
    rainfall_rate_mm_hr: float = Field(default=65, ge=0, le=500)
    storm_duration_hours: float = Field(default=6, ge=0, le=72)
    dam_discharge_m3s: float = Field(default=120, ge=0, le=100000)
    tidal_surge_m: float = Field(default=0.2, ge=0, le=10)
    soil_saturation_pct: float = Field(default=70, ge=0, le=100)
    base_water_level_m: float = Field(default=2.2, ge=0, le=50)
    flood_stage_m: float = Field(default=4.5, ge=0, le=100)
    catchment_area_km2: float = Field(default=45, gt=0, le=100000)
    drainage_capacity_index: float = Field(default=55, ge=0, le=100)
    land_use_runoff_coefficient: float = Field(default=0.6, ge=0.05, le=0.95)
    elevation_m: float = Field(default=245, ge=0, le=9000)


class TimelinePoint(BaseModel):
    hour: int
    water_level_m: float
    rainfall_mm_hr: float
    risk_score: float
    risk_category: str
    phase: str


class SimulationResult(PredictionResult):
    timeline: list[TimelinePoint]
    peak_water_level_m: float
    runoff_volume_m3: float
    simulation_id: int | None = None
    scenario_name: str
    caution: str


class SimulationOut(ORMModel):
    id: int
    scenario_name: str
    inputs: dict
    risk_score: float
    risk_category: str
    factors: list
    affected_zones: list
    actions: list
    timeline: list
    peak_water_level_m: float
    runoff_volume_m3: float
    engine: str
    data_provenance: str
    created_by: str | None
    created_at: datetime


class MethodologyOut(BaseModel):
    name: str
    version: str
    type: str
    weights: dict
    thresholds: dict
    normalization: dict
    limitations: list[str]
    ml_status: str
