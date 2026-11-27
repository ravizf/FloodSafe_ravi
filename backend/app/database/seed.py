"""Idempotent demonstration seed data.

All values are synthetic and geographically approximate coordinates for a
DEMO basin around Nagpur, India. They are not surveyed, official, or live.
No real personal information is used.
"""

from __future__ import annotations

import math
import random
from datetime import datetime, timedelta, timezone

from app.core.config import settings
from app.core.security import hash_password
from app.database.session import SessionLocal
from app.models import (
    CitizenReport,
    EmergencyAdvisory,
    EvacuationRoute,
    FloodPrediction,
    FloodZone,
    Incident,
    MonitoringStation,
    RainfallRecord,
    ResponseUnit,
    SensorReading,
    Shelter,
    SimulationRun,
    User,
)
from app.prediction.engine import assess, simulate
from app.schemas.prediction import RiskInput, SimulationInput

NOW = datetime.now(timezone.utc)
RNG = random.Random(20261106)

ZONE_DATA = [
    {
        "code": "Z-AMB",
        "name": "Ambazari Lakeside",
        "risk_level": "CRITICAL",
        "risk_score": 88.0,
        "population": 18500,
        "area_km2": 2.4,
        "centroid_lat": 21.1325,
        "centroid_lon": 79.0455,
        "elevation_m": 285,
        "drainage_capacity_index": 32,
        "land_use": "Dense residential / lakefront",
        "description": "Low-lying lakefront wards with constrained outfall. Demo polygon only.",
    },
    {
        "code": "Z-NGR",
        "name": "Nag River Confluence",
        "risk_level": "CRITICAL",
        "risk_score": 82.0,
        "population": 24700,
        "area_km2": 3.1,
        "centroid_lat": 21.1465,
        "centroid_lon": 79.0806,
        "elevation_m": 278,
        "drainage_capacity_index": 38,
        "land_use": "Mixed commercial / informal settlement",
        "description": "Confluence area with limited channel capacity in the demonstration dataset.",
    },
    {
        "code": "Z-PIL",
        "name": "Pili River Belt",
        "risk_level": "HIGH",
        "risk_score": 71.0,
        "population": 21000,
        "area_km2": 4.2,
        "centroid_lat": 21.1590,
        "centroid_lon": 79.1240,
        "elevation_m": 272,
        "drainage_capacity_index": 45,
        "land_use": "Residential / light industrial",
        "description": "Broad floodplain belt along the Pili River demonstration corridor.",
    },
    {
        "code": "Z-MAH",
        "name": "Mahanadi Floodplain",
        "risk_level": "HIGH",
        "risk_score": 66.0,
        "population": 15200,
        "area_km2": 3.8,
        "centroid_lat": 21.1675,
        "centroid_lon": 79.1470,
        "elevation_m": 268,
        "drainage_capacity_index": 48,
        "land_use": "Peri-urban / open land",
        "description": "Downstream floodplain with agricultural and peri-urban land use.",
    },
    {
        "code": "Z-DHA",
        "name": "Dharampeth Lowlands",
        "risk_level": "MODERATE",
        "risk_score": 52.0,
        "population": 12000,
        "area_km2": 1.9,
        "centroid_lat": 21.1380,
        "centroid_lon": 79.0620,
        "elevation_m": 292,
        "drainage_capacity_index": 62,
        "land_use": "Dense residential",
        "description": "Urban lowland with local drainage bottlenecks in this scenario.",
    },
    {
        "code": "Z-PAR",
        "name": "Pardi Nala Corridor",
        "risk_level": "MODERATE",
        "risk_score": 47.0,
        "population": 16800,
        "area_km2": 2.7,
        "centroid_lat": 21.1680,
        "centroid_lon": 79.1120,
        "elevation_m": 280,
        "drainage_capacity_index": 58,
        "land_use": "Mixed residential / industrial",
        "description": "Nala corridor with moderate drainage deficiency in the demo model.",
    },
    {
        "code": "Z-MAN",
        "name": "Mankapur Fringe",
        "risk_level": "LOW",
        "risk_score": 28.0,
        "population": 7600,
        "area_km2": 1.5,
        "centroid_lat": 21.1880,
        "centroid_lon": 79.0700,
        "elevation_m": 300,
        "drainage_capacity_index": 78,
        "land_use": "Peri-urban residential",
        "description": "Relatively elevated fringe ward in the synthetic dataset.",
    },
    {
        "code": "Z-SAK",
        "name": "Sakkardara Catchment",
        "risk_level": "LOW",
        "risk_score": 21.0,
        "population": 9800,
        "area_km2": 2.0,
        "centroid_lat": 21.1230,
        "centroid_lon": 79.0870,
        "elevation_m": 295,
        "drainage_capacity_index": 82,
        "land_use": "Residential / institutional",
        "description": "Demo catchment with comparatively better drainage capacity.",
    },
]

