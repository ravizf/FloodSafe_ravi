from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import MonitoringStation, SensorReading
from app.services.geo import detect_spatial_capability


@pytest.fixture()
def station(db_session: Session) -> MonitoringStation:
    station = MonitoringStation(
        code="FS-INGEST-1",
        name="Ingestion test station",
        latitude=21.1458,
        longitude=79.0882,
        river_name="Test River",
        district="Test District",
        catchment_area_km2=12.5,
        alert_stage_m=3.0,
        flood_stage_m=4.5,
        major_flood_stage_m=5.5,
        historical_crest_m=6.2,
        status="ACTIVE",
    )
    db_session.add(station)
    db_session.commit()
    db_session.refresh(station)
    return station


def _reading(station: MonitoringStation, **overrides) -> dict:
    payload = {
        "station_id": station.id,
        "water_level_m": 3.42,
        "discharge_m3s": 61.2,
        "rate_of_rise_m_hr": 0.18,
        "rainfall_mm": 12.4,
        "rainfall_intensity_mm_hr": 6.1,
        "soil_moisture_pct": 71.0,
        "temperature_c": 27.4,
        "recorded_at": "2026-11-20T09:30:00+00:00",
        "source_detail": "Pytest field gateway",
        "external_id": "pytest-0001",
    }
    payload.update(overrides)
    return payload


def test_spatial_capability_reports_fallback(client: TestClient):
    response = client.get("/api/map/spatial/capabilities")
    assert response.status_code == 200
    body = response.json()
    capability = body["capability"]
    assert capability["srid"] == 4326
    assert capability["storage_mode"] in {"postgis", "geojson-fallback"}
    assert body["postgis_required"] is False
    if capability["storage_mode"] == "geojson-fallback":
        assert "fallback" in capability["reason"].lower() or "not installed" in capability["reason"].lower()


def test_spatial_zone_filter_and_nearest(client: TestClient, zone):
    bbox = client.get("/api/map/spatial/zones", params={"bbox": "79.0,21.0,79.2,21.3"})
    assert bbox.status_code == 200, bbox.text
    body = bbox.json()
    assert body["count"] == 1
    assert body["items"][0]["code"] == zone.code
    assert body["engine"] in {"postgis", "geojson-fallback"}

    miss = client.get("/api/map/spatial/zones", params={"bbox": "70.0,10.0,70.2,10.3"})
    assert miss.json()["count"] == 0

    radius = client.get(
        "/api/map/spatial/zones", params={"lat": 21.14, "lon": 79.08, "radius_km": 5}
    )
    assert radius.status_code == 200
    assert radius.json()["count"] == 1

    nearest = client.get(
        "/api/map/spatial/nearest", params={"lat": 21.14, "lon": 79.08, "limit": 5}
    )
    assert nearest.status_code == 200
    assert nearest.json()["count"] >= 1
    assert nearest.json()["items"][0]["distance_km"] >= 0


def test_spatial_validation_errors(client: TestClient):
    bad_bbox = client.get("/api/map/spatial/zones", params={"bbox": "1,2,3"})
    assert bad_bbox.status_code == 422
    half_point = client.get("/api/map/spatial/zones", params={"lat": 21.1})
    assert half_point.status_code == 422
    invalid = client.post(
        "/api/map/spatial/validate-geometry",
        json={"geometry": {"type": "Polygon", "coordinates": [[[200, 21], [79, 21], [79, 22]]]}},
    )
    assert invalid.status_code == 200
    assert invalid.json()["valid"] is False


