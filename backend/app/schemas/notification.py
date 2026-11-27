from datetime import datetime

from pydantic import BaseModel, Field, field_validator

from app.schemas.common import ORMModel


class NotificationCreate(BaseModel):
    alert_ref: str = Field(min_length=3, max_length=80)
    channel: str = Field(pattern="^(EMAIL|SMS|email|sms)$")
    recipient: str = Field(min_length=3, max_length=320)
    subject: str = Field(min_length=3, max_length=260)
    body: str = Field(min_length=3, max_length=5000)
    advisory_id: int | None = None
    idempotency_key: str | None = Field(default=None, max_length=128)
    payload: dict = Field(default_factory=dict)
    send_now: bool = True
    confirm_live_send: bool = False

    @field_validator("channel")
    @classmethod
    def _normalise_channel(cls, value: str) -> str:
        return value.upper()


class DeliveryOut(ORMModel):
    id: int
    attempt: int
    status: str
    provider: str
    detail: str | None
    created_at: datetime


class NotificationOut(ORMModel):
    id: int
    alert_ref: str
    advisory_id: int | None
    channel: str
    recipient: str
    subject: str
    body: str
    status: str
    provider: str
    provenance: str
    live_send: bool
    idempotency_key: str
    attempts: int
    max_attempts: int
    last_error: str | None
    external_id: str | None
    created_by: str | None
    sent_at: datetime | None
    created_at: datetime
    updated_at: datetime
    deliveries: list[DeliveryOut] = Field(default_factory=list)


class DispatchResponse(BaseModel):
    created: bool
    notification: NotificationOut
    policy: str


class AdvisoryDispatchRequest(BaseModel):
    channels: list[str] = Field(default_factory=lambda: ["EMAIL"], min_length=1, max_length=2)
    recipients: list[str] = Field(min_length=1, max_length=50)
    send_now: bool = True
    confirm_live_send: bool = False

    @field_validator("channels")
    @classmethod
    def _normalise(cls, values: list[str]) -> list[str]:
        normalised = [value.upper() for value in values]
        invalid = [value for value in normalised if value not in {"EMAIL", "SMS"}]
        if invalid:
            raise ValueError("channels must contain EMAIL and/or SMS")
        return list(dict.fromkeys(normalised))
