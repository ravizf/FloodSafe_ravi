"""Tests for the Express 2.0 -> FastAPI access-token bridge.

FastAPI remains the system of record for legacy domains, while Express 2.0 is
the single authentication authority. These tests prove that a token minted by
Express is accepted for a PostgreSQL user linked through the ``legacySub``
claim, and that unlinked, forged or misconfigured tokens are rejected.
"""

from datetime import datetime, timedelta, timezone
import base64
import hashlib

import httpx
import pytest
from fastapi.testclient import TestClient
from jose import jwt
from sqlalchemy.orm import Session

import app.core.dependencies as auth_dependencies

from app.core.config import settings
from app.models import User

EXPRESS_SECRET = "express-bridge-test-secret-0123456789abcdef"
ISSUER = "floodsafe-express"
AUDIENCE = "floodsafe-api"
INTROSPECTION_ISSUER = "floodsafe-fastapi-test"
INTROSPECTION_AUDIENCE = "floodsafe-express-introspection"

# RSA key generation is expensive; create one throwaway test key pair per module.
import rsa  # noqa: E402  (kept next to its only use)

TEST_PUBLIC_KEY, TEST_PRIVATE_KEY = rsa.newkeys(2048)


@pytest.fixture(autouse=True)
def _configure_bridge(monkeypatch: pytest.MonkeyPatch):
    public_key, private_key = TEST_PUBLIC_KEY, TEST_PRIVATE_KEY
    state: dict = {"active": True, "status_code": 200, "identity_override": None, "error": None}
    monkeypatch.setattr(settings, "express_jwt_secret", EXPRESS_SECRET)
    monkeypatch.setattr(settings, "express_jwt_issuer", ISSUER)
    monkeypatch.setattr(settings, "express_jwt_audience", AUDIENCE)
    monkeypatch.setattr(settings, "express_auth_introspection_url", "https://express.test/api/v2/internal/auth/introspect")
    monkeypatch.setattr(settings, "express_auth_introspection_private_key", private_key.save_pkcs1().decode("ascii"))
    monkeypatch.setattr(settings, "express_auth_introspection_issuer", INTROSPECTION_ISSUER)
    monkeypatch.setattr(settings, "express_auth_introspection_audience", INTROSPECTION_AUDIENCE)
    monkeypatch.setattr(settings, "express_auth_introspection_timeout_seconds", 1.0)

    class FakeResponse:
        def __init__(self, status_code: int, body: dict):
            self.status_code = status_code
            self._body = body

        def json(self):
            return self._body

    class FakeAsyncClient:
        def __init__(self, **_kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return False

        async def post(self, _url: str, *, json: dict, headers: dict):
            if state["error"]:
                raise state["error"]
            assertion = headers["Authorization"].removeprefix("Bearer ")
            service_claims = jwt.decode(
                assertion,
                public_key.save_pkcs1().decode("ascii"),
                algorithms=["RS256"],
                audience=INTROSPECTION_AUDIENCE,
                issuer=INTROSPECTION_ISSUER,
            )
            digest = hashlib.sha256(json["accessToken"].encode("utf-8")).digest()
            expected_ath = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
            assert service_claims["typ"] == "service-introspection"
            assert service_claims["ath"] == expected_ath

            if state["status_code"] != 200:
                return FakeResponse(state["status_code"], {})
            token_claims = jwt.get_unverified_claims(json["accessToken"])
            identity = {
                "active": state["active"],
                "sub": token_claims.get("sub"),
                "legacySub": token_claims.get("legacySub"),
                "appRole": token_claims.get("appRole"),
                "role": token_claims.get("role"),
                "sid": token_claims.get("sid"),
                "jti": token_claims.get("jti"),
            }
            if state["identity_override"]:
                identity.update(state["identity_override"])
            return FakeResponse(200, identity)

    monkeypatch.setattr(auth_dependencies.httpx, "AsyncClient", FakeAsyncClient)
    yield state


def _express_token(
    *,
    legacy_sub: str | int | None = "1",
    subject: str = "6a1f0b8c9d3e4f5a6b7c8d9e",
    app_role: str = "EMERGENCY_AUTHORITY",
    role: str | None = None,
    token_type: str = "access",
    secret: str = EXPRESS_SECRET,
    issuer: str = ISSUER,
    audience: str = AUDIENCE,
    expires_in: int = 900,
) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": subject,
        "email": "bridge@floodsafe.test",
        "appRole": app_role,
        "role": role or {
            "ADMINISTRATOR": "ADMIN",
            "EMERGENCY_AUTHORITY": "RESPONDER",
            "FIELD_RESPONDER": "VIEWER",
            "REGISTERED_CITIZEN": "VIEWER",
        }.get(app_role, "INVALID"),
        "permissions": ["incident:manage", "public:read", "ai:use"],
        "typ": token_type,
        "jti": "test-jti-0000000000000000",
        "sid": "0123456789abcdef0123456789abcdef",
        "iat": now,
        "exp": now + timedelta(seconds=expires_in),
        "iss": issuer,
        "aud": audience,
    }
    if legacy_sub is not None:
        payload["legacySub"] = str(legacy_sub)
    return jwt.encode(payload, secret, algorithm="HS256")


