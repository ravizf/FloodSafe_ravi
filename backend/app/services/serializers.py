from app.models import (
    CitizenReport,
    EmergencyAdvisory,
    FloodZone,
    Incident,
    MonitoringStation,
    ResponseUnit,
    SensorReading,
    Shelter,
)
from app.schemas.advisory import AdvisoryOut
from app.schemas.citizen import CitizenReportOut
from app.schemas.operations import IncidentOut, ShelterOut, UnitOut
from app.schemas.station import ReadingOut, StationOut


def station_out(station: MonitoringStation, latest: SensorReading | None = None) -> StationOut:
    data = StationOut.model_validate(station)
    if latest:
        data.latest_water_level_m = latest.water_level_m
        data.latest_rainfall_mm = latest.rainfall_mm
        data.latest_rate_of_rise_m_hr = latest.rate_of_rise_m_hr
        data.latest_soil_moisture_pct = latest.soil_moisture_pct
        data.latest_reading_at = latest.recorded_at
    return data


def reading_out(reading: SensorReading) -> ReadingOut:
    data = ReadingOut.model_validate(reading)
    if reading.station:
        data.station_name = reading.station.name
        data.station_code = reading.station.code
    return data


def shelter_out(shelter: Shelter) -> ShelterOut:
    return ShelterOut(
        id=shelter.id,
        name=shelter.name,
        address=shelter.address,
        latitude=shelter.latitude,
        longitude=shelter.longitude,
        capacity=shelter.capacity,
        occupied=shelter.occupied,
        available_capacity=shelter.available_capacity,
        has_medical=shelter.has_medical,
        has_generator=shelter.has_generator,
        is_accessible=shelter.is_accessible,
        status=shelter.status,
        notes=shelter.notes,
        updated_at=shelter.updated_at,
    )


def unit_out(unit: ResponseUnit) -> UnitOut:
    data = UnitOut.model_validate(unit)
    data.assigned_zone_name = unit.assigned_zone.name if unit.assigned_zone else None
    return data


def incident_out(incident: Incident) -> IncidentOut:
    data = IncidentOut.model_validate(incident)
    data.zone_name = incident.zone.name if incident.zone else None
    return data


def advisory_out(advisory: EmergencyAdvisory) -> AdvisoryOut:
    data = AdvisoryOut.model_validate(advisory)
    data.zone_name = advisory.zone.name if advisory.zone else None
    return data


def citizen_report_out(report: CitizenReport) -> CitizenReportOut:
    data = CitizenReportOut.model_validate(report)
    data.zone_name = report.zone.name if report.zone else None
    return data


def zone_feature(zone: FloodZone) -> dict:
    return {
        "type": "Feature",
        "geometry": zone.geometry_geojson,
        "properties": {
            "feature_type": "flood_zone",
            "id": zone.id,
            "code": zone.code,
            "name": zone.name,
            "risk_level": zone.risk_level,
            "risk_score": zone.risk_score,
            "population": zone.population,
            "area_km2": zone.area_km2,
            "elevation_m": zone.elevation_m,
            "drainage_capacity_index": zone.drainage_capacity_index,
            "land_use": zone.land_use,
            "data_source": zone.data_source,
            "description": zone.description,
        },
    }
