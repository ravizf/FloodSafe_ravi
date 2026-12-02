"""Real cross-service test of the FastAPI -> Express authentication boundary.

Unlike ``test_express_bridge.py`` (which stubs the introspection HTTP call), this
test boots the **actual** Express authentication authority, including
mongodb-memory-server and the real RS256 service-assertion verification, then
makes FastAPI introspect against it over real HTTP.

It is skipped only when Node.js or the server dependencies are unavailable.
"""

from __future__ import annotations

import json
import os
import shutil
import socket
import subprocess
import threading
from pathlib import Path

import pytest
import rsa
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import User

REPO_ROOT = Path(__file__).resolve().parents[2]
SERVER_DIR = REPO_ROOT / "server"
HARNESS = SERVER_DIR / "tests" / "integration" / "express-authority-harness.ts"
TSX_CLI = SERVER_DIR / "node_modules" / "tsx" / "dist" / "cli.mjs"

EXPRESS_SECRET = "integration-shared-secret-0123456789abcdef0123456789"
EXPRESS_ISSUER = "floodsafe-express"
EXPRESS_AUDIENCE = "floodsafe-api"
INTROSPECTION_ISSUER = "floodsafe-fastapi-integration"
INTROSPECTION_AUDIENCE = "floodsafe-express-introspection"

# One throwaway key pair per module; generating RSA keys is slow.
PUBLIC_KEY, PRIVATE_KEY = rsa.newkeys(2048)
PUBLIC_PEM = PUBLIC_KEY.save_pkcs1().decode("ascii")
PRIVATE_PEM = PRIVATE_KEY.save_pkcs1().decode("ascii")

mongo_binary_candidates = [
    r"C:\Program Files\MongoDB\Server\9.0\bin\mongod.exe",
    r"C:\Program Files\MongoDB\Server\8.0\bin\mongod.exe",
    r"C:\Program Files\MongoDB\Server\7.0\bin\mongod.exe",
    "/usr/bin/mongod",
    "/usr/local/bin/mongod",
]


def _skip_reason() -> str | None:
    if shutil.which("node") is None:
        return "Node.js is not installed"
    if not TSX_CLI.exists():
        return "server dependencies (tsx) are not installed"
    return None


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def _harness_env(legacy_user_id: int) -> dict[str, str]:
    env = os.environ.copy()
    env.update(
        {
            "NODE_ENV": "test",
            "LOG_LEVEL": "silent",
            "RATE_LIMIT_ENABLED": "false",
            "MONGODB_URI": "mongodb://127.0.0.1:27017/integration",
            "CORS_ORIGINS": "http://localhost:5173",
            "API_PREFIX": "/api/v2",
            "JWT_ACCESS_SECRET": EXPRESS_SECRET,
            "JWT_ISSUER": EXPRESS_ISSUER,
            "JWT_AUDIENCE": EXPRESS_AUDIENCE,
            "ACCESS_TOKEN_TTL_MINUTES": "15",
            "REFRESH_TOKEN_TTL_DAYS": "7",
            "BCRYPT_ROUNDS": "4",
            "AUTH_MAX_FAILED_ATTEMPTS": "5",
            "AUTH_LOCKOUT_MINUTES": "15",
            "AUTH_RATE_LIMIT_WINDOW_MS": "900000",
            "AUTH_RATE_LIMIT_MAX": "1000",
            "COOKIE_SECURE": "false",
            "COOKIE_SAME_SITE": "strict",
            "FASTAPI_INTROSPECTION_PUBLIC_KEY": PUBLIC_PEM,
            "FASTAPI_INTROSPECTION_ISSUER": INTROSPECTION_ISSUER,
            "FASTAPI_INTROSPECTION_AUDIENCE": INTROSPECTION_AUDIENCE,
            "TEST_LEGACY_USER_ID": str(legacy_user_id),
            "GEMINI_API_KEY": "test-only-not-a-real-gemini-key",
        }
    )
    for candidate in mongo_binary_candidates:
        if Path(candidate).exists():
            env.setdefault("MONGOMS_SYSTEM_BINARY", candidate)
            break
    return env


class ExpressAuthority:
    def __init__(self, process: subprocess.Popen[str], port: int, cases: dict[str, dict[str, str]]):
        self.process = process
        self.port = port
        self.cases = cases

    @property
    def introspection_url(self) -> str:
        return f"http://127.0.0.1:{self.port}/api/v2/internal/auth/introspect"

    def stop(self) -> None:
        if self.process.poll() is not None:
            return
        self.process.terminate()
        try:
            self.process.wait(timeout=20)
        except subprocess.TimeoutExpired:  # pragma: no cover - defensive
            self.process.kill()
            self.process.wait(timeout=10)


