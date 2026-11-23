# FloodSafe ML training pipeline

This folder is **not** the production risk engine.

The live API uses `app/prediction/engine.py`, a transparent weighted-index
baseline. It makes no machine-learning claim and has no trained-model metrics.

This pipeline is provided for future work when a suitable labelled dataset is
available.

## Train on a real labelled dataset

The CSV must contain these columns:

```
rainfall_intensity_mm_hr
rainfall_duration_hours
water_level_m
rate_of_rise_m_hr
soil_saturation_pct
elevation_m
drainage_capacity_index
land_use_runoff_coefficient
flood_risk        # LOW | MODERATE | HIGH | CRITICAL
# optional: land_use
```

Run from `backend/`:

```powershell
.\.venv\Scripts\python.exe -m ml.train_risk_model --dataset ml\data\labelled_flood_events.csv
```

Outputs `ml/artifacts/flood_risk_model.joblib` and `ml/artifacts/metrics.json`
with accuracy, macro precision, macro recall, macro F1, per-class report and a
confusion matrix.

## Synthetic smoke test

The generator creates clearly labelled synthetic rows only to prove the
pipeline runs. Metrics from it are **not** flood-model validation and must not
be reported as such.

```powershell
.\.venv\Scripts\python.exe -m ml.generate_synthetic_dataset
.\.venv\Scripts\python.exe -m ml.train_risk_model --dataset ml\data\sample_synthetic.csv --synthetic
```

## Honest reporting rules

- Only report metrics produced by an actual run, with the dataset identified.
- State that synthetic-data metrics are smoke tests, not performance claims.
- Do not connect this model to the API until validation and review are complete.
