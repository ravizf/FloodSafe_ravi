from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.core.constants import DISCLAIMER
from app.core.dependencies import get_current_user, require_roles
from app.database.session import get_db
from app.models import EmergencyAdvisory, Notification, User
from app.schemas.notification import (
    AdvisoryDispatchRequest,
    DispatchResponse,
    NotificationCreate,
    NotificationOut,
)
from app.services.notification_dispatch import (
    create_notification,
    notification_summary,
    retry_notification,
)
from app.services.notifications import NotificationValidationError, ensure_live_dispatch_allowed

router = APIRouter(prefix="/notifications", tags=["Notifications"])

POLICY = (
    "Sandbox-first delivery. Email is written to a local outbox unless a live SMTP "
    "provider is explicitly enabled; SMS is mocked. Nothing here is an official "
    "emergency warning."
)


def _load(db: Session, notification_id: int) -> Notification | None:
    return (
        db.query(Notification)
        .options(selectinload(Notification.deliveries))
        .filter(Notification.id == notification_id)
        .first()
    )


@router.get("/status", summary="Notification provider and delivery status")
def notification_status(db: Session = Depends(get_db)) -> dict:
    return {
        **notification_summary(db),
        "live_send_enabled": settings.notifications_live,
        "policy": POLICY,
        "disclaimer": DISCLAIMER,
    }


@router.post(
    "/dispatch",
    response_model=DispatchResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Dispatch a sandboxed alert (admin/responder)",
)
def dispatch(
    payload: NotificationCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("ADMIN", "RESPONDER")),
) -> DispatchResponse:
    try:
        ensure_live_dispatch_allowed([payload.recipient], payload.confirm_live_send)
        notification, created = create_notification(
            db,
            alert_ref=payload.alert_ref,
            channel=payload.channel,
            recipient=payload.recipient,
            subject=payload.subject,
            body=payload.body,
            idempotency_key=payload.idempotency_key,
            advisory_id=payload.advisory_id,
            created_by=user.full_name,
            payload=payload.payload,
            send_now=payload.send_now,
        )
    except NotificationValidationError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    loaded = _load(db, notification.id) or notification
    if not created:
        # Idempotent replay still returns the existing record, with a 201 for a
        # consistent client contract; the `created` flag tells the real story.
        pass
    return DispatchResponse(
        created=created,
        notification=NotificationOut.model_validate(loaded),
        policy=POLICY,
    )


@router.post(
    "/advisories/{advisory_id}/dispatch",
    summary="Dispatch an existing advisory to demo recipients",
)
def dispatch_advisory(
    advisory_id: int,
    payload: AdvisoryDispatchRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("ADMIN", "RESPONDER")),
) -> dict:
    advisory = db.get(EmergencyAdvisory, advisory_id)
    if advisory is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Advisory not found")

    try:
        ensure_live_dispatch_allowed(payload.recipients, payload.confirm_live_send)
    except NotificationValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from exc

    subject = f"{advisory.severity} advisory: {advisory.headline}"
    body = (
        f"{advisory.description}\n\nInstruction: {advisory.instruction}\n\n"
        f"Identifier: {advisory.identifier}\nStatus: {advisory.status}"
    )
    created_count = 0
    duplicate_count = 0
    results = []
    for channel in payload.channels:
        for recipient in payload.recipients:
            try:
                notification, created = create_notification(
                    db,
                    alert_ref=advisory.identifier,
                    channel=channel,
                    recipient=recipient,
                    subject=subject,
                    body=body,
                    advisory_id=advisory.id,
                    created_by=user.full_name,
                    payload={
                        "advisory_id": advisory.id,
                        "severity": advisory.severity,
                        "zone_id": advisory.zone_id,
                    },
                    send_now=payload.send_now,
                )
            except NotificationValidationError as exc:
                results.append(
                    {"channel": channel, "recipient": recipient, "status": "REJECTED", "reason": str(exc)}
                )
                continue
            created_count += 1 if created else 0
            duplicate_count += 0 if created else 1
            results.append(
                {
                    "channel": channel,
                    "recipient": recipient,
                    "notification_id": notification.id,
                    "status": notification.status,
                    "created": created,
                }
            )

    return {
        "advisory_id": advisory.id,
        "identifier": advisory.identifier,
        "created": created_count,
        "duplicates": duplicate_count,
        "results": results,
        "policy": POLICY,
    }


@router.get("/history", summary="Notification delivery history")
def history(
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> dict:
    rows = (
        db.query(Notification)
        .options(selectinload(Notification.deliveries))
        .order_by(Notification.created_at.desc())
        .limit(limit)
        .all()
    )
    return {
        "total": db.query(Notification).count(),
        "items": [NotificationOut.model_validate(row) for row in rows],
    }


@router.get("/{notification_id}", summary="Notification detail with delivery audit")
def detail(
    notification_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> NotificationOut:
    row = _load(db, notification_id)
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
    return NotificationOut.model_validate(row)


@router.post("/{notification_id}/retry", summary="Retry a failed delivery")
def retry(
    notification_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("ADMIN", "RESPONDER")),
) -> dict:
    try:
        notification = retry_notification(db, notification_id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    if notification is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
    return {
        "notification_id": notification.id,
        "status": notification.status,
        "attempts": notification.attempts,
        "last_error": notification.last_error,
        "retried_at": datetime.now(timezone.utc),
        "policy": POLICY,
    }
