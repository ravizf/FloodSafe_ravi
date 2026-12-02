from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from app.api.router import api_router
from app.core.config import settings
from app.core.constants import DISCLAIMER
from app.core.rate_limit import request_limiter
from app.services.legacy_auth_monitor import record_legacy_auth_use

# Methods and headers the SPA actually uses. Keeping this explicit avoids the
# permissive "*" defaults and narrows the browser attack surface.
ALLOWED_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]
ALLOWED_HEADERS = ["Authorization", "Content-Type", "Accept", "X-Ingest-Key"]
RATE_LIMIT_EXEMPT_PATHS = {"/api/health", "/api/system/status"}

# Legacy FastAPI authentication issued its own JWTs. Express 2.0 is the target
# authentication authority; these endpoints stay functional during the staged
# migration and advertise their deprecation on every response.
LEGACY_AUTH_PATHS = {
    f"{settings.api_prefix}/auth/login",
    f"{settings.api_prefix}/auth/token",
    f"{settings.api_prefix}/auth/refresh",
    f"{settings.api_prefix}/auth/logout",
}
LEGACY_AUTH_WARNING = (
    '299 - "Legacy FloodSafe authentication endpoint; migrate to the Express 2.0 auth API"'
)


def _client_ip(request: Request) -> str:
    if settings.trusted_proxy_headers:
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


@asynccontextmanager
async def lifespan(app: FastAPI):
    if settings.seed_on_startup:
        from app.database.seed import seed_database

        seed_database()
    yield


app = FastAPI(
    title="FloodSafe API",
    description=(
        "Urban Flood Risk Prediction & Emergency Management System.\n\n"
        f"**Academic disclaimer:** {DISCLAIMER}\n\n"
        "All seeded telemetry, zones and advisories are demonstration data. The default risk "
        "engine is a transparent weighted index. An optional Scikit-learn classifier can be "
        "trained locally; it is not validated against observed flood outcomes."
    ),
    version=settings.app_version,
    lifespan=lifespan,
    docs_url=None if settings.is_production else "/docs",
    redoc_url=None if settings.is_production else "/redoc",
    openapi_url=None if settings.is_production else "/openapi.json",
)

@app.middleware("http")
async def rate_limit_requests(request: Request, call_next):
    """Bound request volume per client on this API process.

    Auth endpoints additionally apply a failure-oriented limiter in
    ``app.api.auth``. The health endpoint is exempt so container probes and
    uptime monitoring are unaffected.
    """
    if (
        settings.rate_limit_enabled
        and request.method != "OPTIONS"
        and request.url.path.startswith(settings.api_prefix)
        and request.url.path not in RATE_LIMIT_EXEMPT_PATHS
    ):
        key = f"general:{_client_ip(request)}"
        result = request_limiter.check(
            key, settings.rate_limit_requests, settings.rate_limit_window_seconds
        )
        if not result.allowed:
            return JSONResponse(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                content={"detail": "Too many requests. Retry after the indicated delay."},
                headers={
                    "Retry-After": str(result.retry_after_seconds),
                    "X-RateLimit-Limit": str(result.limit),
                    "X-RateLimit-Remaining": "0",
                },
            )
    return await call_next(request)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    """Add conservative security headers to every API response."""
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("Cache-Control", "no-store")

    if request.method != "OPTIONS" and request.url.path in LEGACY_AUTH_PATHS:
        record_legacy_auth_use(request.url.path)
        response.headers.setdefault("Deprecation", "true")
        response.headers.setdefault("Warning", LEGACY_AUTH_WARNING)
        response.headers.setdefault("X-FloodSafe-Legacy-Auth", "true")

    return response


# Registered last so that CORS is the outermost middleware and browser clients
# still receive CORS headers on rate-limited (429) responses.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=ALLOWED_METHODS,
    allow_headers=ALLOWED_HEADERS,
    expose_headers=["Content-Disposition", "Retry-After"],
    max_age=600,
)


app.include_router(api_router, prefix=settings.api_prefix)


@app.exception_handler(IntegrityError)
async def integrity_error_handler(request: Request, exc: IntegrityError):
    return JSONResponse(
        status_code=status.HTTP_409_CONFLICT,
        content={"detail": "A database integrity constraint was violated. The record may already exist."},
    )


@app.exception_handler(SQLAlchemyError)
async def database_error_handler(request: Request, exc: SQLAlchemyError):
    return JSONResponse(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        content={"detail": "The database is temporarily unavailable. Please retry shortly."},
    )


@app.exception_handler(Exception)
async def unhandled_error_handler(request: Request, exc: Exception):
    # Never leak stack traces or SQL to API clients; details stay in the server log.
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "An unexpected server error occurred. Please try again."},
    )


@app.get("/", include_in_schema=False)
def root() -> dict:
    return {
        "name": "FloodSafe API",
        "docs": "/docs" if not settings.is_production else "disabled in production",
        "health": f"{settings.api_prefix}/health",
        "platform_status": f"{settings.api_prefix}/system/status",
        "ml_status": f"{settings.api_prefix}/ml/status",
        "disclaimer": DISCLAIMER,
    }
