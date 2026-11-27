# FloodSafe ML training pipeline

The default API risk engine is still `app/prediction/engine.py`, a transparent
weighted-index baseline. An **optional** classifier can be selected with
`POST /api/predictions/run?engine=ml` when a trained artefact exists.

The deployed artefact is trained on **observed** data: NYC FloodNet street-flood
detections (labels) joined to Open-Meteo/ERA5-Land daily weather (features). No
synthetic rows are mixed in. Metrics are real results of that run, but they are
modest and are **not** an operational flood-forecast validation.

## 1. Build the real dataset

Requires network access to NYC Open Data and Open-Meteo.

```powershell
.\.venv\Scripts\python.exe -m ml.build_floodnet_dataset
```

Outputs:

- `ml/data/floodnet_nyc_daily.csv` — 12,040 labelled sensor-days (322 sensors,
  five boroughs, 2020-11-16 → 2026-11-20), with 3:1 seeded negative sampling.
- `ml/data/floodnet_dataset_provenance.json` — source URLs, licenses, SHA-256
  hashes, class counts and the label/spatial caveats.

Sources: NYC Open Data `aq7i-eu5q` (FloodNet events), `kb2e-tjy3` (sensor
locations), Open-Meteo archive API (CC BY 4.0). Cached raw files and the CSV are
git-ignored.

### Label definition

- No recorded event → `LOW`
- Measured maximum depth `< 4 in` → `MODERATE`
- `4–12 in` → `HIGH`
- `≥ 12 in` → `CRITICAL`

A missing event is absence of a positive detection, not proof of no flooding:
FloodNet triggers above roughly 10 mm, sensors go offline, and ponding may miss
the sensor. Any metric must be read with that caveat.

## 2. Train and evaluate

```powershell
.\.venv\Scripts\python.exe -m ml.train_risk_model `
  --dataset ml/data/floodnet_nyc_daily.csv `
  --features rainfall_intensity_mm_hr,rainfall_duration_hours,rainfall_total_mm,soil_saturation_pct `
  --time-column date --split-date 2025-01-01 --group-column date `
  --dataset-name "NYC FloodNet street flooding 2020-2026 + Open-Meteo ERA5-Land" `
  --dataset-source "NYC Open Data aq7i-eu5q / kb2e-tjy3 + Open-Meteo archive-api" `
  --dataset-license "NYC Open Data Terms of Use + CC BY 4.0"
```

- Models: Logistic Regression, Random Forest, Gradient Boosting.
- Selection: highest mean macro F1 in `GroupKFold(5)` grouped by date, so one
  storm cannot appear in both training and validation folds.
- Holdout: strictly temporal — dates `< 2025-01-01` train (4,100 rows),
  `>= 2025-01-01` test (7,940 rows).
- Outputs: `ml/artifacts/flood_risk_model.joblib`, per-model artefacts,
  `metrics.json` and `model_card.json` (split windows, features, limitations).

### Last recorded run (selected `random_forest`)

| Model | CV macro F1 | Holdout accuracy | Balanced accuracy | Macro F1 |
| --- | --- | --- | --- | --- |
| Random Forest | 0.2973 ± 0.0279 | 0.6752 | 0.3001 | 0.3003 |
| Logistic Regression | 0.2893 ± 0.0260 | 0.5748 | 0.4057 | 0.3011 |
| Gradient Boosting | 0.2563 ± 0.0180 | 0.7466 | 0.2812 | 0.2762 |

Accuracy is dominated by the common `LOW` class; macro/balanced metrics show
that rare flood classes remain hard. This is an honest result on real data, not
a success claim.

## 3. Synthetic smoke test (not for reporting)

`ml/generate_synthetic_dataset.py` still exists to test plumbing only. It must
never be presented as flood-model validation:

```powershell
.\.venv\Scripts\python.exe -m ml.generate_synthetic_dataset
.\.venv\Scripts\python.exe -m ml.train_risk_model --dataset ml\data\sample_synthetic.csv --synthetic
```

## 4. Feature contract

The ML engine only uses features that `RiskInput` can actually supply:

```
rainfall_intensity_mm_hr, rainfall_duration_hours, rainfall_total_mm,
soil_saturation_pct
```

Antecedent rainfall is present in the dataset for transparency but excluded from
the deployed model because the API has no antecedent field; imputing one at
inference time would be fabrication. The weighted engine still uses the full
risk inputs (stage, elevation, drainage, runoff).

## 5. Honest reporting rules

- Only report metrics produced by an actual run, with the dataset and split named.
- Do not call the model validated or operational.
- The API returns the model card, provenance, split and a `synthetic` flag; the
  UI shows the same information.
- Artefacts and generated datasets are git-ignored; training code and model-card
  schema are tracked.