STATION_DATA = [
    {
        "code": "FS-AMB",
        "name": "Ambazari Lake Inflow",
        "latitude": 21.1325,
        "longitude": 79.0455,
        "river_name": "Ambazari overflow",
        "district": "Demo West",
        "catchment_area_km2": 18.4,
        "alert_stage_m": 3.2,
        "flood_stage_m": 4.6,
        "major_flood_stage_m": 5.5,
        "historical_crest_m": 5.92,
        "status": "ACTIVE",
        "target_level": 5.12,
        "risk_level": "CRITICAL",
    },
    {
        "code": "FS-NGR",
        "name": "Nag River at Sitabuldi",
        "latitude": 21.1465,
        "longitude": 79.0806,
        "river_name": "Nag River",
        "district": "Demo Central",
        "catchment_area_km2": 42.7,
        "alert_stage_m": 3.0,
        "flood_stage_m": 4.4,
        "major_flood_stage_m": 5.2,
        "historical_crest_m": 5.64,
        "status": "ACTIVE",
        "target_level": 4.95,
        "risk_level": "CRITICAL",
    },
    {
        "code": "FS-PIL",
        "name": "Pili River at Kalamna",
        "latitude": 21.1590,
        "longitude": 79.1240,
        "river_name": "Pili River",
        "district": "Demo East",
        "catchment_area_km2": 56.2,
        "alert_stage_m": 3.3,
        "flood_stage_m": 4.3,
        "major_flood_stage_m": 5.1,
        "historical_crest_m": 5.48,
        "status": "ACTIVE",
        "target_level": 4.62,
        "risk_level": "HIGH",
    },
    {
        "code": "FS-MAH",
        "name": "Mahanadi at Bharatwada",
        "latitude": 21.1675,
        "longitude": 79.1470,
        "river_name": "Mahanadi tributary",
        "district": "Demo East",
        "catchment_area_km2": 71.5,
        "alert_stage_m": 3.4,
        "flood_stage_m": 4.4,
        "major_flood_stage_m": 5.3,
        "historical_crest_m": 5.72,
        "status": "ACTIVE",
        "target_level": 4.35,
        "risk_level": "HIGH",
    },
    {
        "code": "FS-DHA",
        "name": "Dharampeth Drain Outfall",
        "latitude": 21.1380,
        "longitude": 79.0620,
        "river_name": "Nag River tributary",
        "district": "Demo West",
        "catchment_area_km2": 9.8,
        "alert_stage_m": 2.4,
        "flood_stage_m": 3.6,
        "major_flood_stage_m": 4.5,
        "historical_crest_m": 4.88,
        "status": "ACTIVE",
        "target_level": 2.95,
        "risk_level": "MODERATE",
    },
    {
        "code": "FS-PAR",
        "name": "Pardi Nala Gauge",
        "latitude": 21.1680,
        "longitude": 79.1120,
        "river_name": "Pardi Nala",
        "district": "Demo North-East",
        "catchment_area_km2": 13.6,
        "alert_stage_m": 2.8,
        "flood_stage_m": 3.9,
        "major_flood_stage_m": 4.8,
        "historical_crest_m": 5.03,
        "status": "MAINTENANCE",
        "target_level": 3.55,
        "risk_level": "MODERATE",
    },
    {
        "code": "FS-MAN",
        "name": "Mankapur Check Dam",
        "latitude": 21.1880,
        "longitude": 79.0700,
        "river_name": "Mankapur Nala",
        "district": "Demo North",
        "catchment_area_km2": 8.3,
        "alert_stage_m": 2.0,
        "flood_stage_m": 3.2,
        "major_flood_stage_m": 4.1,
        "historical_crest_m": 4.42,
        "status": "ACTIVE",
        "target_level": 2.10,
        "risk_level": "LOW",
    },
    {
        "code": "FS-SAK",
        "name": "Sakkardara Lake Gauge",
        "latitude": 21.1230,
        "longitude": 79.0870,
        "river_name": "Sakkardara overflow",
        "district": "Demo South",
        "catchment_area_km2": 6.7,
        "alert_stage_m": 1.8,
        "flood_stage_m": 2.9,
        "major_flood_stage_m": 3.8,
        "historical_crest_m": 4.11,
        "status": "OFFLINE",
        "target_level": 1.35,
        "risk_level": "LOW",
    },
]

