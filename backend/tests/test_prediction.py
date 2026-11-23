import pytest

from app.prediction.engine import WEIGHTS, assess, categorize, score_inputs
from app.schemas.prediction import RiskInput, SimulationInput


def _input(**overrides) -> RiskInput:
    base = dict(
        rainfall_intensity_mm_hr=20,
        rainfall_duration_hours=3,
        water_level_m=2.0,
        rate_of_rise_m_hr=0.05,
        soil_saturation_pct=40,
        elevation_m=300,
        drainage_capacity_index=75,
        land_use_runoff_coefficient=0.45,
        alert_stage_m=3.0,
        flood_stage_m=4.5,
        major_flood_stage_m=5.5,
    )
    base.update(overrides)
    return RiskInput(**base)


def test_weights_sum_to_one():
    assert pytest.approx(sum(WEIGHTS.values()), abs=1e-9) == 1.0


def test_risk_categories_monotonic():
    low = assess(_input()).risk_score
    moderate = assess(
        _input(rainfall_intensity_mm_hr=40, water_level_m=3.4, soil_saturation_pct=65)
    ).risk_score
    high = assess(
        _input(rainfall_intensity_mm_hr=65, water_level_m=4.4, soil_saturation_pct=80, rate_of_rise_m_hr=0.4)
    ).risk_score
    critical = assess(
        _input(
            rainfall_intensity_mm_hr=110,
            rainfall_duration_hours=20,
            water_level_m=5.8,
            rate_of_rise_m_hr=0.9,
            soil_saturation_pct=95,
            drainage_capacity_index=20,
            land_use_runoff_coefficient=0.85,
            elevation_m=250,
        )
    ).risk_score
    assert low < moderate < high < critical
    assert categorize(low) == "LOW"
    assert categorize(critical) == "CRITICAL"


def test_factor_contributions_reconcile_with_score():
    data = _input(rainfall_intensity_mm_hr=70, water_level_m=4.6, soil_saturation_pct=88)
    score, factors = score_inputs(data)
    assert pytest.approx(sum(factor.contribution for factor in factors), abs=0.05) == score
    assert len(factors) == 8
    assert factors == sorted(factors, key=lambda item: item.contribution, reverse=True)


def test_prediction_includes_explanations_and_actions():
    result = assess(_input(rainfall_intensity_mm_hr=100, water_level_m=5.4, soil_saturation_pct=92))
    assert result.data_provenance == "SCENARIO"
    assert result.disclaimer
    assert result.risk_color in ("#22c55e", "#eab308", "#f97316", "#ef4444")
    assert len(result.actions) >= 2
    assert any("baseline" not in action.lower() for action in result.actions)


def test_simulation_timeline_and_peak(db_session=None):
    from app.prediction.engine import simulate

    result = simulate(
        SimulationInput(
            scenario_name="Unit test storm",
            rainfall_rate_mm_hr=70,
            storm_duration_hours=6,
            dam_discharge_m3s=100,
            tidal_surge_m=0.2,
            soil_saturation_pct=75,
            base_water_level_m=2.2,
            flood_stage_m=4.5,
            catchment_area_km2=40,
            drainage_capacity_index=50,
            land_use_runoff_coefficient=0.65,
            elevation_m=280,
        )
    )
    assert len(result.timeline) == 19  # 6 storm hours + 12 recession + hour 0
    assert result.peak_water_level_m >= max(point.water_level_m for point in result.timeline) - 0.001
    assert result.runoff_volume_m3 > 0
    assert result.timeline[0].hour == 0
    assert "SCENARIO SIMULATION ONLY" in result.caution
    assert all(0 <= point.risk_score <= 100 for point in result.timeline)
