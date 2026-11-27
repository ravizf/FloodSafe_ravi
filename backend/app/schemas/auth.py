from datetime import datetime

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.core.constants import USER_ROLES
from app.schemas.common import ORMModel


class LoginRequest(BaseModel):
    username: str = Field(min_length=3, max_length=60)
    password: str = Field(min_length=6, max_length=72)


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int | None = None
    refresh_token: str | None = None
    refresh_expires_in: int | None = None
    user: "UserOut"


class RefreshRequest(BaseModel):
    refresh_token: str = Field(min_length=20, max_length=300)


class LogoutRequest(BaseModel):
    refresh_token: str | None = Field(default=None, max_length=300)
    all_sessions: bool = False


class SecurityStatus(BaseModel):
    access_token_minutes: int
    refresh_token_days: int
    refresh_rotation: bool
    refresh_reuse_detection: bool
    login_max_failed_attempts: int
    login_lockout_minutes: int
    rate_limit_enabled: bool
    rate_limit_requests: int
    rate_limit_window_seconds: int
    active_refresh_sessions: int
    failed_logins_last_24h: int
    distributed_limiter: bool = False
    note: str


class UserOut(ORMModel):
    id: int
    username: str
    email: str
    full_name: str
    role: str
    is_active: bool
    created_at: datetime


class UserCreate(BaseModel):
    username: str = Field(min_length=3, max_length=60, pattern=r"^[a-zA-Z0-9_.-]+$")
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=8, max_length=72)
    role: str = Field(default="VIEWER")

    @field_validator("role")
    @classmethod
    def validate_role(cls, value: str) -> str:
        value = value.upper()
        if value not in USER_ROLES:
            raise ValueError(f"role must be one of {', '.join(USER_ROLES)}")
        return value


Token.model_rebuild()