SHELTER_DATA = [
    ("Demo Civic Community Hall", "Ward 12, Demo City", 21.1420, 79.0730, 420, 268, True, True, True, "OPEN"),
    ("Demo North Higher Secondary School", "Ward 4, Demo City", 21.1760, 79.0820, 300, 300, False, True, True, "FULL"),
    ("Demo East Sports Complex", "Ward 21, Demo City", 21.1540, 79.1380, 650, 214, True, True, True, "OPEN"),
    ("Demo Riverside Relief Centre", "Ward 7, Demo City", 21.1360, 79.0520, 250, 142, False, False, True, "OPEN"),
    ("Demo South Municipal School", "Ward 28, Demo City", 21.1170, 79.0910, 180, 96, False, True, False, "OPEN"),
    ("Demo West Health Centre Annexe", "Ward 9, Demo City", 21.1290, 79.0600, 140, 68, True, True, True, "OPEN"),
    ("Demo Industrial Training Institute", "Ward 18, Demo City", 21.1620, 79.1010, 220, 0, False, False, True, "CLOSED"),
]

UNIT_DATA = [
    ("RU-01", "Swift-water rescue", "ASSIGNED", "Z-AMB", 21.1290, 79.0470, 8),
    ("RU-02", "Medical response", "AVAILABLE", None, 21.1450, 79.0850, 6),
    ("RU-03", "Evacuation transport", "EN_ROUTE", "Z-NGR", 21.1500, 79.0830, 10),
    ("RU-04", "Debris clearance", "AVAILABLE", None, 21.1700, 79.1100, 7),
    ("RU-05", "Drone reconnaissance", "AVAILABLE", None, 21.1550, 79.0950, 4),
    ("RU-06", "Shelter support", "ASSIGNED", "Z-PIL", 21.1580, 79.1270, 12),
    ("RU-07", "Water quality team", "OFFLINE", None, 21.1200, 79.0800, 5),
    ("RU-08", "Emergency communications", "AVAILABLE", None, 21.1490, 79.0910, 4),
]

ROUTE_DATA = [
    ("North Ridge Evacuation", "Ambazari Lakeside", "Demo North Shelter", 21.1325, 79.0455, 21.1760, 79.0820, 5.8, "OPEN", "MODERATE"),
    ("Central High Street Corridor", "Nag River Confluence", "Demo Civic Community Hall", 21.1465, 79.0806, 21.1420, 79.0730, 2.1, "RESTRICTED", "HIGH"),
    ("Eastern Bypass", "Pili River Belt", "Demo East Sports Complex", 21.1590, 79.1240, 21.1540, 79.1380, 3.4, "OPEN", "LOW"),
    ("South Ridge Route", "Sakkardara Catchment", "Demo South Municipal School", 21.1230, 79.0870, 21.1170, 79.0910, 2.7, "OPEN", "LOW"),
    ("Mahanadi Low Road", "Mahanadi Floodplain", "Demo North Ridge", 21.1675, 79.1470, 21.1800, 79.1350, 4.9, "BLOCKED", "CRITICAL"),
]


def _polygon(lat: float, lon: float, dlat: float = 0.011, dlon: float = 0.014) -> dict:
    return {
        "type": "Polygon",
        "coordinates": [[
            [lon - dlon, lat - dlat],
            [lon + dlon * 0.85, lat - dlat],
            [lon + dlon, lat + dlat * 0.65],
            [lon + dlon * 0.2, lat + dlat],
            [lon - dlon * 0.9, lat + dlat * 0.8],
            [lon - dlon, lat - dlat],
        ]],
    }


