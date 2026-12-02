import base64
import hashlib
import uuid
from datetime import datetime, timedelta, timezone

import httpx
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import set_committed_value

from app.core.config import settings
from app.core.security import decode_access_token, decode_express_access_token
from app.database.session import get_db
from app.models.user import User

bearer_scheme = HTTPBearer(auto_error=False)

_UNAUTHORIZED_HEADERS = {"WWW-Authenticate": "Bearer"}

# The Express role is the authority for bridged accounts. Legacy FastAPI roles
# are broader, so field responders and citizens receive only VIEWER access on
# old APIs. Emergency authorities map to the existing responder tier; admins
# map to admin. Legacy FastAPI-issued tokens continue to use their DB role.
_EXPRESS_ROLE_TO_LEGACY = {
    "ADMINISTRATOR": "ADMIN",
    "EMERGENCY_AUTHORITY": "RESPONDER",
    "FIELD_RESPONDER": "VIEWER",
    "REGISTERED_CITIZEN": "VIEWER",
}


def _legacy_user_id(payload: dict) -> int | None:
    subject = payload.get("sub")
    if isinstance(subject, int):
        return subject
    if isinstance(subject, str) and subject.isdigit():
        return int(subject)
    return None


def _express_legacy_user_id(payload: dict) -> int | None:
    """Return the linked PostgreSQL user id from an Express token, if any.

    Express accounts that are not linked to a legacy PostgreSQL user have no
    ``legacySub`` claim and must not be able to call legacy write endpoints.
    """
    legacy_sub = payload.get("legacySub")
    if isinstance(legacy_sub, int):
        return legacy_sub
    if isinstance(legacy_sub, str) and legacy_sub.isdigit():
        return int(legacy_sub)
    return None


async def _introspect_express_token(token: str, claims: dict) -> None:
    """Fail closed unless Express confirms this exact JWT and active session."""
    url = (settings.express_auth_introspection_url or "").strip()
    private_key = (settings.express_auth_introspection_private_key or "").replace("\\n", "\n").strip()
    if not url or not private_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication authority is temporarily unavailable.",
        )

    token_digest = hashlib.sha256(token.encode("utf-8")).digest()
    key_id = (settings.express_auth_introspection_key_id or "").strip()
    assertion_headers = {"kid": key_id} if key_id else None

    assertion = jwt.encode(
        {
            "sub": settings.express_auth_introspection_issuer,
            "iss": settings.express_auth_introspection_issuer,
            "aud": settings.express_auth_introspection_audience,
            "typ": "service-introspection",
            "jti": str(uuid.uuid4()),
            "ath": base64.urlsafe_b64encode(token_digest).rstrip(b"=").decode("ascii"),
            "iat": datetime.now(timezone.utc),
            "exp": datetime.now(timezone.utc) + timedelta(seconds=30),
        },
        private_key,
        algorithm="RS256",
        headers=assertion_headers,
    )

    try:
        async with httpx.AsyncClient(
            timeout=settings.express_auth_introspection_timeout_seconds,
            follow_redirects=False,
            trust_env=False,
        ) as client:
            response = await client.post(
                url,
                json={"accessToken": token},
                headers={"Authorization": f"Bearer {assertion}"},
            )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication authority is temporarily unavailable.",
        ) from exc

    if response.status_code != status.HTTP_200_OK:
        # 401/403 here refer to the service assertion/configuration, because
        # an invalid or revoked user token is represented as {active:false}.
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication authority is temporarily unavailable.",
        )

    try:
        identity = response.json()
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication authority returned an invalid response.",
        ) from exc

    if not isinstance(identity, dict) or identity.get("active") is not True:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or revoked token",
            headers=_UNAUTHORIZED_HEADERS,
        )

    expected = {
        "sub": claims.get("sub"),
        "legacySub": claims.get("legacySub"),
        "appRole": claims.get("appRole"),
        "role": claims.get("role"),
        "sid": claims.get("sid"),
        "jti": claims.get("jti"),
    }
    if any(identity.get(key) != value for key, value in expected.items()):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or revoked token",
            headers=_UNAUTHORIZED_HEADERS,
        )


async def _decode_any_token(token: str) -> dict:
    """Accept legacy tokens during migration and introspected Express tokens."""
    try:
        unverified = jwt.get_unverified_claims(token)
    except JWTError:
        unverified = {}

    # Unverified claims are used only to select a verifier. Any token that
    # advertises Express claims must pass Express signature checks and online
    # introspection; it can never fall back to the legacy verifier.
    is_express_candidate = (
        unverified.get("iss") == settings.express_jwt_issuer
        or unverified.get("typ") == "access"
        or "appRole" in unverified
        or "legacySub" in unverified
    )
    if is_express_candidate:
        try:
            payload = decode_express_access_token(token)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired token",
                headers=_UNAUTHORIZED_HEADERS,
            ) from exc
        await _introspect_express_token(token, payload)
        return payload

    try:
        return decode_access_token(token)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers=_UNAUTHORIZED_HEADERS,
        ) from exc


def _user_from_payload(db: Session, payload: dict) -> User | None:
    if payload.get("typ") == "access":
        app_role = payload.get("appRole")
        legacy_role = (
            _EXPRESS_ROLE_TO_LEGACY.get(app_role)
            if isinstance(app_role, str)
            else None
        )
        if legacy_role is None or payload.get("role") != legacy_role:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Express token role is invalid or incompatible.",
            )
        legacy_user_id = _express_legacy_user_id(payload)
        if legacy_user_id is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    "This Express account is not linked to a legacy user. "
                    "Ask an administrator to link a legacy account before using this endpoint."
                ),
            )
        user = db.get(User, legacy_user_id)
        if user is not None:
            # Override only the in-memory authorization view. Marking this as
            # committed prevents unrelated endpoint commits from persisting a
            # role copied from a signed claim into PostgreSQL.
            set_committed_value(user, "role", legacy_role)
        return user

    legacy_user_id = _legacy_user_id(payload)
    return db.get(User, legacy_user_id) if legacy_user_id is not None else None


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
            headers=_UNAUTHORIZED_HEADERS,
        )

    payload = await _decode_any_token(credentials.credentials)
    user = _user_from_payload(db, payload)

    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User inactive or not found",
            headers=_UNAUTHORIZED_HEADERS,
        )
    return user


async def get_optional_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User | None:
    if credentials is None:
        return None
    try:
        payload = await _decode_any_token(credentials.credentials)
        user = _user_from_payload(db, payload)
    except HTTPException as exc:
        if exc.status_code == status.HTTP_503_SERVICE_UNAVAILABLE:
            raise
        return None
    return user if user and user.is_active else None


def require_roles(*allowed_roles: str):
    def dependency(user: User = Depends(get_current_user)) -> User:
        if user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Requires one of the following roles: {', '.join(allowed_roles)}",
            )
        return user

    return dependency
