"""Single honest capability snapshot for the UI and operators."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.constants import DISCLAIMER
from app.core.rate_limit import request_limiter
from app.services import ml_registry
from app.services.data_sources import source_health
from app.services.geo import detect_spatial_capability
from app.services.ingestion import ingest_status
from app.services.notification_dispatch import notification_summary
from app.services.notifications import provider_status


def _label(implemented: bool, verified: bool, blocked: str | None = None) -> str:
    if not implemented:
        return "NOT IMPLEMENTED"
    if blocked:
        return "BLOCKED BY EXTERNAL REQUIREMENT"
    return "IMPLEMENTED AND VERIFIED" if verified else "IMPLEMENTED BUT NOT VERIFIED"


def platform_status(db: Session) -> dict:
    capability = detect_spatial_capability(db)
    ml = ml_registry.status()
    health = source_health(db)
    notification = notification_summary(db)
    ingestion = ingest_status()

    spatial_verified = capability.storage_mode == "postgis"
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "environment": settings.environment,
        "capabilities": {
            "postgis": {
                "status": (
                    "IMPLEMENTED AND VERIFIED"
                    if spatial_verified
                    else "IMPLEMENTED BUT NOT VERIFIED (GeoJSON fallback active)"
                ),
                "storage_mode": capability.storage_mode,
                "installed": capability.postgis_installed,
                "version": capability.postgis_version,
                "geometry_columns": list(capability.geometry_columns),
                "gist_indexes": list(capability.gist_indexes),
                "detail": capability.reason,
                "blocker": None if capability.postgis_installed else "PostGIS package not available on this PostgreSQL server",
            },
            "machine_learning": {
                "status": (
                    "IMPLEMENTED BUT NOT VERIFIED"
                    if ml.get("available")
                    else "IMPLEMENTED BUT NOT VERIFIED (no active artifact)"
                ),
                "available": ml.get("available"),
                "selected_model": ml.get("selected_model"),
                "dataset_provenance": (ml.get("dataset") or {}).get("provenance"),
                "synthetic": ml.get("synthetic"),
                "active_engine": ml.get("active_engine"),
                "warning": ml.get("warning"),
                "detail": ml.get("note"),
            },
            "live_data": {
                "status": "IMPLEMENTED BUT NOT VERIFIED",
                "providers": [
                    {
                        "id": item["id"],
                        "name": item["name"],
                        "status": item.get("health_status"),
                        "mode": item.get("mode"),
                        "last_run_status": item.get("last_run_status"),
                        "last_run_at": item.get("last_run_at"),
                    }
                    for item in health["items"]
                ],
                "sensor_freshness": health["sensor_freshness"],
                "overall": health["overall"],
            },
            "notifications": {
                "status": "IMPLEMENTED BUT NOT VERIFIED"
                if not settings.notifications_live
                else "IMPLEMENTED BUT NOT VERIFIED",
                "live_send_enabled": settings.notifications_live,
                "email_provider": provider_status()["email"]["effective_provider"],
                "sms_provider": provider_status()["sms"]["effective_provider"],
                "totals": notification["total"],
                "status_counts": notification["status_counts"],
                "blocker": None
                if settings.notifications_live
                else "No live notification credentials; sandbox delivery only",
            },
            "ingestion": {
                "status": "IMPLEMENTED AND VERIFIED",
                "api_key_configured": ingestion["api_key_configured"],
                "accepted_auth": ingestion["accepted_auth"],
                "idempotency": ingestion["idempotency"],
            },
            "security": {
                "status": "IMPLEMENTED AND VERIFIED",
                "refresh_rotation": True,
                "reuse_detection": True,
                "lockout_threshold": settings.login_max_failed_attempts,
                "rate_limit_enabled": settings.rate_limit_enabled,
                "rate_limit_scope": "single API process (in-memory)",
                "limiter": request_limiter.snapshot(),
            },
        },
        "verification_labels": {
            "COMPLETED_AND_VERIFIED": "Executed against the local database or test suite with observable results.",
            "IMPLEMENTED_BUT_NOT_VERIFIED": "Code and tests exist, but the external dependency or live target was unavailable.",
            "PARTIALLY_IMPLEMENTED": "A defined subset is working; remaining scope is documented.",
            "BLOCKED_BY_EXTERNAL_REQUIREMENT": "Requires credentials, software or infrastructure not present.",
            "NOT_IMPLEMENTED": "No implementation exists.",
        },
        "disclaimer": DISCLAIMER,
    }