def _line(start: tuple[float, float], end: tuple[float, float], bend: float = 0.002) -> dict:
    return {
        "type": "LineString",
        "coordinates": [
            [start[1], start[0]],
            [(start[1] + end[1]) / 2 + bend, (start[0] + end[0]) / 2 + bend / 2],
            [end[1], end[0]],
        ],
    }


def _seed_users(db) -> None:
    users = [
        (
            "admin",
            "admin@floodsafe.demo",
            "System Administrator",
            settings.seed_admin_password,
            "ADMIN",
        ),
        (
            "responder",
            "responder@floodsafe.demo",
            "Demo Emergency Responder",
            settings.seed_responder_password,
            "RESPONDER",
        ),
        (
            "viewer",
            "viewer@floodsafe.demo",
            "Demo Public Viewer",
            settings.seed_viewer_password,
            "VIEWER",
        ),
    ]
    for username, email, full_name, password, role in users:
        if not db.query(User).filter(User.username == username).first():
            db.add(
                User(
                    username=username,
                    email=email,
                    full_name=full_name,
                    hashed_password=hash_password(password),
                    role=role,
                )
            )
    db.commit()


def _seed_zones(db) -> dict[str, FloodZone]:
    zones: dict[str, FloodZone] = {}
    for item in ZONE_DATA:
        zone = db.query(FloodZone).filter(FloodZone.code == item["code"]).first()
        if not zone:
            payload = {key: value for key, value in item.items()}
            payload["geometry_geojson"] = _polygon(item["centroid_lat"], item["centroid_lon"])
            payload["data_source"] = "SIMULATED"
            zone = FloodZone(**payload)
            db.add(zone)
        zones[item["code"]] = zone
    db.commit()
    return zones


def _seed_stations(db) -> dict[str, MonitoringStation]:
    stations: dict[str, MonitoringStation] = {}
    for item in STATION_DATA:
        station = db.query(MonitoringStation).filter(MonitoringStation.code == item["code"]).first()
        if not station:
            data = {key: value for key, value in item.items() if key not in ("target_level", "risk_level")}
            station = MonitoringStation(**data, installed_at=NOW - timedelta(days=420), last_updated=NOW)
            db.add(station)
        stations[item["code"]] = station
    db.commit()
    return stations


def _seed_readings(db, stations: dict[str, MonitoringStation]) -> None:
    if db.query(SensorReading).count() > 0:
        return
    for station_item in STATION_DATA:
        station = stations[station_item["code"]]
        target = station_item["target_level"]
        start_level = max(target * 0.68, 0.6)
        for index in range(56):
            hours_ago = (55 - index) * 3
            recorded = NOW - timedelta(hours=hours_ago)
            progress = index / 55
            wave = math.sin(index / 4.1) * 0.12
            rain_pulse = max(0.0, math.sin((index - 30) / 5)) * 32
            rainfall = round(rain_pulse + RNG.uniform(0, 2.5), 1)
            level = round(max(0.2, start_level + (target - start_level) * progress + wave), 2)
            rise = round((target - start_level) / 55 / 3 + RNG.uniform(-0.05, 0.10), 3)
            db.add(
                SensorReading(
                    station_id=station.id,
                    water_level_m=level,
                    discharge_m3s=round(max(2.0, level * 22 + RNG.uniform(-6, 10)), 1),
                    rate_of_rise_m_hr=rise,
                    rainfall_mm=rainfall,
                    rainfall_intensity_mm_hr=round(rainfall * 4, 1),
                    soil_moisture_pct=round(min(100, 54 + progress * 28 + RNG.uniform(-4, 5)), 1),
                    temperature_c=round(26 + RNG.uniform(-2, 3), 1),
                    source="SIMULATED",
                    source_detail="FloodSafe seed generator",
                    recorded_at=recorded,
                )
            )
        station.last_updated = NOW - timedelta(minutes=8)
    db.commit()


