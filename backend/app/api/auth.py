from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dependencies import get_current_user, require_roles
from app.core.rate_limit import auth_limiter
from app.core.security import hash_password, verify_password
from app.database.session import get_db
from app.models import LoginAttempt, RefreshToken, User
from app.schemas.auth import (
    LoginRequest,
    LogoutRequest,
    RefreshRequest,
    SecurityStatus,
    Token,
    UserCreate,
    UserOut,
)
from app.services.auth_security import (
    AccountLockedError,
    InvalidRefreshTokenError,
    RefreshTokenError,
    RefreshTokenExpiredError,
    RefreshTokenReuseError,
    assert_not_locked,
    clear_failures,
    issue_token_pair,
    lockout_status,
    record_login_attempt,
    revoke_all_for_user,
    revoke_refresh_token,
    rotate_refresh_token,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])

_DUMMY_HASH: str | None = None


def _dummy_hash() -> str:
    """A valid bcrypt hash used to equalise timing for unknown usernames."""
    global _DUMMY_HASH
    if _DUMMY_HASH is None:
        _DUMMY_HASH = hash_password("not-a-real-password-timing-equaliser")
    return _DUMMY_HASH


def _client_ip(request: Request) -> str | None:
    if settings.trusted_proxy_headers:
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            return forwarded.split(",")[0].strip()[:64]
    return request.client.host if request.client else None


def _client_agent(request: Request) -> str | None:
    return (request.headers.get("user-agent") or "")[:220] or None


def _enforce_auth_rate_limit(request: Request) -> None:
    if not settings.rate_limit_enabled:
        return
    key = f"auth:{_client_ip(request) or 'unknown'}"
    result = auth_limiter.check(
        key, settings.auth_failure_limit, settings.auth_failure_window_seconds
    )
    if not result.allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many authentication attempts. Try again shortly.",
            headers={"Retry-After": str(result.retry_after_seconds)},
        )


def _authenticate(db: Session, username: str, password: str, request: Request) -> User:
    ip = _client_ip(request)
    try:
        assert_not_locked(db, username)
    except AccountLockedError as exc:
        record_login_attempt(
            db, username, success=False, ip_address=ip, failure_reason="account_locked"
        )
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail=(
                "Account temporarily locked after repeated failed sign-ins. "
                f"Try again in {exc.retry_after_seconds} seconds."
            ),
            headers={"Retry-After": str(exc.retry_after_seconds)},
        ) from exc

    user = db.query(User).filter(func.lower(User.username) == username.lower()).first()
    if user is None:
        # Evaluate a dummy hash so unknown usernames are not trivially faster.
        verify_password(password, _dummy_hash())
        record_login_attempt(db, username, success=False, ip_address=ip, failure_reason="unknown_user")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not verify_password(password, user.hashed_password):
        record_login_attempt(db, username, success=False, ip_address=ip, failure_reason="bad_password")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        record_login_attempt(db, username, success=False, ip_address=ip, failure_reason="inactive")
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User account is inactive")

    clear_failures(db, username)
    record_login_attempt(db, username, success=True, ip_address=ip)
    auth_limiter.reset(f"auth:{ip or 'unknown'}")
    return user


def _token_response(db: Session, user: User, request: Request) -> Token:
    pair = issue_token_pair(
        db, user, user_agent=_client_agent(request), ip_address=_client_ip(request)
    )
    return Token(user=UserOut.model_validate(user), **pair)


@router.post("/login", response_model=Token, summary="Login with JSON credentials")
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)) -> Token:
    _enforce_auth_rate_limit(request)
    user = _authenticate(db, payload.username, payload.password, request)
    return _token_response(db, user, request)


@router.post("/token", response_model=Token, summary="OAuth2 password-form login (Swagger)")
def token(
    request: Request,
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
) -> Token:
    _enforce_auth_rate_limit(request)
    user = _authenticate(db, form_data.username, form_data.password, request)
    return _token_response(db, user, request)


