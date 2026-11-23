"""Scikit-learn training pipeline for FUTURE supervised flood-risk classification.

This pipeline is deliberately separate from the production risk engine. The
FastAPI application does not load or claim a trained model. Run this only when
a suitable labelled dataset is available.

Example (PowerShell, from backend/):
    .\\.venv\\Scripts\\python.exe -m ml.train_risk_model --dataset ml\\data\\your_labelled_data.csv

Synthetic smoke-test:
    .\\.venv\\Scripts\\python.exe -m ml.generate_synthetic_dataset
    .\\.venv\\Scripts\\python.exe -m ml.train_risk_model --dataset ml\\data\\sample_synthetic.csv --synthetic

Target column: ``flood_risk`` with values LOW / MODERATE / HIGH / CRITICAL.
"""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

import joblib
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import LabelEncoder, OneHotEncoder, StandardScaler

RAW_FEATURES = [
    "rainfall_intensity_mm_hr",
    "rainfall_duration_hours",
    "water_level_m",
    "rate_of_rise_m_hr",
    "soil_saturation_pct",
    "elevation_m",
    "drainage_capacity_index",
    "land_use_runoff_coefficient",
]
OPTIONAL_CATEGORICAL = ["land_use"]
TARGET = "flood_risk"


def engineer_features(frame: pd.DataFrame) -> tuple[pd.DataFrame, list[str]]:
    data = frame.copy()
    required = [feature for feature in RAW_FEATURES if feature not in data.columns]
    if required:
        raise ValueError(f"Dataset is missing required columns: {', '.join(required)}")

    data["rainfall_total_mm"] = data["rainfall_intensity_mm_hr"] * data["rainfall_duration_hours"]
    data["water_level_ratio"] = data["water_level_m"] / 4.5
    data["runoff_potential"] = data["land_use_runoff_coefficient"] * data["soil_saturation_pct"] / 100.0
    data["drainage_deficit"] = 1.0 - data["drainage_capacity_index"] / 100.0
    data["terrain_exposure"] = (500.0 - data["elevation_m"]).clip(lower=0) / 500.0

    numeric = RAW_FEATURES + [
        "rainfall_total_mm",
        "water_level_ratio",
        "runoff_potential",
        "drainage_deficit",
        "terrain_exposure",
    ]
    if "land_use" in data.columns:
        numeric = numeric
    return data, numeric


def build_pipeline(numeric_features: list[str], categorical_features: list[str]) -> Pipeline:
    transformers = [
        (
            "numeric",
            Pipeline(
                [
                    ("imputer", SimpleImputer(strategy="median")),
                    ("scaler", StandardScaler()),
                ]
            ),
            numeric_features,
        )
    ]
    if categorical_features:
        transformers.append(
            (
                "categorical",
                Pipeline(
                    [
                        ("imputer", SimpleImputer(strategy="most_frequent")),
                        ("onehot", OneHotEncoder(handle_unknown="ignore")),
                    ]
                ),
                categorical_features,
            )
        )
    preprocessor = ColumnTransformer(transformers)
    return Pipeline(
        [
            ("preprocessor", preprocessor),
            (
                "classifier",
                RandomForestClassifier(
                    n_estimators=300,
                    max_depth=10,
                    min_samples_leaf=4,
                    class_weight="balanced",
                    random_state=42,
                    n_jobs=-1,
                ),
            ),
        ]
    )


def train(
    dataset_path: str,
    output_dir: str = "ml/artifacts",
    test_size: float = 0.2,
    synthetic: bool = False,
) -> dict:
    frame = pd.read_csv(dataset_path)
    if TARGET not in frame.columns:
        raise ValueError(f"Dataset must contain a '{TARGET}' target column")

    encoded, numeric_features = engineer_features(frame)
    categorical_features = [column for column in OPTIONAL_CATEGORICAL if column in encoded.columns]
    X = encoded[numeric_features + categorical_features]
    encoder = LabelEncoder()
    y = encoder.fit_transform(encoded[TARGET].astype(str).str.upper())

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=test_size, random_state=42, stratify=y
    )
    model = build_pipeline(numeric_features, categorical_features)
    model.fit(X_train, y_train)
    predictions = model.predict(X_test)

    labels = list(encoder.classes_)
    report = classification_report(y_test, predictions, target_names=labels, output_dict=True, zero_division=0)
    matrix = confusion_matrix(y_test, predictions).tolist()
    metrics = {
        "accuracy": round(float(accuracy_score(y_test, predictions)), 4),
        "precision_macro": round(float(precision_score(y_test, predictions, average="macro", zero_division=0)), 4),
        "recall_macro": round(float(recall_score(y_test, predictions, average="macro", zero_division=0)), 4),
        "f1_macro": round(float(f1_score(y_test, predictions, average="macro", zero_division=0)), 4),
        "f1_weighted": round(float(f1_score(y_test, predictions, average="weighted", zero_division=0)), 4),
    }

    output = Path(output_dir)
    output.mkdir(parents=True, exist_ok=True)
    joblib.dump(
        {
            "model": model,
            "label_encoder": encoder,
            "numeric_features": numeric_features,
            "categorical_features": categorical_features,
        },
        output / "flood_risk_model.joblib",
    )

    result = {
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "dataset": str(dataset_path),
        "dataset_rows": int(len(frame)),
        "train_rows": int(len(X_train)),
        "test_rows": int(len(X_test)),
        "test_size": test_size,
        "features": numeric_features + categorical_features,
        "labels": labels,
        "class_distribution": {str(key): int(value) for key, value in encoded[TARGET].value_counts().items()},
        "metrics": metrics,
        "per_class": report,
        "confusion_matrix": matrix,
        "synthetic_smoke_test": synthetic,
        "warning": (
            "SYNTHETIC SMOKE-TEST ONLY. Metrics are not evidence of real-world flood prediction "
            "performance and must not be presented as validated model accuracy."
            if synthetic
            else "Metrics reflect the supplied labelled dataset only. External validation and "
            "hydrological review are required before any operational use."
        ),
    }
    (output / "metrics.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps(result, indent=2))
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description="Train a future flood-risk classifier.")
    parser.add_argument("--dataset", required=True)
    parser.add_argument("--output", default="ml/artifacts")
    parser.add_argument("--test-size", type=float, default=0.2)
    parser.add_argument("--synthetic", action="store_true")
    args = parser.parse_args()
    train(args.dataset, args.output, args.test_size, args.synthetic)


if __name__ == "__main__":
    main()