def _seed_rainfall(db, stations: dict[str, MonitoringStation]) -> None:
    if db.query(RainfallRecord).count() > 0:
        return
    for station in stations.values():
        for index in range(18):
            recorded = NOW - timedelta(hours=index * 3)
            intensity = round(max(0, 12 + 20 * math.sin(index / 4) + RNG.uniform(-4, 5)), 1)
            db.add(
                RainfallRecord(
                    station_id=station.id,
                    rainfall_mm=round(intensity * 3, 1),
                    duration_hours=3,
                    intensity_mm_hr=intensity,
                    source="SIMULATED",
                    source_detail="FloodSafe seed rainfall generator",
                    recorded_at=recorded,
                )
            )
    db.commit()


def _seed_operations(db, zones: dict[str, FloodZone]) -> None:
    if db.query(Shelter).count() == 0:
        for name, address, lat, lon, capacity, occupied, medical, generator, accessible, status in SHELTER_DATA:
            db.add(
                Shelter(
                    name=name,
                    address=address,
                    latitude=lat,
                    longitude=lon,
                    capacity=capacity,
                    occupied=occupied,
                    has_medical=medical,
                    has_generator=generator,
                    is_accessible=accessible,
                    status=status,
                    notes="Demonstration shelter record. Not a real facility listing.",
                )
            )
        db.commit()

    if db.query(ResponseUnit).count() == 0:
        for unit_code, unit_type, status, zone_code, lat, lon, personnel in UNIT_DATA:
            zone = zones.get(zone_code) if zone_code else None
            db.add(
                ResponseUnit(
                    unit_code=unit_code,
                    unit_type=unit_type,
                    status=status,
                    assigned_zone_id=zone.id if zone else None,
                    latitude=lat,
                    longitude=lon,
                    personnel_count=personnel,
                    contact_channel="DEMO radio net",
                )
            )
        db.commit()

    if db.query(EvacuationRoute).count() == 0:
        for name, start, end, slat, slon, elat, elon, distance, status, risk in ROUTE_DATA:
            db.add(
                EvacuationRoute(
                    route_name=name,
                    start_point=start,
                    end_point=end,
                    start_lat=slat,
                    start_lon=slon,
                    end_lat=elat,
                    end_lon=elon,
                    distance_km=distance,
                    status=status,
                    risk_level=risk,
                    geometry_geojson=_line((slat, slon), (elat, elon)),
                    notes="Demonstration corridor; not a surveyed evacuation route.",
                )
            )
        db.commit()

    if db.query(Incident).count() == 0:
        checklist = [
            {"key": "shelter_capacity", "label": "Verify shelter capacity", "done": True},
            {"key": "evacuation_routes", "label": "Inspect evacuation routes", "done": True},
            {"key": "monitoring_stations", "label": "Check monitoring stations", "done": False},
            {"key": "response_teams", "label": "Prepare response teams", "done": False},
            {"key": "advisories", "label": "Publish advisories", "done": False},
        ]
        db.add_all(
            [
                Incident(
                    title="Demo flood watch — Nag River corridor",
                    incident_type="FLOOD_WATCH",
                    zone_id=zones["Z-NGR"].id,
                    severity="SEVERE",
                    status="OPEN",
                    description="Synthetic operations incident used to demonstrate the checklist workflow.",
                    checklist=[dict(item) for item in checklist],
                    assigned_to="Demo Emergency Responder",
                ),
                Incident(
                    title="Demo drainage blockage inspection",
                    incident_type="DRAINAGE",
                    zone_id=zones["Z-DHA"].id,
                    severity="MODERATE",
                    status="IN_PROGRESS",
                    description="Synthetic inspection task for the Dharampeth lowland demo zone.",
                    checklist=[
                        {"key": "shelter_capacity", "label": "Verify shelter capacity", "done": False},
                        {"key": "evacuation_routes", "label": "Inspect evacuation routes", "done": True},
                        {"key": "monitoring_stations", "label": "Check monitoring stations", "done": True},
                        {"key": "response_teams", "label": "Prepare response teams", "done": False},
                        {"key": "advisories", "label": "Publish advisories", "done": False},
                    ],
                    assigned_to="Demo Emergency Responder",
                ),
            ]
        )
        db.commit()


