import hmac
from datetime import timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dependencies import bearer_scheme, require_roles
from app.core.rate_limit import request_limiter
from app.core.security import decode_access_token
from app.database.session import get_db
from app.models import IngestReceipt, User
from app.schemas.ingest import IngestResult, ReadingBatch
from app.services.ingestion import ingest_batch, ingest_status

router = APIRouter(prefix="/ingest", tags=["IoT Ingestion"])


def _client_key(request: Request) -> str:
    host = request.client.host if request.client else "unknown"
    return f"ingest:{host}"


def require_ingest_access(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> str:
    """Accept a configured shared key or an ADMIN/RESPONDER bearer token."""
    key_result = request_limiter.check(_client_key(request), 120, 60)
    if not key_result.allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Ingestion rate limit exceeded",
            headers={"Retry-After": str(key_result.retry_after_seconds)},
        )

    provided_key = request.headers.get("x-ingest-key", "")
    if settings.ingest_key_configured:
        if not provided_key:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="X-Ingest-Key header is required",
            )
        if not hmac.compare_digest(provided_key, settings.ingest_api_key):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Invalid ingestion key",
            )
        return "shared-key"

    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Set INGEST_API_KEY or authenticate as an ADMIN/RESPONDER to ingest readings",
            headers={"WWW-Authenticate": "Bearer"},
        )
    try:
        payload = decode_access_token(credentials.credentials)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
    subject = str(payload.get("sub", ""))
    user = db.get(User, int(subject)) if subject.isdigit() else None
    if user is None or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token owner")
    if user.role not in {"ADMIN", "RESPONDER"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only ADMIN or RESPONDER roles may ingest readings",
        )
    return f"user:{user.username}"


@router.get("/status", summary="Ingestion requirements and idempotency policy")
def status_endpoint() -> dict:
    return {"configured": True, **ingest_status()}


@router.post("/readings", response_model=IngestResult, summary="Ingest authenticated sensor readings")
def ingest_readings(
    batch: ReadingBatch,
    actor: str = Depends(require_ingest_access),
    db: Session = Depends(get_db),
) -> dict:
    return ingest_batch(db, batch, actor)


@router.get("/receipts", summary="Ingestion audit receipts (admin)")
def receipts(
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("ADMIN")),
) -> dict:
    rows = db.query(IngestReceipt).order_by(IngestReceipt.created_at.desc()).limit(limit).all()
    total = db.query(IngestReceipt).count()
    return {
        "total": total,
        "items": [
            {
                "id": row.id,
                "station_id": row.station_id,
                "source": row.source,
                "source_detail": row.source_detail,
                "recorded_at": row.recorded_at.astimezone(timezone.utc).isoformat()
                if row.recorded_at.tzinfo
                else row.recorded_at.isoformat(),
                "accepted": row.accepted,
                "rejection_reason": row.rejection_reason,
                "reading_id": row.reading_id,
                "created_at": row.created_at.isoformat(),
            }
            for row in rows
        ],
    }
