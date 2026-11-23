from datetime import datetime

from pydantic import BaseModel, Field, field_validator, model_validator

from app.core.constants import (
    INCIDENT_STATUS,
    RISK_LEVELS,
    ROUTE_STATUS,
    SEVERITIES,
    SHELTER_STATUS,
    UNIT_STATUS,
)
from app.schemas.common import ORMModel


class ShelterBase(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    address: str = Field(min_length=2, max_length=220)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    capacity: int = Field(ge=0, le=100000)
    occupied: int = Field(default=0, ge=0, le=100000)
    has_medical: bool = False
    has_generator: bool = False
    is_accessible: bool = True
    status: str = "OPEN"
    notes: str | None = None

    @model_validator(mode="after")
    def validate_capacity(self):
        if self.occupied > self.capacity:
            raise ValueError("occupied cannot exceed capacity")
        if self.status not in ("OPEN", "FULL", "CLOSED"):
            raise ValueError("status must be OPEN, FULL or CLOSED")
        return self


class ShelterCreate(ShelterBase):
    pass


class ShelterUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=140)
    address: str | None = Field(default=None, min_length=2, max_length=220)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    capacity: int | None = Field(default=None, ge=0, le=100000)
    occupied: int | None = Field(default=None, ge=0, le=100000)
    has_medical: bool | None = None
    has_generator: bool | None = None
    is_accessible: bool | None = None
    status: str | None = None
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("status")
    @classmethod
    def validate_status(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.upper()
        if value not in SHELTER_STATUS:
            raise ValueError(f"status must be one of {', '.join(SHELTER_STATUS)}")
        return value

    @model_validator(mode="after")
    def validate_capacity(self):
        if self.capacity is not None and self.occupied is not None and self.occupied > self.capacity:
            raise ValueError("occupied cannot exceed capacity")
        return self


class ShelterOut(ORMModel):
    id: int
    name: str
    address: str
    latitude: float
    longitude: float
    capacity: int
    occupied: int
    available_capacity: int
    has_medical: bool
    has_generator: bool
    is_accessible: bool
    status: str
    notes: str | None
    updated_at: datetime


class UnitBase(BaseModel):
    unit_code: str = Field(min_length=2, max_length=30)
    unit_type: str = Field(min_length=2, max_length=60)
    status: str = "AVAILABLE"
    assigned_zone_id: int | None = None
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    personnel_count: int = Field(default=4, ge=0, le=500)
    contact_channel: str = Field(default="DEMO radio net", max_length=60)

    @field_validator("status")
    @classmethod
    def validate_status(cls, value: str) -> str:
        value = value.upper()
        if value not in ("AVAILABLE", "ASSIGNED", "EN_ROUTE", "OFFLINE"):
            raise ValueError("invalid response unit status")
        return value


class UnitCreate(UnitBase):
    pass


class UnitUpdate(BaseModel):
    unit_type: str | None = Field(default=None, min_length=2, max_length=60)
    status: str | None = None
    assigned_zone_id: int | None = None
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    personnel_count: int | None = Field(default=None, ge=0, le=500)
    contact_channel: str | None = Field(default=None, max_length=60)

    @field_validator("status")
    @classmethod
    def validate_status(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.upper()
        if value not in UNIT_STATUS:
            raise ValueError(f"status must be one of {', '.join(UNIT_STATUS)}")
        return value


class UnitOut(ORMModel):
    id: int
    unit_code: str
    unit_type: str
    status: str
    assigned_zone_id: int | None
    assigned_zone_name: str | None = None
    latitude: float
    longitude: float
    personnel_count: int
    contact_channel: str
    updated_at: datetime


class RouteBase(BaseModel):
    route_name: str = Field(min_length=2, max_length=140)
    start_point: str = Field(min_length=2, max_length=160)
    end_point: str = Field(min_length=2, max_length=160)
    start_lat: float = Field(ge=-90, le=90)
    start_lon: float = Field(ge=-180, le=180)
    end_lat: float = Field(ge=-90, le=90)
    end_lon: float = Field(ge=-180, le=180)
    distance_km: float = Field(gt=0, le=1000)
    status: str = "OPEN"
    risk_level: str = "LOW"
    geometry_geojson: dict | None = None
    notes: str | None = None

    @field_validator("risk_level")
    @classmethod
    def validate_risk(cls, value: str) -> str:
        value = value.upper()
        if value not in RISK_LEVELS:
            raise ValueError("invalid risk level")
        return value

    @field_validator("status")
    @classmethod
    def validate_status(cls, value: str) -> str:
        value = value.upper()
        if value not in ("OPEN", "RESTRICTED", "BLOCKED"):
            raise ValueError("invalid route status")
        return value


class RouteCreate(RouteBase):
    pass


class RouteUpdate(BaseModel):
    route_name: str | None = Field(default=None, min_length=2, max_length=140)
    start_point: str | None = Field(default=None, min_length=2, max_length=160)
    end_point: str | None = Field(default=None, min_length=2, max_length=160)
    start_lat: float | None = Field(default=None, ge=-90, le=90)
    start_lon: float | None = Field(default=None, ge=-180, le=180)
    end_lat: float | None = Field(default=None, ge=-90, le=90)
    end_lon: float | None = Field(default=None, ge=-180, le=180)
    distance_km: float | None = Field(default=None, gt=0, le=1000)
    status: str | None = None
    risk_level: str | None = None
    geometry_geojson: dict | None = None
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("risk_level")
    @classmethod
    def validate_risk(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.upper()
        if value not in RISK_LEVELS:
            raise ValueError(f"risk_level must be one of {', '.join(RISK_LEVELS)}")
        return value

    @field_validator("status")
    @classmethod
    def validate_status(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.upper()
        if value not in ROUTE_STATUS:
            raise ValueError(f"status must be one of {', '.join(ROUTE_STATUS)}")
        return value


class RouteOut(ORMModel):
    id: int
    route_name: str
    start_point: str
    end_point: str
    start_lat: float
    start_lon: float
    end_lat: float
    end_lon: float
    distance_km: float
    status: str
    risk_level: str
    geometry_geojson: dict
    notes: str | None
    updated_at: datetime


DEFAULT_CHECKLIST = [
    {"key": "shelter_capacity", "label": "Verify shelter capacity", "done": False},
    {"key": "evacuation_routes", "label": "Inspect evacuation routes", "done": False},
    {"key": "monitoring_stations", "label": "Check monitoring stations", "done": False},
    {"key": "response_teams", "label": "Prepare response teams", "done": False},
    {"key": "advisories", "label": "Publish advisories", "done": False},
]


class IncidentCreate(BaseModel):
    title: str = Field(min_length=3, max_length=160)
    incident_type: str = Field(default="FLOOD", max_length=60)
    zone_id: int | None = None
    severity: str = "MODERATE"
    status: str = "OPEN"
    description: str | None = None
    checklist: list[dict] | None = None
    assigned_to: str | None = Field(default=None, max_length=120)

    @field_validator("severity")
    @classmethod
    def validate_severity(cls, value: str) -> str:
        value = value.upper()
        if value not in SEVERITIES:
            raise ValueError("invalid severity")
        return value

    @field_validator("status")
    @classmethod
    def validate_status(cls, value: str) -> str:
        value = value.upper()
        if value not in INCIDENT_STATUS:
            raise ValueError(f"status must be one of {', '.join(INCIDENT_STATUS)}")
        return value


class IncidentUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=160)
    incident_type: str | None = Field(default=None, min_length=2, max_length=60)
    zone_id: int | None = None
    severity: str | None = None
    status: str | None = None
    description: str | None = Field(default=None, max_length=4000)
    checklist: list[dict] | None = None
    assigned_to: str | None = Field(default=None, max_length=120)

    @field_validator("severity")
    @classmethod
    def validate_severity(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.upper()
        if value not in SEVERITIES:
            raise ValueError(f"severity must be one of {', '.join(SEVERITIES)}")
        return value

    @field_validator("status")
    @classmethod
    def validate_status(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.upper()
        if value not in INCIDENT_STATUS:
            raise ValueError(f"status must be one of {', '.join(INCIDENT_STATUS)}")
        return value


class IncidentOut(ORMModel):
    id: int
    title: str
    incident_type: str
    zone_id: int | None
    zone_name: str | None = None
    severity: str
    status: str
    description: str | None
    checklist: list
    assigned_to: str | None
    created_at: datetime
    updated_at: datetime