def _seed_advisories(db, zones: dict[str, FloodZone]) -> None:
    if db.query(EmergencyAdvisory).count() > 0:
        return
    advisories = [
        EmergencyAdvisory(
            identifier="FS-DEMO-20261106-001",
            zone_id=zones["Z-AMB"].id,
            severity="EXTREME",
            headline="DEMO: Evacuate low-lying Ambazari lakeside wards",
            description=(
                "DEMONSTRATION ADVISORY. Synthetic scenario indicates a critical flood risk in the "
                "Ambazari lakeside demonstration zone. This is not a real public warning."
            ),
            instruction=(
                "Move to the Demo Civic Community Hall or higher ground. Avoid the lakeside road. "
                "Follow only verified local official instructions."
            ),
            headline_hi="डेमो: अंबाजरी झील के निचले इलाकों को खाली करें",
            description_hi="यह एक प्रदर्शन चेतावनी है, वास्तविक सार्वजनिक चेतावनी नहीं।",
            instruction_hi="सुरक्षित ऊंचे स्थान या निर्धारित आश्रय स्थल पर जाएं। स्थानीय आधिकारिक निर्देशों का पालन करें।",
            status="ACTIVE",
            is_demo=True,
            issued_by="System Administrator",
            issued_at=NOW - timedelta(hours=2),
            expires_at=NOW + timedelta(hours=10),
        ),
        EmergencyAdvisory(
            identifier="FS-DEMO-20261106-002",
            zone_id=zones["Z-NGR"].id,
            severity="SEVERE",
            headline="DEMO: Nag River confluence flood watch",
            description=(
                "DEMONSTRATION ADVISORY. Synthetic station data places the confluence zone at high risk. "
                "Not an operational alert."
            ),
            instruction="Avoid riverbank roads. Prepare documents and emergency kit. Monitor demo advisories.",
            headline_hi="डेमो: नाग नदी संगम बाढ़ निगरानी",
            description_hi="यह प्रदर्शन डेटा पर आधारित चेतावनी है।",
            instruction_hi="नदी किनारे की सड़कों से बचें और आपातकालीन किट तैयार रखें।",
            status="ACTIVE",
            is_demo=True,
            issued_by="Demo Emergency Responder",
            issued_at=NOW - timedelta(hours=5),
            expires_at=NOW + timedelta(hours=7),
        ),
        EmergencyAdvisory(
            identifier="FS-DEMO-20261105-003",
            zone_id=zones["Z-PIL"].id,
            severity="MODERATE",
            headline="DEMO: Pili River belt precautionary notice",
            description="DEMONSTRATION ADVISORY. Precautionary synthetic scenario notice for the Pili River belt.",
            instruction="Clear drainage inlets where safe and keep children away from floodwater.",
            headline_hi="डेमो: पिली नदी क्षेत्र के लिए सावधानी सूचना",
            description_hi="यह केवल प्रदर्शन उद्देश्य के लिए है।",
            instruction_hi="जलभराव से दूर रहें और सुरक्षित स्थान पर जाएं।",
            status="ACKNOWLEDGED",
            is_demo=True,
            issued_by="Demo Emergency Responder",
            issued_at=NOW - timedelta(hours=20),
            expires_at=NOW + timedelta(hours=4),
            acknowledged_at=NOW - timedelta(hours=18),
            acknowledged_by="Demo Emergency Responder",
        ),
        EmergencyAdvisory(
            identifier="FS-DEMO-20261104-004",
            zone_id=zones["Z-MAN"].id,
            severity="MINOR",
            headline="DEMO: Mankapur routine monitoring notice",
            description="DEMONSTRATION ADVISORY. Routine synthetic monitoring update.",
            instruction="No action required. Continue to follow official local guidance.",
            headline_hi="डेमो: मनकापुर नियमित निगरानी सूचना",
            description_hi="यह एक प्रदर्शन सूचना है।",
            instruction_hi="किसी कार्रवाई की आवश्यकता नहीं है।",
            status="EXPIRED",
            is_demo=True,
            issued_by="System Administrator",
            issued_at=NOW - timedelta(days=2),
            expires_at=NOW - timedelta(days=1),
        ),
    ]
    db.add_all(advisories)
    db.commit()