def test_ml_status_and_prediction(client: TestClient, admin_headers):
    status = client.get("/api/ml/status")
    assert status.status_code == 200
    body = status.json()
    assert "available" in body
    assert body["active_engine"] in {"ml", "explainable-weighted-v1"}
    if not body["available"]:
        blocked = client.post(
            "/api/ml/predict",
            json={"rainfall_intensity_mm_hr": 75, "water_level_m": 4.9},
            headers=admin_headers,
        )
        assert blocked.status_code == 409
        return

    assert isinstance(body["synthetic"], bool)
    if body["synthetic"]:
        assert "SYNTHETIC" in (body["warning"] or "").upper()
    else:
        assert body["dataset"]["provenance"] == "EXTERNAL_DATASET"
        assert body["dataset"]["rows"] and body["dataset"]["rows"] > 0

    prediction = client.post(
        "/api/ml/predict",
        json={"rainfall_intensity_mm_hr": 75, "rainfall_duration_hours": 8, "water_level_m": 4.9},
        headers=admin_headers,
    )
    assert prediction.status_code == 200, prediction.text
    result = prediction.json()
    assert result["predicted_risk"] in {"LOW", "MODERATE", "HIGH", "CRITICAL"}
    assert abs(sum(result["probabilities"].values()) - 1.0) < 0.01

    stored = client.post(
        "/api/predictions/run?engine=ml",
        json={"rainfall_intensity_mm_hr": 75, "water_level_m": 4.9, "flood_stage_m": 4.5},
        headers=admin_headers,
    )
    assert stored.status_code == 200, stored.text
    stored_body = stored.json()
    assert stored_body["data_provenance"] == "ML-INFERRED"
    assert stored_body["model"]["synthetic"] is body["synthetic"]
    assert stored_body["engine"].startswith("ml-")


def test_ingest_requires_role_and_is_idempotent(client: TestClient, admin_headers, viewer_headers, station):
    unauthorised = client.post("/api/ingest/readings", json={"readings": [_reading(station)]})
    assert unauthorised.status_code == 401

    forbidden = client.post(
        "/api/ingest/readings", json={"readings": [_reading(station)]}, headers=viewer_headers
    )
    assert forbidden.status_code == 403

    first = client.post(
        "/api/ingest/readings", json={"readings": [_reading(station)]}, headers=admin_headers
    )
    assert first.status_code == 200, first.text
    assert first.json()["accepted"] == 1
    assert first.json()["duplicates"] == 0

    replay = client.post(
        "/api/ingest/readings", json={"readings": [_reading(station)]}, headers=admin_headers
    )
    assert replay.status_code == 200
    assert replay.json()["accepted"] == 0
    assert replay.json()["duplicates"] == 1

    future = _reading(station, recorded_at="2099-01-01T00:00:00+00:00", external_id="future-1")
    rejected = client.post(
        "/api/ingest/readings", json={"readings": [future]}, headers=admin_headers
    )
    assert rejected.status_code == 200
    assert rejected.json()["rejected"] == 1

    receipts = client.get("/api/ingest/receipts", headers=admin_headers)
    assert receipts.status_code == 200
    assert receipts.json()["total"] == 2


def test_ingest_requires_timezone(client: TestClient, admin_headers, station):
    naive = _reading(station, recorded_at="2026-11-20T09:30:00", external_id="naive-1")
    response = client.post(
        "/api/ingest/readings", json={"readings": [naive]}, headers=admin_headers
    )
    assert response.status_code == 422


def test_notification_dispatch_is_sandboxed_and_idempotent(client: TestClient, admin_headers, viewer_headers):
    status = client.get("/api/notifications/status")
    assert status.status_code == 200
    assert status.json()["providers"]["email"]["live_ready"] is False

    payload = {
        "alert_ref": "FS-DEMO-TEST-1",
        "channel": "EMAIL",
        "recipient": "duty.officer@example.org",
        "subject": "Sandbox test advisory",
        "body": "This is an automated sandbox delivery test.",
    }
    first = client.post("/api/notifications/dispatch", json=payload, headers=admin_headers)
    assert first.status_code == 201, first.text
    body = first.json()
    assert body["created"] is True
    assert body["notification"]["status"] == "SENT"
    assert body["notification"]["provenance"] == "SANDBOX"
    assert "outbox" in body["notification"]["provider"]

    duplicate = client.post("/api/notifications/dispatch", json=payload, headers=admin_headers)
    assert duplicate.status_code == 201
    assert duplicate.json()["created"] is False
    assert duplicate.json()["notification"]["id"] == body["notification"]["id"]

    forbidden = client.post("/api/notifications/dispatch", json=payload, headers=viewer_headers)
    assert forbidden.status_code == 403

    sms = client.post(
        "/api/notifications/dispatch",
        json={**payload, "channel": "SMS", "recipient": "+911234567890", "alert_ref": "FS-DEMO-SMS"},
        headers=admin_headers,
    )
    assert sms.status_code == 201
    assert sms.json()["notification"]["provider"] == "mock-sms-sink"

    history = client.get("/api/notifications/history", headers=admin_headers)
    assert history.status_code == 200
    assert history.json()["total"] == 2
    assert len(history.json()["items"][0]["deliveries"]) == 1

    invalid_email = client.post(
        "/api/notifications/dispatch",
        json={**payload, "recipient": "not-an-email", "alert_ref": "FS-BAD"},
        headers=admin_headers,
    )
    assert invalid_email.status_code == 422