@router.post("/refresh", response_model=Token, summary="Rotate a refresh token")
def refresh(payload: RefreshRequest, request: Request, db: Session = Depends(get_db)) -> Token:
    try:
        pair = rotate_refresh_token(
            db,
            payload.refresh_token,
            user_agent=_client_agent(request),
            ip_address=_client_ip(request),
        )
    except RefreshTokenReuseError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc
    except RefreshTokenExpiredError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc
    except InvalidRefreshTokenError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc
    except RefreshTokenError as exc:  # pragma: no cover - defensive
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc

    token_hash = pair.pop("_token_hash", None)
    record = (
        db.query(RefreshToken).filter(RefreshToken.token_hash == token_hash).first()
        if token_hash
        else None
    )
    user_id = pair.pop("user_id", None) or (record.user_id if record else None)
    if user_id is None:
        from app.core.security import decode_access_token

        payload_data = decode_access_token(pair["access_token"])
        user_id = int(payload_data["sub"])
    user = db.get(User, user_id)
    if user is None:  # pragma: no cover - defensive
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh owner unavailable")
    return Token(user=UserOut.model_validate(user), **pair)


@router.post("/logout", summary="Revoke a refresh token or all sessions")
def logout(
    payload: LogoutRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    revoked = 0
    if payload.all_sessions:
        revoked = revoke_all_for_user(db, user.id)
    elif payload.refresh_token:
        revoked = 1 if revoke_refresh_token(db, payload.refresh_token) else 0
    return {"revoked": revoked, "all_sessions": payload.all_sessions}


@router.get("/me", response_model=UserOut, summary="Current authenticated user")
def me(user: User = Depends(get_current_user)) -> UserOut:
    return UserOut.model_validate(user)


@router.get("/users", response_model=list[UserOut], summary="List users (admin)")
def list_users(db: Session = Depends(get_db), _: User = Depends(require_roles("ADMIN"))) -> list[UserOut]:
    return [UserOut.model_validate(user) for user in db.query(User).order_by(User.id).all()]


@router.post("/users", response_model=UserOut, status_code=status.HTTP_201_CREATED, summary="Create user (admin)")
def create_user(
    payload: UserCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("ADMIN")),
) -> UserOut:
    existing = (
        db.query(User)
        .filter((func.lower(User.username) == payload.username.lower()) | (User.email == payload.email))
        .first()
    )
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Username or email already exists")
    user = User(
        username=payload.username,
        email=payload.email,
        full_name=payload.full_name,
        hashed_password=hash_password(payload.password),
        role=payload.role,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return UserOut.model_validate(user)


@router.get("/security/status", response_model=SecurityStatus, summary="Authentication hardening status (admin)")
def security_status(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("ADMIN")),
) -> SecurityStatus:
    now = datetime.now(timezone.utc)
    active_sessions = (
        db.query(func.count(RefreshToken.id))
        .filter(RefreshToken.revoked_at.is_(None), RefreshToken.expires_at > now)
        .scalar()
        or 0
    )
    since = now - timedelta(hours=24)
    failed = (
        db.query(func.count(LoginAttempt.id))
        .filter(LoginAttempt.success.is_(False), LoginAttempt.created_at >= since)
        .scalar()
        or 0
    )
    return SecurityStatus(
        access_token_minutes=settings.access_token_expire_minutes,
        refresh_token_days=settings.refresh_token_expire_days,
        refresh_rotation=True,
        refresh_reuse_detection=True,
        login_max_failed_attempts=settings.login_max_failed_attempts,
        login_lockout_minutes=settings.login_lockout_minutes,
        rate_limit_enabled=settings.rate_limit_enabled,
        rate_limit_requests=settings.rate_limit_requests,
        rate_limit_window_seconds=settings.rate_limit_window_seconds,
        active_refresh_sessions=int(active_sessions),
        failed_logins_last_24h=int(failed),
        note=(
            "In-process sliding-window limiter for a single API process. "
            "Use a shared gateway or Redis limiter for multi-replica deployments."
        ),
    )


@router.get("/security/lockout/{username}", summary="Inspect lockout state (admin)")
def lockout(username: str, db: Session = Depends(get_db), _: User = Depends(require_roles("ADMIN"))) -> dict:
    return lockout_status(db, username)
