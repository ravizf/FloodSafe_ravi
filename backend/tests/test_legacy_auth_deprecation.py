"""Stage A/B checks for the staged legacy FastAPI authentication migration.

Express 2.0 is the target authentication authority, but the legacy endpoints
remain functional and advertise deprecation. Account linking is an explicit
administrator action with no email-based auto-linking.
"""

from fastapi.testclient import TestClient

from app.services.legacy_auth_monitor import reset_legacy_auth_usage


def test_legacy_login_is_deprecated_but_still_functional(
    client: TestClient, admin_headers: dict[str, str]
) -> None:
    reset_legacy_auth_usage()

    login = client.post("/api/auth/login", json={"username": "admin", "password": "Admin@123"})
    assert login.status_code == 200
    assert login.json()["access_token"]
    assert login.headers["Deprecation"] == "true"
    assert login.headers["X-FloodSafe-Legacy-Auth"] == "true"
    assert "Legacy" in login.headers.get("Warning", "")

    usage = client.get("/api/system/legacy-auth-usage", headers=admin_headers)
    assert usage.status_code == 200, usage.text
    body = usage.json()
    assert body["by_endpoint"]["/api/auth/login"] >= 1
    assert body["total"] >= 1
    # Counters must never carry credentials or client identifiers.
    assert "access_token" not in str(body)


def test_legacy_usage_endpoint_requires_admin(
    client: TestClient, viewer_headers: dict[str, str]
) -> None:
    assert client.get("/api/system/legacy-auth-usage").status_code == 401
    assert (
        client.get("/api/system/legacy-auth-usage", headers=viewer_headers).status_code
        == 403
    )


def test_legacy_refresh_response_is_marked_deprecated(client: TestClient, admin: object) -> None:
    login = client.post("/api/auth/login", json={"username": "admin", "password": "Admin@123"})
    assert login.status_code == 200
    refresh_token = login.json()["refresh_token"]

    refreshed = client.post("/api/auth/refresh", json={"refresh_token": refresh_token})
    assert refreshed.status_code == 200
    assert refreshed.headers["Deprecation"] == "true"
    assert refreshed.headers["X-FloodSafe-Legacy-Auth"] == "true"
