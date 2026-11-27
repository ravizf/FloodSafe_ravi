"""Idempotent notification dispatch with retries and an audit trail."""

from __future__ import annotations

import hashlib
from datetime import datetime, timezone

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import Notification, NotificationDelivery
from app.services.notifications import (
    DEMO_PREFIX,
    NotificationValidationError,
    provider_for,
    provider_status,
    validate_recipient,
)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def default_idempotency_key(alert_ref: str, channel: str, recipient: str) -> str:
    raw = f"{alert_ref.strip().lower()}|{channel}|{recipient.strip().lower()}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _body_for(notification: Notification) -> str:
    if notification.live_send:
        return notification.body
    return f"{DEMO_PREFIX}\n\n{notification.body}"


def attempt_delivery(db: Session, notification: Notification) -> Notification:
    provider = provider_for(notification.channel)
    notification.attempts = (notification.attempts or 0) + 1
    notification.provider = provider.name
    notification.live_send = provider.live
    try:
        result = provider.send(
            recipient=notification.recipient,
            subject=notification.subject,
            body=_body_for(notification),
            payload=notification.payload or {},
        )
    except Exception as exc:  # noqa: BLE001 - all provider failures are recorded
        notification.status = "FAILED"
        notification.last_error = f"{exc.__class__.__name__}: {exc}"[:2000]
        db.add(
            NotificationDelivery(
                notification_id=notification.id,
                attempt=notification.attempts,
                status="FAILED",
                provider=provider.name,
                detail=notification.last_error,
            )
        )
        db.commit()
        db.refresh(notification)
        return notification

    notification.status = result.status
    notification.provenance = result.provenance
    notification.external_id = result.external_id
    notification.last_error = None
    if result.status == "SENT":
        notification.sent_at = _utcnow()
    db.add(
        NotificationDelivery(
            notification_id=notification.id,
            attempt=notification.attempts,
            status=result.status,
            provider=result.provider,
            detail=result.detail,
        )
    )
    db.commit()
    db.refresh(notification)
    return notification


def create_notification(
    db: Session,
    *,
    alert_ref: str,
    channel: str,
    recipient: str,
    subject: str,
    body: str,
    idempotency_key: str | None = None,
    advisory_id: int | None = None,
    created_by: str | None = None,
    payload: dict | None = None,
    send_now: bool = True,
) -> tuple[Notification, bool]:
    """Create (and optionally send) a notification.

    Returns ``(notification, created)``. A repeated idempotency key returns the
    existing record without sending again.
    """
    channel = channel.upper().strip()
    if channel not in {"EMAIL", "SMS"}:
        raise NotificationValidationError("Channel must be EMAIL or SMS")
    cleaned_recipient = validate_recipient(channel, recipient)
    if not subject.strip():
        raise NotificationValidationError("Subject is required")
    if not body.strip():
        raise NotificationValidationError("Body is required")

    key = (idempotency_key or default_idempotency_key(alert_ref, channel, cleaned_recipient)).strip()
    existing = db.query(Notification).filter(Notification.idempotency_key == key).first()
    if existing is not None:
        return existing, False

    provider = provider_for(channel)
    notification = Notification(
        alert_ref=alert_ref.strip(),
        advisory_id=advisory_id,
        channel=channel,
        recipient=cleaned_recipient,
        subject=subject.strip()[:260],
        body=body.strip(),
        status="QUEUED",
        provider=provider.name,
        provenance="SANDBOX",
        live_send=provider.live,
        idempotency_key=key,
        attempts=0,
        max_attempts=max(1, settings.notification_max_attempts),
        payload=payload or {},
        created_by=created_by,
    )
    db.add(notification)
    try:
        db.commit()
    except IntegrityError:
        # Concurrent duplicate: return the winner rather than double-sending.
        db.rollback()
        existing = db.query(Notification).filter(Notification.idempotency_key == key).first()
        if existing is None:
            raise
        return existing, False
    db.refresh(notification)

    if send_now:
        notification = attempt_delivery(db, notification)
    return notification, True


def retry_notification(db: Session, notification_id: int) -> Notification | None:
    notification = db.get(Notification, notification_id)
    if notification is None:
        return None
    if notification.status not in {"FAILED", "RETRYING"}:
        raise ValueError("Only failed notifications can be retried")
    if notification.attempts >= notification.max_attempts:
        raise ValueError("Maximum delivery attempts reached")
    notification.status = "RETRYING"
    db.commit()
    return attempt_delivery(db, notification)


def notification_summary(db: Session) -> dict:
    from sqlalchemy import func

    counts = dict(
        db.query(Notification.status, func.count(Notification.id))
        .group_by(Notification.status)
        .all()
    )
    by_channel = dict(
        db.query(Notification.channel, func.count(Notification.id))
        .group_by(Notification.channel)
        .all()
    )
    return {
        "status_counts": counts,
        "channel_counts": by_channel,
        "total": sum(counts.values()),
        "providers": provider_status(),
        "max_attempts": settings.notification_max_attempts,
        "live_send_enabled": settings.notifications_live,
        "audit_note": (
            "Every attempt is appended to notification_deliveries. Sandbox deliveries are "
            "written to the local outbox and are never official emergency messages."
        ),
    }