def _seed_citizen_reports(db, zones: dict[str, FloodZone]) -> None:
    if db.query(CitizenReport).count() > 0:
        return
    reports = [
        CitizenReport(
            reporter_alias="Anonymous citizen",
            location_text="Demo Ward 12 near community hall",
            latitude=21.1415,
            longitude=79.0741,
            water_depth_cm=38,
            description="Synthetic report: waterlogging near the demo community hall approach road.",
            zone_id=zones["Z-DHA"].id,
            status="VERIFIED",
            reviewed_by="Demo Emergency Responder",
            review_note="Demo verification only.",
            reviewed_at=NOW - timedelta(hours=3),
            created_at=NOW - timedelta(hours=6),
        ),
        CitizenReport(
            reporter_alias="Ward volunteer (demo)",
            location_text="Demo Ward 7 lakeside lane",
            latitude=21.1358,
            longitude=79.0525,
            water_depth_cm=72,
            description="Synthetic report: standing water near the lakeside demo route.",
            zone_id=zones["Z-AMB"].id,
            status="UNVERIFIED",
            created_at=NOW - timedelta(hours=1),
        ),
        CitizenReport(
            reporter_alias="Anonymous citizen",
            location_text="Demo Ward 21 service road",
            latitude=21.1546,
            longitude=79.1372,
            water_depth_cm=18,
            description="Synthetic report: shallow water on a service road near the demo sports complex.",
            zone_id=zones["Z-PIL"].id,
            status="UNVERIFIED",
            created_at=NOW - timedelta(minutes=40),
        ),
        CitizenReport(
            reporter_alias="Anonymous citizen",
            location_text="Demo Ward 30 test entry",
            latitude=21.1105,
            longitude=79.0955,
            water_depth_cm=0,
            description="Synthetic duplicate/test report rejected during demonstration review.",
            zone_id=zones["Z-SAK"].id,
            status="REJECTED",
            reviewed_by="System Administrator",
            review_note="Demo duplicate test entry.",
            reviewed_at=NOW - timedelta(hours=8),
            created_at=NOW - timedelta(hours=10),
        ),
    ]
    db.add_all(reports)
    db.commit()


def _seed_predictions(db, zones: dict[str, FloodZone], stations: dict[str, MonitoringStation]) -> None:
    if db.query(FloodPrediction).count() > 0:
        return
    samples = [
        RiskInput(
            station_id=stations["FS-NGR"].id,
            rainfall_intensity_mm_hr=68,
            rainfall_duration_hours=8,
            water_level_m=4.95,
            rate_of_rise_m_hr=0.28,
            soil_saturation_pct=84,
            elevation_m=278,
            drainage_capacity_index=38,
            land_use_runoff_coefficient=0.72,
            alert_stage_m=3.0,
            flood_stage_m=4.4,
            major_flood_stage_m=5.2,
        ),
        RiskInput(
            station_id=stations["FS-DHA"].id,
            rainfall_intensity_mm_hr=28,
            rainfall_duration_hours=4,
            water_level_m=2.95,
            rate_of_rise_m_hr=0.12,
            soil_saturation_pct=68,
            elevation_m=292,
            drainage_capacity_index=62,
            land_use_runoff_coefficient=0.61,
            alert_stage_m=2.4,
            flood_stage_m=3.6,
            major_flood_stage_m=4.5,
        ),
        RiskInput(
            station_id=stations["FS-MAN"].id,
            rainfall_intensity_mm_hr=10,
            rainfall_duration_hours=2,
            water_level_m=2.1,
            rate_of_rise_m_hr=0.02,
            soil_saturation_pct=42,
            elevation_m=300,
            drainage_capacity_index=78,
            land_use_runoff_coefficient=0.48,
            alert_stage_m=2.0,
            flood_stage_m=3.2,
            major_flood_stage_m=4.1,
        ),
    ]
    zone_list = list(zones.values())
    for index, sample in enumerate(samples):
        station = (
            db.query(MonitoringStation).filter(MonitoringStation.id == sample.station_id).first()
            if sample.station_id
            else None
        )
        result = assess(
            sample,
            zone_list,
            station.latitude if station else None,
            station.longitude if station else None,
        )
        db.add(
            FloodPrediction(
                station_id=sample.station_id,
                inputs=sample.model_dump(mode="json"),
                risk_score=result.risk_score,
                risk_category=result.risk_category,
                factors=[factor.model_dump() for factor in result.factors],
                affected_zones=[zone.model_dump() for zone in result.affected_zones],
                actions=result.actions,
                engine=result.engine,
                data_provenance="SCENARIO",
                created_by="Seed demonstration",
                created_at=NOW - timedelta(hours=(index + 1) * 4),
            )
        )
    db.commit()


