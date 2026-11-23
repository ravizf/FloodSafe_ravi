"""Application configuration loaded from environment variables or ``.env``.

Security notes
--------------
* ``SECRET_KEY`` must come from the environment. A short, placeholder or
  missing secret is rejected in staging/production. In development it is
  replaced with an ephemeral random value and a warning is logged, so the
  application never signs tokens with a known, committed default.
* CORS origins must be listed explicitly. Wildcards and plain-HTTP
  non-localhost origins are rejected outside development.
"""

import logging
import secrets
from functools import lru_cache
from typing import List

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

logger = logging.getLogger("floodsafe.config")

# Substrings that identify a placeholder or otherwise unsafe signing secret.
_INSECURE_SECRET_MARKERS = (
    "change-me",
    "changeme",
    "change_me",
    "replace-with",
    "replace_with",
    "insecure",
    "placeholder",
    "example",
    "your-secret",
    "secret-key-here",
)

_MIN_SECRET_LENGTH = 32
_RELAXED_ENVIRONMENTS = {"development", "test"}


class Settings(BaseSettings):
    """Application configuration, loaded from environment variables or .env."""

    app_name: str = "FloodSafe API"
    app_version: str = "1.0.0"
    environment: str = "development"
    api_prefix: str = "/api"
    debug: bool = False

    database_url: str = "postgresql+psycopg2://postgres:postgres@localhost:5432/floodsafe"
    secret_key: str = ""
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 480

    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173"
    seed_on_startup: bool = False
    sql_echo: bool = False

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # ------------------------------------------------------------------ #
    # Normalisation and validation
    # ------------------------------------------------------------------ #
    @field_validator("environment")
    @classmethod
    def _normalise_environment(cls, value: str) -> str:
        normalised = (value or "development").strip().lower()
        if normalised not in {"development", "test", "staging", "production"}:
            raise ValueError(
                "ENVIRONMENT must be one of: development, test, staging, production"
            )
        return normalised

    @model_validator(mode="after")
    def _validate_secrets_and_cors(self) -> "Settings":
        self._resolve_secret_key()
        self._validate_cors_origins()
        return self

    def _resolve_secret_key(self) -> None:
        configured = (self.secret_key or "").strip()
        insecure = (
            len(configured) < _MIN_SECRET_LENGTH
            or any(marker in configured.lower() for marker in _INSECURE_SECRET_MARKERS)
        )

        if configured and not insecure:
            return

        if not self.is_relaxed_environment:
            reason = (
                "SECRET_KEY is not set"
                if not configured
                else "SECRET_KEY is a placeholder or shorter than 32 characters"
            )
            raise ValueError(
                f"{reason}. Set a strong SECRET_KEY environment variable before "
                "running outside development, e.g. "
                'python -c "import secrets; print(secrets.token_urlsafe(48))"'
            )

        generated = secrets.token_urlsafe(48)
        self.secret_key = generated
        logger.warning(
            "No strong SECRET_KEY configured. Generated an ephemeral development "
            "secret; existing tokens are invalidated on restart. Set SECRET_KEY in "
            "backend/.env for stable sessions."
        )

    def _validate_cors_origins(self) -> None:
        origins = self.cors_origin_list
        if not origins:
            raise ValueError("CORS_ORIGINS must list at least one explicit origin")

        if self.is_relaxed_environment:
            return

        for origin in origins:
            if origin == "*":
                raise ValueError("CORS_ORIGINS must not contain '*' outside development")
            if not origin.startswith("https://"):
                raise ValueError(
                    f"CORS origin '{origin}' must use https outside development"
                )

    # ------------------------------------------------------------------ #
    # Derived helpers
    # ------------------------------------------------------------------ #
    @property
    def cors_origin_list(self) -> List[str]:
        return [origin.strip().rstrip("/") for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")

    @property
    def is_relaxed_environment(self) -> bool:
        """Development and test may use localhost HTTP and generated secrets."""
        return self.environment in _RELAXED_ENVIRONMENTS

    @property
    def is_production(self) -> bool:
        return self.environment == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
