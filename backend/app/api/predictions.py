from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.constants import DISCLAIMER
from app.core.dependencies import get_current_user
from app.database.session import get_db
from app.models import FloodPrediction, FloodZone, MonitoringStation, SensorReading, SimulationRun, User
from app.prediction.engine import (
    ENGINE_VERSION,
    SIMULATION_ENGINE_VERSION,
    THRESHOLDS,
    WEIGHTS,
    assess,
    simulate,
)
from app.schemas.common import Page
from app.schemas.prediction import (
    MethodologyOut,
    PredictionOut,
    PredictionResult,
    RiskInput,
    SimulationInput,
    SimulationOut,
    SimulationResult,
)

router = APIRouter(tags=["Prediction & Simulation"])


def _station_context(db: Session, station_id: int | None) -> tuple[MonitoringStation | None, SensorReading | None]:
    if not station_id:
        return None, None
    station = db.get(MonitoringStation, station_id)
    if station is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Station not found")
    latest = (
        db.query(SensorReading)
        .filter(SensorReading.station_id == station_id)
        .order_by(SensorReading.recorded_at.desc())
        .first()
    )
    return station, latest


@router.get("/predictions/features", summary="Available model input features")
def prediction_features() -> dict:
    return {
        "features": [
            {"key": "rainfall_intensity_mm_hr", "label": "Rainfall intensity", "unit": "mm/hr"},
            {"key": "rainfall_duration_hours", "label": "Rainfall duration", "unit": "hours"},
            {"key": "water_level_m", "label": "Water level", "unit": "m"},
            {"key": "rate_of_rise_m_hr", "label": "Rate of rise", "unit": "m/hr"},
            {"key": "soil_saturation_pct", "label": "Soil saturation", "unit": "%"},
            {"key": "elevation_m", "label": "Terrain elevation", "unit": "m"},
            {"key": "drainage_capacity_index", "label": "Drainage capacity", "unit": "index 0-100"},
            {"key": "land_use_runoff_coefficient", "label": "Land-use runoff coefficient", "unit": "0-1"},
        ],
        "engine": ENGINE_VERSION,
        "note": "Inputs are combined by a transparent weighted index. No trained ML model is active.",
    }


@router.get("/predictions/methodology", response_model=MethodologyOut, summary="Explain risk methodology")
def methodology() -> MethodologyOut:
    return MethodologyOut(
        name="FloodSafe explainable weighted-index baseline",
        version=ENGINE_VERSION,
        type="Deterministic rule-based weighted index (not machine learning)",
        weights=WEIGHTS,
        thresholds={level: {"min": bounds[0], "max": bounds[1]} for level, bounds in THRESHOLDS.items()},
        normalization={
            "rainfall_intensity": "intensity / 80 mm/hr, clipped 0-1",
            "rainfall_duration": "duration / 48 hours, clipped 0-1",
            "water_level": "(stage / flood_stage) clipped 0-1.25, divided by 1.25",
            "rate_of_rise": "positive rise / 1.0 m/hr, clipped 0-1",
            "soil_saturation": "percent / 100",
            "terrain": "1 - elevation / 500 m, clipped 0-1",
            "drainage": "1 - drainage_capacity_index / 100",
            "land_use": "(runoff_coefficient - 0.05) / 0.90, clipped 0-1",
        },
        limitations=[
            "Weighted-index baseline, not a calibrated hydrodynamic or hydrological forecast.",
            "Weights are transparent engineering assumptions for an academic prototype.",
            "No trained ML model is used; the Scikit-learn pipeline is for future labelled data only.",
            "Affected-zone selection combines stored zone tiers with straight-line proximity, not flood routing.",
            "Results must not be used for real emergency decisions.",
        ],
        ml_status=(
            "No trained production model. A separate Scikit-learn pipeline is included in backend/ml; "
            "it requires a suitable labelled dataset and does not claim validated metrics."
        ),
    )


