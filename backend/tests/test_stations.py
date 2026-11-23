from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import MonitoringStation


def _station_payload(code: str = "FS-T01") -> dict:
    return {
        "code": code,
        "name": "Test Gauge Station",
        "latitude": 21.145,
        "longitude": 79.088,
        "river_name": "Test River",
        "district": "Test District",
        "catchment_area_km2": 22.4,
        "alert_stage_m": 3.0,
        "flood_stage_m": 4.2,
        "major_flood_stage_m": 5.1,
        "historical_crest_m": 5.8,
        "status": "ACTIVE",
    }


def test_station_crud_and_reading_flow(client: TestClient, db_session: Session, admin_headers, viewer_headers):
    created = client.post("/api/stations", json=_station_payload(), headers=admin_headers)
    assert created.status_code == 201, created.text
    station = created.json()
    station_id = station["id"]
    assert station["code"] == "FS-T01"

    listed = client.get("/api/stations")
    assert listed.status_code == 200
    assert listed.json()["total"] == 1

    detail = client.get(f"/api/stations/{station_id}")
    assert detail.status_code == 200
    assert detail.json()["name"] == "Test Gauge Station"

    updated = client.put(
        f"/api/stations/{station_id}",
        json={"name": "Renamed Test Station", "status": "MAINTENANCE"},
        headers=admin_headers,
    )
    assert updated.status_code == 200
    assert updated.json()["name"] == "Renamed Test Station"
    assert updated.json()["status"] == "MAINTENANCE"

    reading = client.post(
        f"/api/stations/{station_id}/readings",
        json={
            "water_level_m": 3.8,
            "discharge_m3s": 72.5,
            "rate_of_rise_m_hr": 0.16,
            "rainfall_mm": 18.2,
            "rainfall_intensity_mm_hr": 12.0,
            "soil_moisture_pct": 74,
            "source": "MANUAL",
        },
        headers=admin_headers,
    )
    assert reading.status_code == 201, reading.text
    assert reading.json()["station_name"] == "Renamed Test Station"

    readings = client.get(f"/api/stations/{station_id}/readings?hours=24")
    assert readings.status_code == 200
    assert readings.json()["total"] == 1
    assert readings.json()["items"][0]["water_level_m"] == 3.8

    forbidden = client.post("/api/stations", json=_station_payload("FS-T02"), headers=viewer_headers)
    assert forbidden.status_code == 403

    duplicate = client.post("/api/stations", json=_station_payload(), headers=admin_headers)
    assert duplicate.status_code == 409

    deleted = client.delete(f"/api/stations/{station_id}", headers=admin_headers)
    assert deleted.status_code == 200
    assert db_session.query(MonitoringStation).count() == 0
    assert client.get(f"/api/stations/{station_id}").status_code == 404


def test_station_validation_rejects_invalid_coordinates(client: TestClient, admin_headers):
    payload = _station_payload("FS-BAD")
    payload["latitude"] = 200
    response = client.post("/api/stations", json=payload, headers=admin_headers)
    assert response.status_code == 422


def test_reading_validation_rejects_negative_values(client: TestClient, admin_headers):
    station = client.post("/api/stations", json=_station_payload("FS-V01"), headers=admin_headers).json()
    response = client.post(
        f"/api/stations/{station['id']}/readings",
        json={"water_level_m": -1, "soil_moisture_pct": 50},
        headers=admin_headers,
    )
    assert response.status_code == 422


def test_sensor_reading_endpoint_and_csv_export(client: TestClient, admin_headers):
    station = client.post("/api/stations", json=_station_payload("FS-CSV"), headers=admin_headers).json()
    created = client.post(
        "/api/sensor-readings",
        json={"station_id": station["id"], "water_level_m": 2.4, "rainfall_mm": 5.1},
        headers=admin_headers,
    )
    assert created.status_code == 201

    listed = client.get("/api/sensor-readings?hours=24")
    assert listed.status_code == 200
    assert listed.json()["total"] == 1

    exported = client.get(f"/api/sensor-readings/export?station_id={station['id']}&hours=24")
    assert exported.status_code == 200
    assert "text/csv" in exported.headers["content-type"]
    assert "station_code" in exported.text
