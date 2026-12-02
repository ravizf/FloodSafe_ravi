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
import re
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
_KEY_ID_PATTERN = re.compile(r"^[A-Za-z0-9._-]{1,64}$")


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

    # Express 2.0 authentication bridge. When configured, FastAPI also accepts
    # access tokens issued by the Express gateway for users linked through a
    # numeric ``legacySub`` claim. Empty disables the bridge.
    express_jwt_secret: str = ""
    express_jwt_issuer: str = "floodsafe-express"
    express_jwt_audience: str = "floodsafe-api"
    express_auth_introspection_url: str = ""
    express_auth_introspection_private_key: str = ""
    express_auth_introspection_issuer: str = "floodsafe-fastapi"
    express_auth_introspection_audience: str = "floodsafe-express-introspection"
    # Optional key id sent in the assertion `kid` header. Required when Express
    # is configured with FASTAPI_INTROSPECTION_PUBLIC_KEYS so rotation can
    # select the matching public key. Empty keeps the legacy single-key mode.
    express_auth_introspection_key_id: str = ""
    express_auth_introspection_timeout_seconds: float = 3.0

    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173"
    seed_on_startup: bool = False
    sql_echo: bool = False

    # Demo accounts created by the seeder. Locally the documented defaults are
    # used; production deployments must supply their own values (see
    # render.yaml, which generates them).
    seed_admin_password: str = "Admin@123"
    seed_responder_password: str = "Responder@123"
    seed_viewer_password: str = "Viewer@123"

    # ------------------------------------------------------------------ #
    # Geospatial
    # ------------------------------------------------------------------ #
    # PostGIS is an optional enhancement. The GeoJSON fallback keeps the API
    # functional on a stock PostgreSQL server without the extension.
    postgis_required: bool = False
    spatial_default_radius_km: float = 25.0
    spatial_max_radius_km: float = 250.0

    # ------------------------------------------------------------------ #
    # Live data providers (all keyless / free tiers where possible)
    # ------------------------------------------------------------------ #
    open_meteo_enabled: bool = True
    open_meteo_base_url: str = "https://api.open-meteo.com/v1/forecast"
    open_meteo_timeout_seconds: float = 8.0
    weather_default_latitude: float = 21.1458
    weather_default_longitude: float = 79.0882

    nasa_power_enabled: bool = True
    nasa_power_base_url: str = "https://power.larc.nasa.gov/api/temporal/daily/point"
    nasa_power_timeout_seconds: float = 20.0

    satellite_imagery_enabled: bool = True
    satellite_imagery_base_url: str = "https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/wmts.cgi"
    satellite_imagery_timeout_seconds: float = 8.0

    # IoT ingestion. When empty, ingestion requires an ADMIN/RESPONDER bearer
    # token instead of a shared key. A configured key must be long.
    ingest_api_key: str = ""
    ingest_max_clock_skew_minutes: int = 60

    # ------------------------------------------------------------------ #
    # Notifications (sandbox by default; real sends require explicit opt-in)
    # ------------------------------------------------------------------ #
    notification_email_provider: str = "sandbox"  # sandbox | smtp
    notification_sms_provider: str = "mock"  # mock | console | twilio
    notification_live_send: bool = False
    notification_outbox_dir: str = "var/outbox"
    notification_max_attempts: int = 3
    # Optional allowlist for live sends. When set, live delivery is refused for
    # any recipient outside this comma-separated list (safe test recipient).
    notification_test_recipients: str = ""
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from: str = "floodsafe-demo@example.invalid"
    smtp_starttls: bool = True

    # Twilio-compatible SMS gateway (REST API). The base URL is configurable so
    # the transport can be exercised against a local mock without credentials.
    twilio_account_sid: str = ""
    twilio_auth_token: str = ""
    twilio_from_number: str = ""
    twilio_base_url: str = "https://api.twilio.com"

    # ------------------------------------------------------------------ #
    # Authentication hardening
    # ------------------------------------------------------------------ #
    refresh_token_expire_days: int = 7
    login_max_failed_attempts: int = 5
    login_lockout_minutes: int = 15
    login_attempt_window_minutes: int = 30
    rate_limit_enabled: bool = True
    rate_limit_requests: int = 900
    rate_limit_window_seconds: int = 60
    auth_failure_limit: int = 8
    auth_failure_window_seconds: int = 300
    trusted_proxy_headers: bool = False

    # ------------------------------------------------------------------ #
    # Machine learning artifacts
    # ------------------------------------------------------------------ #
    ml_artifacts_dir: str = "ml/artifacts"
    ml_active_model: str = ""  # optional explicit artifact stem
    ml_enabled: bool = True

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

    @field_validator("database_url")
    @classmethod
    def _normalise_database_url(cls, value: str) -> str:
        """Accept the URL forms managed platforms actually inject.

        Render and Heroku hand out ``postgres://`` or bare ``postgresql://``
        URLs, while SQLAlchemy needs a driver-qualified ``postgresql+psycopg2``
        URL. Normalising here keeps ``DATABASE_URL`` portable; an explicitly
        qualified URL is left untouched.
        """
        url = (value or "").strip()
        if url.startswith("postgres://"):
            return "postgresql+psycopg2://" + url[len("postgres://") :]
        if url.startswith("postgresql://"):
            return "postgresql+psycopg2://" + url[len("postgresql://") :]
        return url

    @model_validator(mode="after")
    def _validate_secrets_and_cors(self) -> "Settings":
        self._resolve_secret_key()
        self._validate_cors_origins()
        self._validate_platform_options()
        return self

    def _validate_platform_options(self) -> None:
        key = (self.ingest_api_key or "").strip()
        if key and len(key) < 24 and not self.is_relaxed_environment:
            raise ValueError("INGEST_API_KEY must be at least 24 characters outside development")

        if self.notification_live_send and self.is_production:
            if self.notification_email_provider == "smtp" and not (self.smtp_host and self.smtp_from):
                raise ValueError("Live SMTP notifications require SMTP_HOST and SMTP_FROM")
            if self.notification_sms_provider == "twilio" and not (
                self.twilio_account_sid and self.twilio_auth_token and self.twilio_from_number
            ):
                raise ValueError(
                    "Live Twilio notifications require TWILIO_ACCOUNT_SID, "
                    "TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER"
                )

        if self.postgis_required and self.is_sqlite:
            raise ValueError("POSTGIS_REQUIRED cannot be enabled on a SQLite database")

        if not 0 < self.refresh_token_expire_days <= 90:
            raise ValueError("REFRESH_TOKEN_EXPIRE_DAYS must be between 1 and 90")

        express_secret = (self.express_jwt_secret or "").strip()
        introspection_url = (self.express_auth_introspection_url or "").strip()
        introspection_key = (self.express_auth_introspection_private_key or "").strip()
        if bool(introspection_url) != bool(introspection_key):
            raise ValueError(
                "EXPRESS_AUTH_INTROSPECTION_URL and "
                "EXPRESS_AUTH_INTROSPECTION_PRIVATE_KEY must be configured together"
            )
        if introspection_url:
            from urllib.parse import urlparse

            parsed = urlparse(introspection_url)
            if parsed.scheme not in {"http", "https"} or not parsed.hostname or parsed.username or parsed.password:
                raise ValueError("EXPRESS_AUTH_INTROSPECTION_URL must be an HTTP(S) URL without embedded credentials")
            if not self.is_relaxed_environment and parsed.scheme != "https":
                raise ValueError("EXPRESS_AUTH_INTROSPECTION_URL must use HTTPS outside development")
        if not 0.25 <= self.express_auth_introspection_timeout_seconds <= 10:
            raise ValueError("EXPRESS_AUTH_INTROSPECTION_TIMEOUT_SECONDS must be between 0.25 and 10 seconds")
        key_id = (self.express_auth_introspection_key_id or "").strip()
        if key_id and not _KEY_ID_PATTERN.fullmatch(key_id):
            raise ValueError(
                "EXPRESS_AUTH_INTROSPECTION_KEY_ID must be 1-64 characters of letters, digits, dot, underscore or hyphen"
            )
        if express_secret and not self.is_relaxed_environment and not (introspection_url and introspection_key):
            raise ValueError(
                "Express token bridge requires EXPRESS_AUTH_INTROSPECTION_URL and "
                "EXPRESS_AUTH_INTROSPECTION_PRIVATE_KEY outside development"
            )
        if introspection_key:
            try:
                from jose import jwt

                jwt.encode(
                    {
                        "sub": self.express_auth_introspection_issuer,
                        "iss": self.express_auth_introspection_issuer,
                        "aud": self.express_auth_introspection_audience,
                    },
                    introspection_key.replace("\\n", "\n"),
                    algorithm="RS256",
                )
            except Exception as exc:
                raise ValueError("EXPRESS_AUTH_INTROSPECTION_PRIVATE_KEY must be a valid RSA private key") from exc

        if express_secret and not self.is_relaxed_environment:
            if len(express_secret) < _MIN_SECRET_LENGTH:
                raise ValueError("EXPRESS_JWT_SECRET must be at least 32 characters outside development")
            if any(marker in express_secret.lower() for marker in _INSECURE_SECRET_MARKERS):
                raise ValueError("EXPRESS_JWT_SECRET looks like a placeholder")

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

    @property
    def ingest_key_configured(self) -> bool:
        return bool((self.ingest_api_key or "").strip())

    @property
    def notifications_live(self) -> bool:
        """Real dispatch is opt-in and never available in the test environment."""
        return self.notification_live_send and self.environment != "test"

    @property
    def notification_test_recipient_list(self) -> list[str]:
        return [
            value.strip().lower()
            for value in (self.notification_test_recipients or "").split(",")
            if value.strip()
        ]

    @property
    def weather_coordinates(self) -> tuple[float, float]:
        return self.weather_default_latitude, self.weather_default_longitude


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