def _seed_simulations(db, zones: dict[str, FloodZone]) -> None:
    if db.query(SimulationRun).count() > 0:
        return
    samples = [
        SimulationInput(
            scenario_name="Demo: 6-hour intense monsoon burst",
            rainfall_rate_mm_hr=72,
            storm_duration_hours=6,
            dam_discharge_m3s=140,
            tidal_surge_m=0.2,
            soil_saturation_pct=78,
            base_water_level_m=2.6,
            flood_stage_m=4.5,
            catchment_area_km2=45,
            drainage_capacity_index=48,
            land_use_runoff_coefficient=0.68,
            elevation_m=282,
        ),
        SimulationInput(
            scenario_name="Demo: moderate 3-hour urban shower",
            rainfall_rate_mm_hr=32,
            storm_duration_hours=3,
            dam_discharge_m3s=40,
            tidal_surge_m=0.05,
            soil_saturation_pct=55,
            base_water_level_m=1.9,
            flood_stage_m=4.5,
            catchment_area_km2=28,
            drainage_capacity_index=70,
            land_use_runoff_coefficient=0.52,
            elevation_m=292,
        ),
    ]
    zone_list = list(zones.values())
    for index, sample in enumerate(samples):
        result = simulate(sample, zone_list)
        db.add(
            SimulationRun(
                scenario_name=sample.scenario_name,
                inputs=sample.model_dump(mode="json"),
                risk_score=result.risk_score,
                risk_category=result.risk_category,
                factors=[factor.model_dump() for factor in result.factors],
                affected_zones=[zone.model_dump() for zone in result.affected_zones],
                actions=result.actions,
                timeline=[point.model_dump() for point in result.timeline],
                peak_water_level_m=result.peak_water_level_m,
                runoff_volume_m3=result.runoff_volume_m3,
                engine=result.engine,
                data_provenance="SCENARIO",
                created_by="Seed demonstration",
                created_at=NOW - timedelta(hours=(index + 1) * 8),
            )
        )
    db.commit()


def _populate_postgis_if_available(db) -> None:
    """When PostGIS exists, mirror the portable GeoJSON into geometry columns."""
    from sqlalchemy import text

    try:
        available = db.execute(text("SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname='postgis')")).scalar()
        if not available:
            return
        db.execute(
            text(
                "UPDATE flood_zones SET geom = ST_SetSRID(ST_GeomFromGeoJSON(geometry_geojson::text), 4326) "
                "WHERE geom IS NULL"
            )
        )
        db.commit()
        print("PostGIS geometry columns populated.")
    except Exception as exc:  # noqa: BLE001 - optional enhancement
        db.rollback()
        print(f"PostGIS mirror skipped: {exc}")


def seed_database(force: bool = False) -> dict:
    db = SessionLocal()
    try:
        if db.query(User).count() > 0 and not force:
            print("Seed skipped: database already contains users.")
            return {"seeded": False, "reason": "database already populated"}
        _seed_users(db)
        zones = _seed_zones(db)
        stations = _seed_stations(db)
        _seed_readings(db, stations)
        _seed_rainfall(db, stations)
        _seed_operations(db, zones)
        _seed_advisories(db, zones)
        _seed_citizen_reports(db, zones)
        _seed_predictions(db, zones, stations)
        _seed_simulations(db, zones)
        _populate_postgis_if_available(db)
        print("FloodSafe demonstration data seeded successfully.")
        return {
            "seeded": True,
            "stations": db.query(MonitoringStation).count(),
            "readings": db.query(SensorReading).count(),
            "zones": db.query(FloodZone).count(),
            "shelters": db.query(Shelter).count(),
            "advisories": db.query(EmergencyAdvisory).count(),
        }
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()
