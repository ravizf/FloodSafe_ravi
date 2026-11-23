from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from app.api.router import api_router
from app.core.config import settings
from app.core.constants import DISCLAIMER

# Methods and headers the SPA actually uses. Keeping this explicit avoids the
# permissive "*" defaults and narrows the browser attack surface.
ALLOWED_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]
ALLOWED_HEADERS = ["Authorization", "Content-Type", "Accept"]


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
        "All seeded telemetry, zones and advisories are demonstration data. "
        "The risk engine is a transparent weighted index, not a trained or validated forecast model."
    ),
    version=settings.app_version,
    lifespan=lifespan,
    docs_url=None if settings.is_production else "/docs",
    redoc_url=None if settings.is_production else "/redoc",
    openapi_url=None if settings.is_production else "/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=ALLOWED_METHODS,
    allow_headers=ALLOWED_HEADERS,
    expose_headers=["Content-Disposition"],
    max_age=600,
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    """Add conservative security headers to every API response."""
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("Cache-Control", "no-store")
    return response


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
        "disclaimer": DISCLAIMER,
    }
