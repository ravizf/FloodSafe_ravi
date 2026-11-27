"""Supervised flood-risk classification pipeline (Scikit-learn).

This pipeline performs real model fitting and evaluation. Whether the resulting
metrics are *evidence about real floods* depends entirely on the dataset you
pass in. The bundled generator produces synthetic rows for a smoke test; those
metrics are explicitly labelled as synthetic and must never be presented as
validated flood-model accuracy.

Example (PowerShell, from backend/):
    .\\.venv\\Scripts\\python.exe -m ml.generate_synthetic_dataset
    .\\.venv\\Scripts\\python.exe -m ml.train_risk_model `
        --dataset ml\\data\\sample_synthetic.csv --synthetic `
        --dataset-name "FloodSafe synthetic smoke test" `
        --dataset-license "Generated locally (not a real dataset)"

Target column: ``flood_risk`` with values LOW / MODERATE / HIGH / CRITICAL.
"""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    balanced_accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)
from sklearn.model_selection import GroupKFold, StratifiedKFold, cross_val_score, train_test_split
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
MODEL_NAMES = ("logistic_regression", "random_forest", "gradient_boosting")


def engineer_features(
    frame: pd.DataFrame, raw_features: list[str] | None = None
) -> tuple[pd.DataFrame, list[str]]:
    """Add derived columns, but only when their base columns exist.

    Datasets with a different feature contract (for example the real FloodNet
    street-flood dataset, which only carries precipitation and soil-moisture
    observations) are supported by passing ``raw_features`` explicitly.
    """
    data = frame.copy()
    features = list(raw_features or RAW_FEATURES)
    missing = [feature for feature in features if feature not in data.columns]
    if missing:
        raise ValueError(f"Dataset is missing required columns: {', '.join(missing)}")

    derived: list[str] = []
    columns = set(data.columns)
    if {"rainfall_intensity_mm_hr", "rainfall_duration_hours"} <= columns:
        data["rainfall_total_mm"] = data["rainfall_intensity_mm_hr"] * data["rainfall_duration_hours"]
        derived.append("rainfall_total_mm")
    if "water_level_m" in columns:
        data["water_level_ratio"] = data["water_level_m"] / 4.5
        derived.append("water_level_ratio")
    if {"land_use_runoff_coefficient", "soil_saturation_pct"} <= columns:
        data["runoff_potential"] = (
            data["land_use_runoff_coefficient"] * data["soil_saturation_pct"] / 100.0
        )
        derived.append("runoff_potential")
    if "drainage_capacity_index" in columns:
        data["drainage_deficit"] = 1.0 - data["drainage_capacity_index"] / 100.0
        derived.append("drainage_deficit")
    if "elevation_m" in columns:
        data["terrain_exposure"] = (500.0 - data["elevation_m"]).clip(lower=0) / 500.0
        derived.append("terrain_exposure")
    if {"water_level_m", "rate_of_rise_m_hr"} <= columns:
        data["stage_rise_interaction"] = data["water_level_m"] * data["rate_of_rise_m_hr"].clip(lower=0)
        derived.append("stage_rise_interaction")

    return data, list(dict.fromkeys(features + derived))