def _legacy_user(db_session: Session, *, username: str = "bridged", role: str = "RESPONDER") -> User:
    from app.core.security import hash_password

    user = User(
        username=username,
        email=f"{username}@floodsafe.demo",
        full_name="Bridged Responder",
        hashed_password=hash_password("Responder@123"),
        role=role,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


def test_express_token_with_legacy_link_authenticates(client: TestClient, db_session: Session) -> None:
    user = _legacy_user(db_session)

    response = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {_express_token(legacy_sub=user.id)}"},
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["id"] == user.id
    assert body["username"] == "bridged"
    assert body["role"] == "RESPONDER"


def test_fastapi_sends_signed_token_bound_introspection_request(client: TestClient, db_session: Session) -> None:
    user = _legacy_user(db_session)
    response = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {_express_token(legacy_sub=user.id)}"},
    )
    assert response.status_code == 200, response.text
    assert response.json()["id"] == user.id


def test_revoked_or_logged_out_express_session_is_rejected(
    client: TestClient, db_session: Session, _configure_bridge: dict
) -> None:
    user = _legacy_user(db_session, username="revoked")
    _configure_bridge["active"] = False
    response = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {_express_token(legacy_sub=user.id)}"},
    )
    assert response.status_code == 401


def test_changed_role_and_disabled_express_account_are_rejected_by_authority(
    client: TestClient, db_session: Session, _configure_bridge: dict
) -> None:
    user = _legacy_user(db_session, username="changed-role", role="ADMIN")
    _configure_bridge["identity_override"] = {"appRole": "ADMINISTRATOR", "role": "ADMIN"}
    response = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {_express_token(legacy_sub=user.id, app_role='FIELD_RESPONDER', role='VIEWER')}"},
    )
    assert response.status_code == 401

    _configure_bridge["active"] = False
    _configure_bridge["identity_override"] = None
    response = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {_express_token(legacy_sub=user.id)}"},
    )
    assert response.status_code == 401


def test_revocation_authority_unavailable_fails_closed(
    client: TestClient, db_session: Session, _configure_bridge: dict
) -> None:
    user = _legacy_user(db_session, username="authority-down")
    _configure_bridge["error"] = httpx.ConnectError("unavailable")
    response = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {_express_token(legacy_sub=user.id)}"},
    )
    assert response.status_code == 503


def test_revocation_authority_service_auth_failure_fails_closed(
    client: TestClient, db_session: Session, _configure_bridge: dict
) -> None:
    user = _legacy_user(db_session, username="authority-reject")
    _configure_bridge["status_code"] = 401
    response = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {_express_token(legacy_sub=user.id)}"},
    )
    assert response.status_code == 503


def test_express_token_respects_legacy_role_permissions(client: TestClient, db_session: Session) -> None:
    responder = _legacy_user(db_session, username="field", role="RESPONDER")

    # Responder may read incidents but may not manage users.
    allowed = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {_express_token(legacy_sub=responder.id)}"},
    )
    assert allowed.status_code == 200

    denied = client.get(
        "/api/auth/users",
        headers={"Authorization": f"Bearer {_express_token(legacy_sub=responder.id)}"},
    )
    assert denied.status_code == 403


