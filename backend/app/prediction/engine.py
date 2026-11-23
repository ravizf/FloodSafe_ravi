"""Transparent baseline flood-risk scoring and conceptual surge simulation.

IMPORTANT / ACADEMIC HONESTY
----------------------------
This module is an explainable weighted-index model, NOT a trained or
scientifically validated flood-forecast model. Every output is a scenario
indicator for teaching and demonstration. The separate Scikit-learn pipeline
under ``ml/`` is provided for future supervised training when labelled data is
available; it is not used by this engine and no trained-model metrics are
claimed.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Iterable

from app.core.constants import DISCLAIMER
from app.schemas.prediction import (
    AffectedZone,
    PredictionResult,
    RiskFactor,
    RiskInput,
    SimulationInput,
    SimulationResult,
    TimelinePoint,
)

ENGINE_VERSION = "explainable-weighted-v1"
SIMULATION_ENGINE_VERSION = "scenario-hydrology-v1"

RISK_COLORS = {
    "LOW": "#22c55e",
    "MODERATE": "#eab308",
    "HIGH": "#f97316",
    "CRITICAL": "#ef4444",
}

# Weights are intentionally exposed through /api/predictions/methodology.
WEIGHTS = {
    "rainfall_intensity": 0.22,
    "rainfall_duration": 0.08,
    "water_level": 0.20,
    "rate_of_rise": 0.12,
    "soil_saturation": 0.12,
    "terrain": 0.08,
    "drainage": 0.10,
    "land_use": 0.08,
}

REFERENCE = {
    "rainfall_intensity_mm_hr": 80.0,
    "rainfall_duration_hours": 48.0,
    "rate_of_rise_m_hr": 1.0,
    "elevation_m": 500.0,
}

THRESHOLDS = {"LOW": (0, 30), "MODERATE": (30, 55), "HIGH": (55, 75), "CRITICAL": (75, 100)}


def categorize(score: float) -> str:
    if score < 30:
        return "LOW"
    if score < 55:
        return "MODERATE"
    if score < 75:
        return "HIGH"
    return "CRITICAL"


def _clamp(value: float, low: float = 0.0, high: float = 1.0) -> float:
    return max(low, min(high, value))


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    radius = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return round(2 * radius * math.asin(math.sqrt(a)), 2)


def _factor(
    key: str,
    label: str,
    raw_value: float,
    unit: str,
    normalized: float,
    description: str,
) -> RiskFactor:
    weight = WEIGHTS[key]
    return RiskFactor(
        key=key,
        label=label,
        raw_value=round(raw_value, 2),
        unit=unit,
        normalized=round(normalized, 4),
        weight=weight,
        contribution=round(normalized * weight * 100, 2),
        description=description,
    )


def score_inputs(data: RiskInput) -> tuple[float, list[RiskFactor]]:
    """Compute the weighted score and per-factor contributions."""

    intensity_n = _clamp(data.rainfall_intensity_mm_hr / REFERENCE["rainfall_intensity_mm_hr"])
    duration_n = _clamp(data.rainfall_duration_hours / REFERENCE["rainfall_duration_hours"])
    level_n = _clamp(data.water_level_m / max(data.flood_stage_m, 0.1), 0.0, 1.25) / 1.25
    rise_n = _clamp(max(data.rate_of_rise_m_hr, 0) / REFERENCE["rate_of_rise_m_hr"])
    soil_n = _clamp(data.soil_saturation_pct / 100.0)
    terrain_n = _clamp(1.0 - data.elevation_m / REFERENCE["elevation_m"])
    drainage_n = _clamp(1.0 - data.drainage_capacity_index / 100.0)
    runoff_n = _clamp((data.land_use_runoff_coefficient - 0.05) / 0.90)

    factors = [
        _factor(
            "rainfall_intensity",
            "Rainfall intensity",
            data.rainfall_intensity_mm_hr,
            "mm/hr",
            intensity_n,
            f"Normalized against a {REFERENCE['rainfall_intensity_mm_hr']:.0f} mm/hr reference intensity.",
        ),
        _factor(
            "rainfall_duration",
            "Rainfall duration",
            data.rainfall_duration_hours,
            "hours",
            duration_n,
            f"Longer events increase accumulation; reference duration is {REFERENCE['rainfall_duration_hours']:.0f} hours.",
        ),
        _factor(
            "water_level",
            "Water level vs flood stage",
            data.water_level_m,
            "m",
            level_n,
            f"Ratio of current stage to the configured flood stage ({data.flood_stage_m:.2f} m).",
        ),
        _factor(
            "rate_of_rise",
            "Rate of rise",
            data.rate_of_rise_m_hr,
            "m/hr",
            rise_n,
            "Positive stage rise is normalized against 1.0 m/hr; falling stages contribute no rise risk.",
        ),
        _factor(
            "soil_saturation",
            "Soil saturation",
            data.soil_saturation_pct,
            "%",
            soil_n,
            "Saturated catchments generate more direct runoff.",
        ),
        _factor(
            "terrain",
            "Terrain exposure",
            data.elevation_m,
            "m",
            terrain_n,
            "Lower relative elevation increases exposure within this simplified index.",
        ),
        _factor(
            "drainage",
            "Drainage deficiency",
            data.drainage_capacity_index,
            "index 0-100",
            drainage_n,
            "A lower drainage-capacity index means less stormwater removal capacity.",
        ),
        _factor(
            "land_use",
            "Land-use runoff",
            data.land_use_runoff_coefficient,
            "coefficient",
            runoff_n,
            "Higher runoff coefficients represent more impervious urban surfaces.",
        ),
    ]

    score = round(sum(f.contribution for f in factors), 2)
    factors.sort(key=lambda item: item.contribution, reverse=True)
    return min(score, 100.0), factors


def _actions(category: str, data: RiskInput, factors: Iterable[RiskFactor]) -> list[str]:
    factor_keys = {factor.key for factor in factors if factor.contribution >= 6}
    actions = ["Record this result as a planning indicator, not an operational forecast."]

    if category == "CRITICAL":
        actions += [
            "Activate the emergency operations centre and confirm responder availability.",
            "Inspect and open designated shelters; verify generator and medical capability.",
            "Publish demo CAP advisory to affected zones and request acknowledgement.",
            "Pre-position rescue units outside the highest-risk flood zones.",
        ]
    elif category == "HIGH":
        actions += [
            "Increase station observation frequency and monitor stage rise closely.",
            "Verify evacuation corridors and mark any blocked routes.",
            "Brief response teams and check shelter availability.",
        ]
    elif category == "MODERATE":
        actions += [
            "Monitor rainfall and water-level trends at 30-minute intervals.",
            "Clear known drainage choke points and inspect low-lying roads.",
        ]
    else:
        actions += ["Continue routine monitoring and validate sensor health."]

    if "water_level" in factor_keys and data.water_level_m >= data.flood_stage_m:
        actions.append("Stage is at or above flood stage: alert riverside communities and restrict access.")
    if "rate_of_rise" in factor_keys and data.rate_of_rise_m_hr > 0.3:
        actions.append("Rapid stage rise detected: prepare immediate evacuation of lowest areas.")
    if "rainfall_intensity" in factor_keys:
        actions.append("High rainfall intensity: inspect stormwater inlets and underpasses.")
    if "soil_saturation" in factor_keys and data.soil_saturation_pct > 80:
        actions.append("Catchment soils are near saturation: expect fast runoff response.")
    if "drainage" in factor_keys:
        actions.append("Drainage capacity is limited: warn residents in ponding-prone pockets.")
    return list(dict.fromkeys(actions))


def _affected_zones(
    category: str,
    zones: list,
    station_lat: float | None,
    station_lon: float | None,
) -> list[AffectedZone]:
    """Select candidate zones by proximity and existing risk tier.

    This is a demonstrable prioritization heuristic, not a hydraulic routing
    calculation. Distance is only computed when a station is supplied.
    """
    rank = {"LOW": 0, "MODERATE": 1, "HIGH": 2, "CRITICAL": 3}
    candidates = []
    for zone in zones:
        distance = None
        if station_lat is not None and station_lon is not None:
            distance = haversine_km(station_lat, station_lon, zone.centroid_lat, zone.centroid_lon)
            if distance > 18:
                continue
        candidates.append((zone, distance))

    if not candidates:
        candidates = [(zone, None) for zone in zones]

    # Keep zones whose stored tier is at least one level below the prediction,
    # plus the highest-ranked zones when the prediction is LOW.
    min_rank = max(rank[category] - 1, 0)
    filtered = [item for item in candidates if rank.get(item[0].risk_level, 0) >= min_rank]
    selected = filtered or candidates
    selected.sort(key=lambda item: (rank.get(item[0].risk_level, 0), item[0].risk_score), reverse=True)
    return [
        AffectedZone(
            id=zone.id,
            code=zone.code,
            name=zone.name,
            risk_level=zone.risk_level,
            risk_score=zone.risk_score,
            population=zone.population,
            distance_km=distance,
        )
        for zone, distance in selected[:6]
    ]


def assess(
    data: RiskInput,
    zones: list | None = None,
    station_lat: float | None = None,
    station_lon: float | None = None,
) -> PredictionResult:
    score, factors = score_inputs(data)
    category = categorize(score)
    return PredictionResult(
        risk_score=score,
        risk_category=category,
        risk_color=RISK_COLORS[category],
        factors=factors,
        affected_zones=_affected_zones(category, zones or [], station_lat, station_lon),
        actions=_actions(category, data, factors),
        engine=ENGINE_VERSION,
        data_provenance="SCENARIO",
        disclaimer=DISCLAIMER,
        inputs=data.model_dump(mode="json"),
    )


def _rain_profile(hour: int, duration: float, peak_rate: float) -> float:
    """A simple triangular storm profile with a peak at 45% of duration."""
    if duration <= 0 or hour > duration:
        return 0.0
    peak_at = max(duration * 0.45, 0.5)
    if hour <= peak_at:
        return peak_rate * (hour / peak_at)
    return peak_rate * max(0.0, 1.0 - (hour - peak_at) / max(duration - peak_at, 0.5))


def simulate(data: SimulationInput, zones: list | None = None, station_lat: float | None = None,
             station_lon: float | None = None) -> SimulationResult:
    """Conceptual rainfall-runoff scenario generator.

    The formulas are deliberately simple and documented for an academic demo.
    They do not represent calibrated hydraulics or tidal/ocean coupling.
    """
    total_rainfall_mm = data.rainfall_rate_mm_hr * data.storm_duration_hours
    effective_coefficient = min(
        0.98, data.land_use_runoff_coefficient + (data.soil_saturation_pct / 100.0) * 0.20
    )
    runoff_mm = total_rainfall_mm * effective_coefficient
    runoff_volume_m3 = runoff_mm * data.catchment_area_km2 * 1000.0
    dam_rise = min(data.dam_discharge_m3s / 1000.0 * 1.8 * min(max(data.storm_duration_hours, 1) / 6, 2), 4.0)
    drainage_relief = max(0.0, data.drainage_capacity_index / 100.0 * 0.55)

    timeline: list[TimelinePoint] = []
    level = data.base_water_level_m
    total_hours = int(round(data.storm_duration_hours + 12))
    peak_level = level
    peak_rise = 0.0
    cumulative_rain = 0.0

    for hour in range(total_hours + 1):
        rain = _rain_profile(hour, data.storm_duration_hours, data.rainfall_rate_mm_hr)
        cumulative_rain += rain
        if hour > 0:
            storm_component = rain * effective_coefficient * 0.006 * (1 + data.soil_saturation_pct / 150.0)
            dam_component = dam_rise / max(data.storm_duration_hours, 1) if hour <= data.storm_duration_hours else 0
            tidal_component = data.tidal_surge_m / max(data.storm_duration_hours, 1) if hour <= data.storm_duration_hours else 0
            rise = max(storm_component + dam_component + tidal_component - drainage_relief * 0.10, -0.12)
            level = max(0.0, level + rise)
            peak_rise = max(peak_rise, rise)
        if hour == 0:
            level = data.base_water_level_m
        peak_level = max(peak_level, level)

        point_input = RiskInput(
            rainfall_intensity_mm_hr=rain,
            rainfall_duration_hours=min(hour + 1, data.storm_duration_hours) if hour <= data.storm_duration_hours else data.storm_duration_hours,
            water_level_m=round(level, 3),
            rate_of_rise_m_hr=round(peak_rise, 3),
            soil_saturation_pct=data.soil_saturation_pct,
            elevation_m=data.elevation_m,
            drainage_capacity_index=data.drainage_capacity_index,
            land_use_runoff_coefficient=data.land_use_runoff_coefficient,
            flood_stage_m=data.flood_stage_m,
            alert_stage_m=max(data.flood_stage_m * 0.65, 0),
            major_flood_stage_m=data.flood_stage_m * 1.2,
        )
        score, _ = score_inputs(point_input)
        category = categorize(score)
        if hour <= data.storm_duration_hours:
            phase = "RAINFALL"
        elif level > data.flood_stage_m:
            phase = "RECESSION_ABOVE_FLOOD_STAGE"
        else:
            phase = "RECESSION"
        timeline.append(
            TimelinePoint(
                hour=hour,
                water_level_m=round(level, 3),
                rainfall_mm_hr=round(rain, 2),
                risk_score=round(score, 2),
                risk_category=category,
                phase=phase,
            )
        )

    final_input = RiskInput(
        rainfall_intensity_mm_hr=data.rainfall_rate_mm_hr,
        rainfall_duration_hours=data.storm_duration_hours,
        water_level_m=round(peak_level, 3),
        rate_of_rise_m_hr=round(peak_rise, 3),
        soil_saturation_pct=data.soil_saturation_pct,
        elevation_m=data.elevation_m,
        drainage_capacity_index=data.drainage_capacity_index,
        land_use_runoff_coefficient=data.land_use_runoff_coefficient,
        flood_stage_m=data.flood_stage_m,
        alert_stage_m=max(data.flood_stage_m * 0.65, 0),
        major_flood_stage_m=data.flood_stage_m * 1.2,
    )
    result = assess(final_input, zones, station_lat, station_lon)
    result_data = result.model_dump()
    result_data.update(
        {
            "engine": SIMULATION_ENGINE_VERSION,
            "timeline": timeline,
            "peak_water_level_m": round(peak_level, 3),
            "runoff_volume_m3": round(runoff_volume_m3, 1),
            "scenario_name": data.scenario_name,
            "caution": (
                "SCENARIO SIMULATION ONLY. This conceptual model is not a validated forecast, "
                "flood inundation map, or operational warning product."
            ),
        }
    )
    return SimulationResult(**result_data)


def utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat()
