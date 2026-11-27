"""Refresh-token rotation, reuse detection and login lockout.

Design
------
* Access tokens stay short-lived JWTs (existing behaviour).
* A refresh token is an opaque random string. Only its SHA-256 hash is stored.
* Every refresh rotates the token: the old row is revoked and linked to the new
  hash. Presenting an already-rotated token is treated as theft/replay and the
  entire token family is revoked.
* Successful logins reset the failure counter for that username; repeated
  failures trigger a temporary account lockout.
"""

from __future__ import annotations

import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import create_access_token
from app.models import LoginAttempt, RefreshToken, User


class RefreshTokenError(Exception):
    """Base class for refresh-token failures."""


class RefreshTokenReuseError(RefreshTokenError):
    """A rotated or revoked token was presented again."""


class RefreshTokenExpiredError(RefreshTokenError):
    """The presented token exists but has expired."""


class InvalidRefreshTokenError(RefreshTokenError):
    """The token is unknown."""


class AccountLockedError(Exception):
    def __init__(self, retry_after_seconds: int) -> None:
        super().__init__("Account temporarily locked after repeated failed sign-ins")
        self.retry_after_seconds = max(1, retry_after_seconds)


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def hash_refresh_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def issue_refresh_token(
    db: Session,
    user: User,
    *,
    family_id: str | None = None,
    user_agent: str | None = None,
    ip_address: str | None = None,
) -> tuple[str, RefreshToken]:
    raw = secrets.token_urlsafe(48)
    token = RefreshToken(
        user_id=user.id,
        token_hash=hash_refresh_token(raw),
        family_id=family_id or secrets.token_hex(16),
        issued_at=utcnow(),
        expires_at=utcnow() + timedelta(days=settings.refresh_token_expire_days),
        user_agent=(user_agent or "")[:220] or None,
        ip_address=(ip_address or "")[:64] or None,
    )
    db.add(token)
    db.flush()
    return raw, token


def issue_token_pair(
    db: Session,
    user: User,
    *,
    user_agent: str | None = None,
    ip_address: str | None = None,
) -> dict:
    raw_refresh, _ = issue_refresh_token(
        db, user, user_agent=user_agent, ip_address=ip_address
    )
    db.commit()
    return {
        "access_token": create_access_token(str(user.id), user.role),
        "refresh_token": raw_refresh,
        "token_type": "bearer",
        "expires_in": settings.access_token_expire_minutes * 60,
        "refresh_expires_in": settings.refresh_token_expire_days * 86400,
    }


def rotate_refresh_token(
    db: Session,
    raw_token: str,
    *,
    user_agent: str | None = None,
    ip_address: str | None = None,
) -> dict:
    token_hash = hash_refresh_token(raw_token)
    record = db.query(RefreshToken).filter(RefreshToken.token_hash == token_hash).first()
    if record is None:
        raise InvalidRefreshTokenError("Refresh token is not recognised")

    now = utcnow()
    if record.revoked_at is not None:
        # Rotation replay: revoke the whole family defensively.
        _revoke_family(db, record.family_id)
        db.commit()
        raise RefreshTokenReuseError(
            "Refresh token was already used. All sessions in this family were revoked."
        )

    if _aware(record.expires_at) <= now:
        record.revoked_at = now
        db.commit()
        raise RefreshTokenExpiredError("Refresh token has expired; sign in again")

    user = db.get(User, record.user_id)
    if user is None or not user.is_active:
        record.revoked_at = now
        db.commit()
        raise InvalidRefreshTokenError("Refresh token owner is unavailable")

    raw_new, new_record = issue_refresh_token(
        db,
        user,
        family_id=record.family_id,
        user_agent=user_agent,
        ip_address=ip_address,
    )
    record.revoked_at = now
    record.replaced_by_hash = new_record.token_hash
    record.last_used_at = now
    db.commit()

    return {
        "access_token": create_access_token(str(user.id), user.role),
        "refresh_token": raw_new,
        "token_type": "bearer",
        "expires_in": settings.access_token_expire_minutes * 60,
        "refresh_expires_in": settings.refresh_token_expire_days * 86400,
        "user_id": user.id,
    }


def revoke_refresh_token(db: Session, raw_token: str) -> bool:
    record = (
        db.query(RefreshToken)
        .filter(RefreshToken.token_hash == hash_refresh_token(raw_token))
        .first()
    )
    if record is None:
        return False
    if record.revoked_at is None:
        record.revoked_at = utcnow()
        db.commit()
    return True


def revoke_all_for_user(db: Session, user_id: int) -> int:
    rows = (
        db.query(RefreshToken)
        .filter(RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None))
        .all()
    )
    now = utcnow()
    for row in rows:
        row.revoked_at = now
    db.commit()
    return len(rows)


def _revoke_family(db: Session, family_id: str) -> int:
    rows = (
        db.query(RefreshToken)
        .filter(RefreshToken.family_id == family_id, RefreshToken.revoked_at.is_(None))
        .all()
    )
    now = utcnow()
    for row in rows:
        row.revoked_at = now
    return len(rows)


# --------------------------------------------------------------------------- #
# Login attempt tracking
# --------------------------------------------------------------------------- #
def _recent_failures(db: Session, username: str, since: datetime) -> int:
    return (
        db.query(func.count(LoginAttempt.id))
        .filter(
            func.lower(LoginAttempt.username) == username.lower(),
            LoginAttempt.success.is_(False),
            LoginAttempt.created_at >= since,
        )
        .scalar()
        or 0
    )


def assert_not_locked(db: Session, username: str) -> None:
    window_start = utcnow() - timedelta(minutes=settings.login_attempt_window_minutes)
    failures = _recent_failures(db, username, window_start)
    if failures < settings.login_max_failed_attempts:
        return

    latest = (
        db.query(LoginAttempt)
        .filter(
            func.lower(LoginAttempt.username) == username.lower(),
            LoginAttempt.success.is_(False),
        )
        .order_by(LoginAttempt.created_at.desc())
        .first()
    )
    if latest is None:
        return
    unlock_at = _aware(latest.created_at) + timedelta(minutes=settings.login_lockout_minutes)
    remaining = int((unlock_at - utcnow()).total_seconds())
    if remaining > 0:
        raise AccountLockedError(remaining)


def record_login_attempt(
    db: Session,
    username: str,
    *,
    success: bool,
    ip_address: str | None = None,
    failure_reason: str | None = None,
) -> None:
    db.add(
        LoginAttempt(
            username=username[:60],
            ip_address=(ip_address or "")[:64] or None,
            success=success,
            failure_reason=failure_reason,
        )
    )
    db.commit()


def clear_failures(db: Session, username: str) -> None:
    db.query(LoginAttempt).filter(
        func.lower(LoginAttempt.username) == username.lower(),
        LoginAttempt.success.is_(False),
    ).delete(synchronize_session=False)
    db.commit()


def lockout_status(db: Session, username: str) -> dict:
    window_start = utcnow() - timedelta(minutes=settings.login_attempt_window_minutes)
    failures = _recent_failures(db, username, window_start)
    return {
        "username": username,
        "recent_failures": failures,
        "max_failed_attempts": settings.login_max_failed_attempts,
        "locked": failures >= settings.login_max_failed_attempts,
        "window_minutes": settings.login_attempt_window_minutes,
        "lockout_minutes": settings.login_lockout_minutes,
    }