def _preprocessor(numeric_features: list[str], categorical_features: list[str]) -> ColumnTransformer:
    transformers = [
        (
            "numeric",
            Pipeline([("imputer", SimpleImputer(strategy="median")), ("scaler", StandardScaler())]),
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
    return ColumnTransformer(transformers)


def build_pipeline(
    model_name: str, numeric_features: list[str], categorical_features: list[str]
) -> Pipeline:
    preprocessor = _preprocessor(numeric_features, categorical_features)
    if model_name == "logistic_regression":
        classifier = LogisticRegression(
            max_iter=4000, class_weight="balanced", multi_class="multinomial", random_state=42
        )
    elif model_name == "random_forest":
        classifier = RandomForestClassifier(
            n_estimators=400,
            max_depth=12,
            min_samples_leaf=3,
            class_weight="balanced",
            random_state=42,
            n_jobs=1,
        )
    elif model_name == "gradient_boosting":
        classifier = GradientBoostingClassifier(
            n_estimators=250, learning_rate=0.05, max_depth=3, random_state=42
        )
    else:
        raise ValueError(f"Unknown model: {model_name}")
    return Pipeline([("preprocessor", preprocessor), ("classifier", classifier)])


def _metrics(y_true: np.ndarray, y_pred: np.ndarray, labels: list[str]) -> dict:
    label_ids = list(range(len(labels)))
    return {
        "accuracy": round(float(accuracy_score(y_true, y_pred)), 4),
        "balanced_accuracy": round(float(balanced_accuracy_score(y_true, y_pred)), 4),
        "precision_macro": round(
            float(precision_score(y_true, y_pred, average="macro", zero_division=0)), 4
        ),
        "recall_macro": round(float(recall_score(y_true, y_pred, average="macro", zero_division=0)), 4),
        "f1_macro": round(float(f1_score(y_true, y_pred, average="macro", zero_division=0)), 4),
        "f1_weighted": round(
            float(f1_score(y_true, y_pred, average="weighted", zero_division=0)), 4
        ),
        "per_class": classification_report(
            y_true,
            y_pred,
            labels=label_ids,
            target_names=labels,
            output_dict=True,
            zero_division=0,
        ),
        "confusion_matrix": confusion_matrix(y_true, y_pred, labels=label_ids).tolist(),
        "label_order": labels,
    }


def train(
    dataset_path: str,
    output_dir: str = "ml/artifacts",
    test_size: float = 0.2,
    synthetic: bool = False,
    *,
    models: tuple[str, ...] = MODEL_NAMES,
    cv_folds: int = 5,
    dataset_name: str | None = None,
    dataset_source: str | None = None,
    dataset_license: str | None = None,
    notes: str = "",
    raw_features: list[str] | None = None,
    time_column: str | None = None,
    split_date: str | None = None,
    group_column: str | None = None,
) -> dict:
    frame = pd.read_csv(dataset_path)
    if TARGET not in frame.columns:
        raise ValueError(f"Dataset must contain a '{TARGET}' target column")

    encoded, numeric_features = engineer_features(frame, raw_features)
    categorical_features = [column for column in OPTIONAL_CATEGORICAL if column in encoded.columns]
    feature_columns = numeric_features + categorical_features
    X = encoded[feature_columns]
    label_encoder = LabelEncoder()
    y = label_encoder.fit_transform(encoded[TARGET].astype(str).str.upper())
    labels = [str(label) for label in label_encoder.classes_]

    if len(labels) < 2:
        raise ValueError("Dataset must contain at least two risk classes")

    # ------------------------------------------------------------------ #
    # Split: temporal when a time column and cutoff are supplied, otherwise
    # a stratified random holdout. Temporal splits are the honest choice for
    # event data because one storm can affect many sensors on the same day.
    # ------------------------------------------------------------------ #
    window: dict[str, list[str] | None] = {"train": None, "holdout": None}
    if time_column and split_date:
        if time_column not in encoded.columns:
            raise ValueError(f"Dataset has no '{time_column}' column for the temporal split")
        dates = pd.to_datetime(encoded[time_column], errors="coerce")
        cutoff = pd.Timestamp(split_date)
        train_mask = dates < cutoff
        test_mask = dates >= cutoff
        if train_mask.sum() == 0 or test_mask.sum() == 0:
            raise ValueError(f"Temporal split at {split_date} produced an empty side")
        X_train, X_test = X[train_mask], X[test_mask]
        y_train, y_test = y[train_mask], y[test_mask]
        split_strategy = (
            f"temporal holdout: {time_column} < {split_date} trains, >= {split_date} tests"
        )
        window = {
            "train": [str(dates[train_mask].min().date()), str(dates[train_mask].max().date())],
            "holdout": [str(dates[test_mask].min().date()), str(dates[test_mask].max().date())],
        }
    else:
        X_train, X_test, y_train, y_test = train_test_split(
            X, y, test_size=test_size, random_state=42, stratify=y
        )
        split_strategy = f"stratified random holdout ({test_size:.0%} of rows)"

    minimum_class = int(np.bincount(y_train).min())
    effective_folds = max(2, min(cv_folds, minimum_class))

    groups_train = None
    if group_column and group_column in encoded.columns:
        groups_train = encoded.loc[X_train.index, group_column].astype(str)
        effective_folds = max(2, min(effective_folds, int(groups_train.nunique())))
        cv = GroupKFold(n_splits=effective_folds)
        cv_strategy = (
            f"GroupKFold({effective_folds}) grouped by '{group_column}' so one "
            "date/storm cannot appear in both training and validation folds"
        )
    else:
        cv = StratifiedKFold(n_splits=effective_folds, shuffle=True, random_state=42)
        cv_strategy = f"StratifiedKFold({effective_folds}, shuffled, seed 42)"

    output = Path(output_dir)
    output.mkdir(parents=True, exist_ok=True)

    leaderboard: list[dict] = []
    fitted: dict[str, Pipeline] = {}
    for model_name in models:
        pipeline = build_pipeline(model_name, numeric_features, categorical_features)
        cv_scores = cross_val_score(
            pipeline,
            X_train,
            y_train,
            cv=cv,
            groups=groups_train,
            scoring="f1_macro",
            n_jobs=1,
        )
        pipeline.fit(X_train, y_train)
        predictions = pipeline.predict(X_test)
        metrics = _metrics(y_test, predictions, labels)
        fitted[model_name] = pipeline

        artifact_name = f"flood_risk_{model_name}.joblib"
        joblib.dump(
            {
                "model": pipeline,
                "label_encoder": label_encoder,
                "numeric_features": numeric_features,
                "categorical_features": categorical_features,
                "feature_columns": feature_columns,
                "model_name": model_name,
            },
            output / artifact_name,
        )
        leaderboard.append(
            {
                "model_name": model_name,
                "artifact": artifact_name,
                "cv_folds": effective_folds,
                "cv_f1_macro_mean": round(float(np.mean(cv_scores)), 4),
                "cv_f1_macro_std": round(float(np.std(cv_scores)), 4),
                "holdout": metrics,
            }
        )

    leaderboard.sort(key=lambda item: (item["cv_f1_macro_mean"], item["holdout"]["f1_macro"]), reverse=True)
    best = leaderboard[0]
    best_pipeline = fitted[best["model_name"]]

    # A stable alias for the API. Selection uses cross-validation on the
    # training split, not the holdout score, to reduce selection leakage.
    joblib.dump(
        {
            "model": best_pipeline,
            "label_encoder": label_encoder,
            "numeric_features": numeric_features,
            "categorical_features": categorical_features,
            "feature_columns": feature_columns,
            "model_name": best["model_name"],
        },
        output / "flood_risk_model.joblib",
    )

    provenance = "SYNTHETIC" if synthetic else "EXTERNAL_DATASET"
    warning = (
        "SYNTHETIC SMOKE TEST ONLY. These metrics demonstrate that the pipeline fits and "
        "evaluates, but they are not evidence of real-world flood prediction performance. "
        "The bundled labels are generated from a documented formula, so high scores are "
        "expected and must not be quoted as model validation."
        if synthetic
        else "Metrics reflect the supplied labelled dataset only. Independent temporal or "
        "regional validation and hydrological review are required before operational use."
    )
    limitations = [
        "Metrics describe the supplied dataset; they are not a flood-forecast accuracy claim.",
        "The API labels ML-inferred outputs separately from scenario assessments.",
    ]
    if time_column and split_date:
        limitations.append(
            f"Holdout is one temporal window ({split_date} onward); skill can drift with "
            "season, sensor-network changes and rainfall regime."
        )
    else:
        limitations.append(
            "No temporal or spatial holdout was applied, so metrics may overstate skill."
        )
    if not synthetic:
        limitations.append(
            "Labels are observed sensor detections; a day without a detection is not proof "
            "that no flooding occurred, so source false negatives inflate apparent skill."
        )
    result = {
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "dataset": {
            "path": str(dataset_path),
            "name": dataset_name or Path(dataset_path).stem,
            "source": dataset_source or "unspecified",
            "license": dataset_license or "unspecified",
            "provenance": provenance,
            "rows": int(len(frame)),
            "train_rows": int(len(X_train)),
            "test_rows": int(len(X_test)),
            "class_distribution": {
                str(label): int(count)
                for label, count in zip(labels, np.bincount(y))
            },
        },
        "split": {
            "strategy": split_strategy,
            "windows": window,
            "cv": cv_strategy,
        },
        "features": feature_columns,
        "labels": labels,
        "models": leaderboard,
        "selected_model": best["model_name"],
        "selection_rule": "highest mean cross-validated macro F1 on the training split",
        "synthetic_smoke_test": synthetic,
        "warning": warning,
        "notes": notes,
        "limitations": limitations,
    }
    (output / "metrics.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
    (output / "model_card.json").write_text(
        json.dumps(
            {
                **result,
                "artifact": "flood_risk_model.joblib",
                "artifacts": [item["artifact"] for item in leaderboard],
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    print(json.dumps(result, indent=2))
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description="Train and evaluate flood-risk classifiers.")
    parser.add_argument("--dataset", required=True)
    parser.add_argument("--output", default="ml/artifacts")
    parser.add_argument("--test-size", type=float, default=0.2)
    parser.add_argument("--cv-folds", type=int, default=5)
    parser.add_argument("--models", default="all", help="all or comma-separated model names")
    parser.add_argument("--synthetic", action="store_true")
    parser.add_argument("--dataset-name", default=None)
    parser.add_argument("--dataset-source", default=None)
    parser.add_argument("--dataset-license", default=None)
    parser.add_argument("--notes", default="")
    parser.add_argument(
        "--features",
        default=None,
        help="comma-separated raw feature columns (defaults to the built-in risk contract)",
    )
    parser.add_argument("--time-column", default=None, help="column used for a temporal split")
    parser.add_argument("--split-date", default=None, help="ISO date; later rows form the holdout")
    parser.add_argument("--group-column", default=None, help="column used to group CV folds")
    args = parser.parse_args()

    if args.models.strip().lower() == "all":
        chosen = MODEL_NAMES
    else:
        chosen = tuple(
            name.strip() for name in args.models.split(",") if name.strip() in MODEL_NAMES
        )
    if not chosen:
        raise SystemExit(f"--models must contain at least one of: {', '.join(MODEL_NAMES)}")

    raw_features = (
        [name.strip() for name in args.features.split(",") if name.strip()]
        if args.features
        else None
    )
    train(
        args.dataset,
        args.output,
        args.test_size,
        args.synthetic,
        models=chosen,
        cv_folds=args.cv_folds,
        dataset_name=args.dataset_name,
        dataset_source=args.dataset_source,
        dataset_license=args.dataset_license,
        notes=args.notes,
        raw_features=raw_features,
        time_column=args.time_column,
        split_date=args.split_date,
        group_column=args.group_column,
    )


if __name__ == "__main__":
    main()