@router.post("/predictions/run", response_model=PredictionResult, summary="Run explainable risk prediction")
def run_prediction(
    payload: RiskInput,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> PredictionResult:
    station, latest = _station_context(db, payload.station_id)
    data = payload.model_copy()
    if station:
        data.alert_stage_m = station.alert_stage_m
        data.flood_stage_m = station.flood_stage_m
        data.major_flood_stage_m = station.major_flood_stage_m
        if data.water_level_m == 2.5 and latest:
            data.water_level_m = latest.water_level_m
        if data.rate_of_rise_m_hr == 0.1 and latest:
            data.rate_of_rise_m_hr = latest.rate_of_rise_m_hr
        if data.rainfall_intensity_mm_hr == 20 and latest:
            data.rainfall_intensity_mm_hr = latest.rainfall_intensity_mm_hr
        if data.soil_saturation_pct == 55 and latest:
            data.soil_saturation_pct = latest.soil_moisture_pct

    zones = db.query(FloodZone).all()
    result = assess(
        data,
        zones,
        station.latitude if station else None,
        station.longitude if station else None,
    )
    prediction = FloodPrediction(
        station_id=payload.station_id,
        inputs=data.model_dump(mode="json"),
        risk_score=result.risk_score,
        risk_category=result.risk_category,
        factors=[factor.model_dump() for factor in result.factors],
        affected_zones=[zone.model_dump() for zone in result.affected_zones],
        actions=result.actions,
        engine=ENGINE_VERSION,
        data_provenance="SCENARIO",
        created_by=user.full_name,
    )
    db.add(prediction)
    db.commit()
    db.refresh(prediction)
    result.prediction_id = prediction.id
    result.created_at = prediction.created_at
    return result


@router.get("/predictions/history", response_model=Page[PredictionOut], summary="Prediction history")
def prediction_history(
    limit: int = 20,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> Page[PredictionOut]:
    limit = max(1, min(limit, 100))
    rows = db.query(FloodPrediction).order_by(FloodPrediction.created_at.desc()).limit(limit).all()
    total = db.query(FloodPrediction).count()
    return Page(items=[PredictionOut.model_validate(row) for row in rows], total=total)


@router.post("/simulations/run", response_model=SimulationResult, summary="Run conceptual surge scenario")
def run_simulation(
    payload: SimulationInput,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> SimulationResult:
    zones = db.query(FloodZone).all()
    result = simulate(payload, zones)
    run = SimulationRun(
        scenario_name=payload.scenario_name,
        inputs=payload.model_dump(mode="json"),
        risk_score=result.risk_score,
        risk_category=result.risk_category,
        factors=[factor.model_dump() for factor in result.factors],
        affected_zones=[zone.model_dump() for zone in result.affected_zones],
        actions=result.actions,
        timeline=[point.model_dump() for point in result.timeline],
        peak_water_level_m=result.peak_water_level_m,
        runoff_volume_m3=result.runoff_volume_m3,
        engine=SIMULATION_ENGINE_VERSION,
        data_provenance="SCENARIO",
        created_by=user.full_name,
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    result.simulation_id = run.id
    result.created_at = run.created_at
    return result


@router.get("/simulations/history", response_model=Page[SimulationOut], summary="Simulation history")
def simulation_history(
    limit: int = 20,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> Page[SimulationOut]:
    limit = max(1, min(limit, 100))
    rows = db.query(SimulationRun).order_by(SimulationRun.created_at.desc()).limit(limit).all()
    total = db.query(SimulationRun).count()
    return Page(items=[SimulationOut.model_validate(row) for row in rows], total=total)


@router.get("/simulations/disclaimer", summary="Scenario disclaimer")
def simulation_disclaimer() -> dict:
    return {
        "label": "SCENARIO SIMULATION",
        "disclaimer": DISCLAIMER,
        "detail": (
            "The simulator uses a simplified conceptual water-balance routine. It does not solve "
            "hydrodynamic equations, does not use a DEM, and is not a validated forecast."
        ),
        "generated_at": datetime.now(timezone.utc),
    }
