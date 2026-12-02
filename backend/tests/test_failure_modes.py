"""Cross-cutting failure behavior for the legacy FastAPI service.

Clients must receive a safe status code and no stack traces, SQL or internal
infrastructure details when the database is unavailable.
"""

from collections.abc import Generator

from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from app.database.session import get_db
from app.main import app


def _broken_db() -> Generator[None, None, None]:
    raise OperationalError("SELECT 1", {}, Exception("database is down"))
    yield  # pragma: no cover


def test_database_failure_returns_safe_503() -> None:
    app.dependency_overrides[get_db] = _broken_db
    try:
        with TestClient(app, raise_server_exceptions=False) as client:
            response = client.get("/api/stations")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 503
    body = response.json()
    assert body["detail"] == "The database is temporarily unavailable. Please retry shortly."
    text = str(body).lower()
    for leaked in ("traceback", "sqlalchemy", "psycopg", "select 1", "database is down"):
        assert leaked not in text