@pytest.fixture()
def express_authority(db_session: Session):
    reason = _skip_reason()
    if reason:
        pytest.skip(reason)

    from app.core.security import hash_password

    # First row in this fresh test database: id is 1 in SQLite.
    linked = User(
        username="integration-linked",
        email="integration-linked@floodsafe.demo",
        full_name="Integration Linked",
        hashed_password=hash_password("Responder@123"),
        role="ADMIN",
    )
    db_session.add(linked)
    db_session.commit()
    db_session.refresh(linked)

    process = subprocess.Popen(
        ["node", str(TSX_CLI), str(HARNESS)],
        cwd=str(SERVER_DIR),
        env=_harness_env(linked.id),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
    )

    holder: dict[str, object] = {}

    def read_output() -> None:
        assert process.stdout is not None
        holder["line"] = process.stdout.readline()

    reader = threading.Thread(target=read_output, daemon=True)
    reader.start()
    reader.join(timeout=120)

    line = holder.get("line")
    if not line:
        stderr = ""
        if process.poll() is not None and process.stderr is not None:
            stderr = process.stderr.read()
        process.kill()
        pytest.fail(f"Express authority did not start. stderr:\n{stderr}")

    try:
        payload = json.loads(str(line))
    except json.JSONDecodeError:
        process.kill()
        pytest.fail(f"Express authority produced invalid startup output: {line!r}")

    authority = ExpressAuthority(process, int(payload["port"]), payload["cases"])

    try:
        yield authority, linked
    finally:
        authority.stop()


def _point_fastapi_at(authority: ExpressAuthority | None, monkeypatch: pytest.MonkeyPatch, *, url: str | None = None) -> None:
    monkeypatch.setattr(settings, "express_jwt_secret", EXPRESS_SECRET)
    monkeypatch.setattr(settings, "express_jwt_issuer", EXPRESS_ISSUER)
    monkeypatch.setattr(settings, "express_jwt_audience", EXPRESS_AUDIENCE)
    monkeypatch.setattr(settings, "express_auth_introspection_url", url or authority.introspection_url)  # type: ignore[union-attr]
    monkeypatch.setattr(settings, "express_auth_introspection_private_key", PRIVATE_PEM)
    monkeypatch.setattr(settings, "express_auth_introspection_issuer", INTROSPECTION_ISSUER)
    monkeypatch.setattr(settings, "express_auth_introspection_audience", INTROSPECTION_AUDIENCE)
    monkeypatch.setattr(settings, "express_auth_introspection_timeout_seconds", 3.0)


def test_real_introspection_accepts_active_session_and_caps_role(
    client: TestClient,
    db_session: Session,
    express_authority,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    authority, linked = express_authority
    _point_fastapi_at(authority, monkeypatch)

    response = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {authority.cases['active']['token']}"},
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["id"] == linked.id
    # Express EMERGENCY_AUTHORITY maps to the legacy RESPONDER tier even though
    # the linked PostgreSQL row is ADMIN.
    assert body["role"] == "RESPONDER"

    # The in-memory override must never be flushed back to PostgreSQL.
    db_session.expire(linked)
    assert linked.role == "ADMIN"


@pytest.mark.parametrize(
    ("case", "expected_status"),
    [
        ("revoked", 401),
        ("suspended", 401),
        ("roleChanged", 401),
        ("legacyLinkChanged", 401),
        ("unlinked", 403),
    ],
)
def test_real_introspection_rejects_stale_or_unlinked_sessions(
    client: TestClient,
    express_authority,
    monkeypatch: pytest.MonkeyPatch,
    case: str,
    expected_status: int,
) -> None:
    authority, _linked = express_authority
    _point_fastapi_at(authority, monkeypatch)

    response = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {authority.cases[case]['token']}"},
    )

    assert response.status_code == expected_status, f"{case}: {response.text}"


def test_real_introspection_fails_closed_when_authority_is_unreachable(
    client: TestClient,
    express_authority,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    authority, _linked = express_authority
    closed_port = _free_port()
    _point_fastapi_at(
        authority,
        monkeypatch,
        url=f"http://127.0.0.1:{closed_port}/api/v2/internal/auth/introspect",
    )

    response = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {authority.cases['active']['token']}"},
    )

    assert response.status_code == 503
    assert "unavailable" in response.json()["detail"].lower()


def test_real_express_rejects_a_foreign_service_assertion(
    client: TestClient,
    express_authority,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    authority, _linked = express_authority
    _point_fastapi_at(authority, monkeypatch)

    # A different private key means Express cannot verify the assertion, so it
    # rejects the request; FastAPI must fail closed rather than trust the token.
    _, wrong_private = rsa.newkeys(2048)
    monkeypatch.setattr(
        settings,
        "express_auth_introspection_private_key",
        wrong_private.save_pkcs1().decode("ascii"),
    )

    response = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {authority.cases['active']['token']}"},
    )

    assert response.status_code == 503


def test_real_exchange_leaves_fastapi_clock_and_claims_intact(
    client: TestClient,
    db_session: Session,
    express_authority,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A second call must work and must not mutate the linked PostgreSQL role."""
    authority, linked = express_authority
    _point_fastapi_at(authority, monkeypatch)

    for _ in range(2):
        response = client.get(
            "/api/auth/me",
            headers={"Authorization": f"Bearer {authority.cases['active']['token']}"},
        )
        assert response.status_code == 200, response.text
        assert response.json()["role"] == "RESPONDER"

    db_session.expire(linked)
    assert linked.role == "ADMIN"
