from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import bcrypt
from jose import JWTError, jwt

from app.core.config import settings

# bcrypt has a 72-byte limit. Passwords are truncated by the algorithm itself,
# so we pre-validate length in the schemas to fail clearly.
BCRYPT_ROUNDS = 12


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=BCRYPT_ROUNDS)).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))
    except (ValueError, TypeError):
        return False


def create_access_token(subject: str, role: str, expires_delta: Optional[timedelta] = None) -> str:
    expire = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=settings.access_token_expire_minutes)
    )
    payload: dict[str, Any] = {
        "sub": subject,
        "role": role,
        "exp": expire,
        "iat": datetime.now(timezone.utc),
    }
    return jwt.encode(payload, settings.secret_key, algorithm=settings.algorithm)


def decode_access_token(token: str) -> dict[str, Any]:
    try:
        return jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
    except JWTError as exc:  # pragma: no cover - converted by caller
        raise ValueError("Invalid or expired token") from exc


def decode_express_access_token(token: str) -> dict[str, Any]:
    """Verify an access token issued by the Express 2.0 authentication authority.

    The bridge is enabled only when ``EXPRESS_JWT_SECRET`` is configured. Issuer,
    audience and token type are validated so a token minted for another purpose
    cannot be replayed against the legacy API.
    """
    secret = (settings.express_jwt_secret or "").strip()
    if not secret:
        raise ValueError("Express token bridge is not configured")

    try:
        payload = jwt.decode(
            token,
            secret,
            algorithms=["HS256"],
            audience=settings.express_jwt_audience,
            issuer=settings.express_jwt_issuer,
        )
    except JWTError as exc:
        raise ValueError("Invalid or expired token") from exc

    if payload.get("typ") != "access":
        raise ValueError("Invalid token type")

    return payload
