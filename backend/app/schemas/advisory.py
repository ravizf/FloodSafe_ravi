from datetime import datetime

from pydantic import BaseModel, Field, field_validator

from app.core.constants import SEVERITIES
from app.schemas.common import ORMModel


class AdvisoryCreate(BaseModel):
    zone_id: int | None = None
    severity: str = "MODERATE"
    headline: str = Field(min_length=4, max_length=220)
    description: str = Field(min_length=10)
    instruction: str = Field(min_length=10)
    headline_hi: str | None = Field(default=None, max_length=260)
    description_hi: str | None = None
    instruction_hi: str | None = None
    expires_at: datetime | None = None
    status: str = "ACTIVE"
    is_demo: bool = True

    @field_validator("severity")
    @classmethod
    def validate_severity(cls, value: str) -> str:
        value = value.upper()
        if value not in SEVERITIES:
            raise ValueError(f"severity must be one of {', '.join(SEVERITIES)}")
        return value

    @field_validator("status")
    @classmethod
    def validate_status(cls, value: str) -> str:
        value = value.upper()
        if value not in ("DRAFT", "ACTIVE"):
            raise ValueError("new advisories must be DRAFT or ACTIVE")
        return value


class AdvisoryOut(ORMModel):
    id: int
    identifier: str
    zone_id: int | None
    zone_name: str | None = None
    severity: str
    headline: str
    description: str
    instruction: str
    headline_hi: str | None
    description_hi: str | None
    instruction_hi: str | None
    status: str
    is_demo: bool
    issued_by: str | None
    issued_at: datetime
    expires_at: datetime | None
    acknowledged_at: datetime | None
    acknowledged_by: str | None
    created_at: datetime


class AcknowledgeRequest(BaseModel):
    note: str | None = Field(default=None, max_length=500)
