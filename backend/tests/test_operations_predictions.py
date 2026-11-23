from fastapi.testclient import TestClient

from app.models import EmergencyAdvisory

PREDICTION_PAYLOAD = {
    "rainfall_intensity_mm_hr": 78,
    "rainfall_duration_hours": 8,
    "water_level_m": 4.9,
    "rate_of_rise_m_hr": 0.35,
    "soil_saturation_pct": 86,
    "elevation_m": 278,
    "drainage_capacity_index": 38,
    "land_use_runoff_coefficient": 0.75,
    "alert_stage_m": 3.0,
    "flood_stage_m": 4.4,
    "major_flood_stage_m": 5.2,
}


def test_prediction_endpoint_persists_history(client: TestClient, admin_headers, zone):
    response = client.post("/api/predictions/run", json=PREDICTION_PAYLOAD, headers=admin_headers)
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["prediction_id"] is not None
    assert 0 <= result["risk_score"] <= 100
    assert result["risk_category"] in ("LOW", "MODERATE", "HIGH", "CRITICAL")
    assert len(result["factors"]) == 8
    assert "not an operational emergency-warning system" in result["disclaimer"]

    history = client.get("/api/predictions/history", headers=admin_headers)
    assert history.status_code == 200
    assert history.json()["total"] == 1


def test_prediction_requires_authentication(client: TestClient):
    response = client.post("/api/predictions/run", json=PREDICTION_PAYLOAD)
    assert response.status_code == 401


def test_simulation_endpoint_and_history(client: TestClient, admin_headers, zone):
    payload = {
        "scenario_name": "Unit test surge",
        "rainfall_rate_mm_hr": 66,
        "storm_duration_hours": 5,
        "dam_discharge_m3s": 120,
        "tidal_surge_m": 0.25,
        "soil_saturation_pct": 78,
        "base_water_level_m": 2.3,
        "flood_stage_m": 4.5,
        "catchment_area_km2": 42,
        "drainage_capacity_index": 48,
        "land_use_runoff_coefficient": 0.68,
        "elevation_m": 283,
    }
    response = client.post("/api/simulations/run", json=payload, headers=admin_headers)
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["simulation_id"] is not None
    assert len(result["timeline"]) == 18
    assert "SCENARIO" in result["data_provenance"]
    history = client.get("/api/simulations/history", headers=admin_headers)
    assert history.json()["total"] == 1


def test_advisory_creation_bilingual_and_acknowledgement(
    client: TestClient, admin_headers, viewer_headers, zone, db_session
):
    payload = {
        "zone_id": zone.id,
        "severity": "SEVERE",
        "headline": "Test advisory headline",
        "description": "This is a demonstration advisory for an automated test.",
        "instruction": "Move to higher ground and follow verified instructions.",
        "headline_hi": "परीक्षण चेतावनी शीर्षक",
        "description_hi": "यह एक प्रदर्शन चेतावनी है।",
        "instruction_hi": "सुरक्षित स्थान पर जाएं।",
    }
    response = client.post("/api/advisories", json=payload, headers=admin_headers)
    assert response.status_code == 201, response.text
    advisory = response.json()
    assert advisory["is_demo"] is True
    assert advisory["identifier"].startswith("FS-DEMO-")
    assert advisory["headline_hi"] == "परीक्षण चेतावनी शीर्षक"

    acknowledged = client.post(f"/api/advisories/{advisory['id']}/acknowledge", headers=viewer_headers)
    assert acknowledged.status_code == 200
    assert acknowledged.json()["status"] == "ACKNOWLEDGED"
    assert db_session.query(EmergencyAdvisory).count() == 1


def test_advisory_rejects_invalid_severity(client: TestClient, admin_headers):
    response = client.post(
        "/api/advisories",
        json={
            "severity": "APOCALYPTIC",
            "headline": "Invalid severity test",
            "description": "This request should fail schema validation.",
            "instruction": "No action.",
        },
        headers=admin_headers,
    )
    assert response.status_code == 422


def test_citizen_report_flow(client: TestClient, admin_headers):
    created = client.post(
        "/api/citizen-reports",
        json={
            "reporter_alias": "Anonymous citizen",
            "location_text": "Demo test junction",
            "latitude": 21.145,
            "longitude": 79.08,
            "water_depth_cm": 30,
            "description": "Synthetic waterlogging report for the test suite.",
        },
    )
    assert created.status_code == 201
    report = created.json()
    assert report["status"] == "UNVERIFIED"

    reviewed = client.patch(
        f"/api/citizen-reports/{report['id']}",
        json={"status": "VERIFIED", "review_note": "Checked by test responder."},
        headers=admin_headers,
    )
    assert reviewed.status_code == 200
    assert reviewed.json()["status"] == "VERIFIED"
    assert reviewed.json()["reviewed_by"] == "Test Administrator"


def test_operations_crud(client: TestClient, admin_headers, zone):
    shelter = client.post(
        "/api/shelters",
        json={
            "name": "Test Shelter",
            "address": "Demo address",
            "latitude": 21.14,
            "longitude": 79.08,
            "capacity": 100,
            "occupied": 30,
            "has_medical": True,
            "has_generator": True,
            "is_accessible": True,
            "status": "OPEN",
        },
        headers=admin_headers,
    )
    assert shelter.status_code == 201, shelter.text
    assert shelter.json()["available_capacity"] == 70

    shelter_id = shelter.json()["id"]
    updated = client.put(
        f"/api/shelters/{shelter_id}",
        json={"occupied": 55},
        headers=admin_headers,
    )
    assert updated.status_code == 200
    assert updated.json()["available_capacity"] == 45

    invalid = client.put(
        f"/api/shelters/{shelter_id}",
        json={"occupied": 150},
        headers=admin_headers,
    )
    assert invalid.status_code == 422

    incident = client.post(
        "/api/incidents",
        json={"title": "Test incident", "zone_id": zone.id, "severity": "SEVERE"},
        headers=admin_headers,
    )
    assert incident.status_code == 201, incident.text
    assert len(incident.json()["checklist"]) == 5
    incident_id = incident.json()["id"]

    checklist = incident.json()["checklist"]
    checklist[0]["done"] = True
    updated_incident = client.put(
        f"/api/incidents/{incident_id}",
        json={"status": "IN_PROGRESS", "checklist": checklist},
        headers=admin_headers,
    )
    assert updated_incident.status_code == 200
    assert updated_incident.json()["status"] == "IN_PROGRESS"
    assert updated_incident.json()["checklist"][0]["done"] is True
