from collections.abc import Generator
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.models  # noqa: F401  registers all mappings
from app.core.security import hash_password
from app.database.session import Base, get_db
from app.main import app
from app.models import EmergencyAdvisory, FloodZone, User


@pytest.fixture(autouse=True)
def _reset_rate_limiters():
    """Keep in-process limiters from leaking across test cases."""
    from app.core.rate_limit import auth_limiter, request_limiter

    auth_limiter.reset()
    request_limiter.reset()
    yield
    auth_limiter.reset()
    request_limiter.reset()


@pytest.fixture()
def db_session() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
    session = TestingSession()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


@pytest.fixture()
def client(db_session: Session) -> Generator[TestClient, None, None]:
    def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture()
def admin(db_session: Session) -> User:
    user = User(
        username="admin",
        email="admin@floodsafe.demo",
        full_name="Test Administrator",
        hashed_password=hash_password("Admin@123"),
        role="ADMIN",
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


@pytest.fixture()
def viewer(db_session: Session) -> User:
    user = User(
        username="viewer",
        email="viewer@floodsafe.demo",
        full_name="Test Viewer",
        hashed_password=hash_password("Viewer@123"),
        role="VIEWER",
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


@pytest.fixture()
def admin_headers(client: TestClient, admin: User) -> dict[str, str]:
    response = client.post("/api/auth/login", json={"username": "admin", "password": "Admin@123"})
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


@pytest.fixture()
def viewer_headers(client: TestClient, viewer: User) -> dict[str, str]:
    response = client.post("/api/auth/login", json={"username": "viewer", "password": "Viewer@123"})
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


@pytest.fixture()
def zone(db_session: Session) -> FloodZone:
    zone = FloodZone(
        code="Z-TEST",
        name="Test Flood Zone",
        risk_level="HIGH",
        risk_score=67.0,
        population=1000,
        area_km2=1.2,
        centroid_lat=21.14,
        centroid_lon=79.08,
        geometry_geojson={
            "type": "Polygon",
            "coordinates": [[[79.07, 21.13], [79.09, 21.13], [79.09, 21.15], [79.07, 21.15], [79.07, 21.13]]],
        },
        elevation_m=280,
        drainage_capacity_index=45,
        land_use="Test urban",
        data_source="SIMULATED",
    )
    db_session.add(zone)
    db_session.commit()
    db_session.refresh(zone)
    return zone