def test_refresh_rotation_and_reuse_detection(client: TestClient, admin):
    login = client.post("/api/auth/login", json={"username": "admin", "password": "Admin@123"})
    assert login.status_code == 200
    first_refresh = login.json()["refresh_token"]
    assert first_refresh

    rotated = client.post("/api/auth/refresh", json={"refresh_token": first_refresh})
    assert rotated.status_code == 200, rotated.text
    second_refresh = rotated.json()["refresh_token"]
    assert second_refresh != first_refresh

    replay = client.post("/api/auth/refresh", json={"refresh_token": first_refresh})
    assert replay.status_code == 401
    assert "already used" in replay.json()["detail"].lower()

    # Family-wide revocation means the rotated token is also invalid.
    after_reuse = client.post("/api/auth/refresh", json={"refresh_token": second_refresh})
    assert after_reuse.status_code == 401


def test_login_lockout_after_repeated_failures(client: TestClient, admin):
    for _ in range(5):
        response = client.post(
            "/api/auth/login", json={"username": "admin", "password": "definitely-wrong"}
        )
        assert response.status_code == 401
    locked = client.post(
        "/api/auth/login", json={"username": "admin", "password": "Admin@123"}
    )
    assert locked.status_code == 423
    assert "Retry-After" in {key.title() for key in locked.headers.keys()}


def test_security_status_requires_admin(client: TestClient, admin_headers, viewer_headers):
    forbidden = client.get("/api/auth/security/status", headers=viewer_headers)
    assert forbidden.status_code == 403
    response = client.get("/api/auth/security/status", headers=admin_headers)
    assert response.status_code == 200
    body = response.json()
    assert body["refresh_rotation"] is True
    assert body["distributed_limiter"] is False


def test_platform_status_snapshot(client: TestClient):
    response = client.get("/api/system/status")
    assert response.status_code == 200
    body = response.json()
    for capability in (
        "postgis",
        "machine_learning",
        "live_data",
        "notifications",
        "ingestion",
        "security",
    ):
        assert capability in body["capabilities"]
    assert body["capabilities"]["security"]["status"] == "IMPLEMENTED AND VERIFIED"


def test_sensor_freshness_is_reported(client: TestClient, station, db_session):
    db_session.add(
        SensorReading(
            station_id=station.id,
            water_level_m=3.1,
            discharge_m3s=40,
            rate_of_rise_m_hr=0.1,
            rainfall_mm=2,
            rainfall_intensity_mm_hr=1,
            soil_moisture_pct=60,
            source="MANUAL",
            recorded_at=datetime.now(timezone.utc),
        )
    )
    db_session.commit()
    response = client.get("/api/data-sources/health")
    assert response.status_code == 200
    body = response.json()
    assert body["sensor_freshness"]["status"] == "FRESH"
    assert body["overall"] in {"OK", "ATTENTION"}


def test_postgis_library_load_failure_degrades_to_fallback():
    """A registered extension whose DLL is blocked must not break the API."""

    class _Dialect:
        name = "postgresql"

    class _Url:
        @staticmethod
        def render_as_string(hide_password: bool = True) -> str:
            return "postgresql://redacted"

    class _Bind:
        dialect = _Dialect()
        url = _Url()

    class _BrokenSession:
        def get_bind(self):
            return _Bind()

        def execute(self, *args, **kwargs):
            if "pg_extension" in str(args[0]):
                return type("Result", (), {"scalar": staticmethod(lambda: True)})()
            raise RuntimeError("could not load library postgis-3.dll")

    capability = detect_spatial_capability(_BrokenSession(), use_cache=False)
    assert capability.storage_mode == "geojson-fallback"
    assert capability.postgis_installed is True
    assert "could not be loaded" in capability.reason