@pytest.mark.parametrize(
    ("app_role", "legacy_role", "expected_response_role"),
    [
        ("FIELD_RESPONDER", "ADMIN", "VIEWER"),
        ("REGISTERED_CITIZEN", "ADMIN", "VIEWER"),
        ("EMERGENCY_AUTHORITY", "ADMIN", "RESPONDER"),
    ],
)
def test_express_role_is_capped_independently_of_linked_postgres_role(
    client: TestClient,
    db_session: Session,
    app_role: str,
    legacy_role: str,
    expected_response_role: str,
) -> None:
    linked_admin = _legacy_user(db_session, username=f"linked-{app_role.lower()}", role=legacy_role)
    token = _express_token(
        legacy_sub=linked_admin.id,
        app_role=app_role,
        role=expected_response_role,
    )

    profile = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert profile.status_code == 200, profile.text
    assert profile.json()["role"] == expected_response_role

    # Even when the linked PostgreSQL row is ADMIN, field/citizen roles cannot
    # use an old admin-only API. Emergency authority is limited to RESPONDER.
    users = client.get("/api/auth/users", headers={"Authorization": f"Bearer {token}"})
    assert users.status_code == 403
    db_session.expire(linked_admin)
    assert linked_admin.role == "ADMIN"


def test_express_token_rejects_mismatched_legacy_role_claim(client: TestClient, db_session: Session) -> None:
    responder = _legacy_user(db_session, username="mismatched-role", role="ADMIN")
    response = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {_express_token(legacy_sub=responder.id, app_role='FIELD_RESPONDER', role='ADMIN')}"},
    )
    assert response.status_code == 403
    assert "role" in response.json()["detail"].lower()


def test_express_token_without_legacy_link_is_forbidden(client: TestClient) -> None:
    response = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {_express_token(legacy_sub=None)}"},
    )

    assert response.status_code == 403
    assert "not linked" in response.json()["detail"].lower()


def test_express_token_for_unknown_legacy_user_is_unauthorized(
    client: TestClient, db_session: Session
) -> None:
    response = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {_express_token(legacy_sub=9999)}"},
    )

    assert response.status_code == 401


def test_express_token_signed_with_wrong_secret_is_rejected(
    client: TestClient, db_session: Session
) -> None:
    user = _legacy_user(db_session, username="forged")

    response = client.get(
        "/api/auth/me",
        headers={
            "Authorization": f"Bearer {_express_token(legacy_sub=user.id, secret='a-different-secret-0123456789abcdef')}"
        },
    )

    assert response.status_code == 401


def test_express_token_with_wrong_issuer_is_rejected(client: TestClient, db_session: Session) -> None:
    user = _legacy_user(db_session, username="issuer")

    response = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {_express_token(legacy_sub=user.id, issuer='someone-else')}"},
    )

    assert response.status_code == 401


def test_express_token_with_wrong_audience_is_rejected(
    client: TestClient, db_session: Session
) -> None:
    user = _legacy_user(db_session, username="audience")

    response = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {_express_token(legacy_sub=user.id, audience='another-api')}"},
    )

    assert response.status_code == 401


def test_refresh_token_type_is_not_accepted_as_access(client: TestClient, db_session: Session) -> None:
    user = _legacy_user(db_session, username="refresh-typ")

    response = client.get(
        "/api/auth/me",
        headers={
            "Authorization": f"Bearer {_express_token(legacy_sub=user.id, token_type='refresh')}"
        },
    )

    assert response.status_code == 401


def test_expired_express_token_is_rejected(client: TestClient, db_session: Session) -> None:
    user = _legacy_user(db_session, username="expired")

    response = client.get(
        "/api/auth/me",
        headers={
            "Authorization": f"Bearer {_express_token(legacy_sub=user.id, expires_in=-5)}"
        },
    )

    assert response.status_code == 401


def test_bridge_can_be_disabled(client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch) -> None:
    user = _legacy_user(db_session, username="disabled")
    monkeypatch.setattr(settings, "express_jwt_secret", "")

    response = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {_express_token(legacy_sub=user.id)}"},
    )

    assert response.status_code == 401


def test_legacy_tokens_keep_working_alongside_the_bridge(
    client: TestClient, db_session: Session
) -> None:
    """The existing FastAPI login must continue to issue usable tokens."""
    user = _legacy_user(db_session, username="legacy-login", role="RESPONDER")

    login = client.post(
        "/api/auth/login",
        json={"username": user.username, "password": "Responder@123"},
    )
    assert login.status_code == 200, login.text

    me = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {login.json()['access_token']}"},
    )
    assert me.status_code == 200
    assert me.json()["username"] == "legacy-login"
