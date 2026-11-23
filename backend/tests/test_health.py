from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session


def test_health(client: TestClient):
    response = client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] in ("ok", "degraded")
    assert body["database_backend"] == "sqlite"


def test_database_connectivity(db_session: Session):
    assert db_session.execute(text("SELECT 1")).scalar() == 1


def test_openapi_documentation_available(client: TestClient):
    response = client.get("/openapi.json")
    assert response.status_code == 200
    assert "/api/stations" in response.json()["paths"]
    assert "/api/predictions/run" in response.json()["paths"]


def test_dashboard_empty_database(client: TestClient):
    response = client.get("/api/dashboard/summary")
    assert response.status_code == 200
    body = response.json()
    assert body["kpis"]["total_stations"] == 0
    assert body["data_provenance"] == "SIMULATED DEMONSTRATION DATA"
    assert "not an operational" in body["disclaimer"]


def test_protected_write_requires_authentication(client: TestClient):
    response = client.post(
        "/api/stations",
        json={"code": "FS-NEW", "name": "New station", "latitude": 21.1, "longitude": 79.1},
    )
    assert response.status_code == 401


def test_login_rejects_invalid_password(client: TestClient, admin):
    response = client.post("/api/auth/login", json={"username": "admin", "password": "wrong-password"})
    assert response.status_code == 401
