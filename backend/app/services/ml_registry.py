"""Runtime access to trained Scikit-learn artifacts.

The ML model is **optional**. When no artifact is present the API reports
``available: false`` and the baseline weighted engine remains the only active
scorer. Loading is cached and invalidated when the artifact file changes.

Honesty rule
------------
The bundled artifact is trained on observed NYC FloodNet street-flood
detections with Open-Meteo/ERA5-Land weather features (see
``backend/ml/build_floodnet_dataset.py``). The metrics describe that dataset and
its temporal holdout only. They are not an independent validation of flood
forecasting, and the model card records the label caveats. A synthetic smoke
test artifact is reported as synthetic and never mixed with the observed data.
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from threading import Lock
from typing import Any

import numpy as np
import pandas as pd

from app.core.config import settings

_LOCK = Lock()


def artifacts_dir() -> Path:
    configured = Path(settings.ml_artifacts_dir)
    candidates = [configured]
    if not configured.is_absolute():
        candidates.append(Path.cwd() / configured)
        candidates.append(Path(__file__).resolve().parents[2] / configured)
    for candidate in candidates:
        if (candidate / "model_card.json").exists() or (candidate / "metrics.json").exists():
            return candidate
    return candidates[1]


def _read_json(path: Path) -> dict | None:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def model_card() -> dict | None:
    directory = artifacts_dir()
    return _read_json(directory / "model_card.json") or _read_json(directory / "metrics.json")


def artifact_path() -> Path:
    return artifacts_dir() / "flood_risk_model.joblib"


def _artifact_mtime() -> float:
    try:
        return artifact_path().stat().st_mtime
    except OSError:
        return 0.0


@lru_cache(maxsize=2)
def _load_artifact(mtime: float) -> dict | None:
    del mtime  # cache key only
    path = artifact_path()
    if not path.exists():
        return None
    try:
        import joblib

        return joblib.load(path)
    except Exception:
        return None


def load_artifact() -> dict | None:
    if not settings.ml_enabled:
        return None
    return _load_artifact(_artifact_mtime())


def _engineer_row(payload: dict[str, Any]) -> pd.DataFrame:
    row = {
        "rainfall_intensity_mm_hr": float(payload.get("rainfall_intensity_mm_hr", 20)),
        "rainfall_duration_hours": float(payload.get("rainfall_duration_hours", 3)),
        "water_level_m": float(payload.get("water_level_m", 2.5)),
        "rate_of_rise_m_hr": float(payload.get("rate_of_rise_m_hr", 0.1)),
        "soil_saturation_pct": float(payload.get("soil_saturation_pct", 55)),
        "elevation_m": float(payload.get("elevation_m", 250)),
        "drainage_capacity_index": float(payload.get("drainage_capacity_index", 60)),
        "land_use_runoff_coefficient": float(payload.get("land_use_runoff_coefficient", 0.55)),
    }
    frame = pd.DataFrame([row])
    frame["rainfall_total_mm"] = frame["rainfall_intensity_mm_hr"] * frame["rainfall_duration_hours"]
    frame["water_level_ratio"] = frame["water_level_m"] / 4.5
    frame["runoff_potential"] = (
        frame["land_use_runoff_coefficient"] * frame["soil_saturation_pct"] / 100.0
    )
    frame["drainage_deficit"] = 1.0 - frame["drainage_capacity_index"] / 100.0
    frame["terrain_exposure"] = (500.0 - frame["elevation_m"]).clip(lower=0) / 500.0
    frame["stage_rise_interaction"] = frame["water_level_m"] * frame["rate_of_rise_m_hr"].clip(lower=0)
    return frame


def predict(payload: dict[str, Any]) -> dict:
    artifact = load_artifact()
    if artifact is None:
        raise RuntimeError("No trained ML artifact is available")

    frame = _engineer_row(payload)
    feature_columns = artifact["feature_columns"]
    missing = [column for column in feature_columns if column not in frame.columns]
    if missing:
        raise RuntimeError(f"Artifact expects unavailable features: {', '.join(missing)}")

    model = artifact["model"]
    label_encoder = artifact["label_encoder"]
    probabilities = model.predict_proba(frame[feature_columns])[0]
    encoded_classes = list(model.classes_)
    labels = label_encoder.inverse_transform(encoded_classes)
    mapping = {
        str(label): round(float(probability), 4)
        for label, probability in zip(labels, probabilities)
    }
    best_index = int(np.argmax(probabilities))

    card = model_card() or {}
    dataset = card.get("dataset") or {}
    return {
        "available": True,
        "predicted_risk": str(labels[best_index]),
        "confidence": round(float(probabilities[best_index]), 4),
        "probabilities": mapping,
        "model": artifact.get("model_name") or card.get("selected_model") or "unknown",
        "trained_at": card.get("trained_at"),
        "dataset_provenance": dataset.get("provenance", "UNKNOWN"),
        "dataset_name": dataset.get("name"),
        "synthetic": bool(card.get("synthetic_smoke_test")),
        "warning": card.get("warning"),
        "class_order": [str(label) for label in labels],
    }


def status() -> dict:
    """Describe artifact availability without fabricating a model claim."""
    directory = artifacts_dir()
    card = model_card()
    artifact = load_artifact()
    artifacts = sorted(
        [
            {"name": path.name, "bytes": path.stat().st_size}
            for path in directory.glob("*.joblib")
        ],
        key=lambda item: item["name"],
    ) if directory.exists() else []

    if card is None:
        return {
            "available": False,
            "enabled": settings.ml_enabled,
            "artifacts_dir": str(directory),
            "artifacts": artifacts,
            "reason": "No model card found. Train a model under backend/ml to enable the ML engine.",
            "active_engine": "explainable-weighted-v1",
            "note": (
                "The baseline weighted engine remains active. No ML metrics are claimed until "
                "a pipeline has actually been trained and a model card exists."
            ),
        }

    models = [
        {
            "model_name": item.get("model_name"),
            "cv_f1_macro_mean": item.get("cv_f1_macro_mean"),
            "cv_f1_macro_std": item.get("cv_f1_macro_std"),
            "holdout": {
                key: (item.get("holdout") or {}).get(key)
                for key in ("accuracy", "balanced_accuracy", "precision_macro", "recall_macro", "f1_macro", "f1_weighted")
            },
        }
        for item in card.get("models", [])
    ]
    dataset = card.get("dataset") or {}
    return {
        "available": artifact is not None,
        "enabled": settings.ml_enabled,
        "artifacts_dir": str(directory),
        "artifacts": artifacts,
        "selected_model": card.get("selected_model"),
        "trained_at": card.get("trained_at"),
        "dataset": {
            "name": dataset.get("name"),
            "source": dataset.get("source"),
            "license": dataset.get("license"),
            "provenance": dataset.get("provenance"),
            "rows": dataset.get("rows"),
            "class_distribution": dataset.get("class_distribution"),
        },
        "synthetic": bool(card.get("synthetic_smoke_test")),
        "warning": card.get("warning"),
        "limitations": card.get("limitations", []),
        "selection_rule": card.get("selection_rule"),
        "features": card.get("features", []),
        "split": card.get("split"),
        "models": models,
        "active_engine": "ml" if artifact is not None else "explainable-weighted-v1",
        "labels": card.get("labels", []),
        "note": (
            "Metrics shown are from an actual training run on the identified dataset. "
            "Synthetic or derived labels are not evidence of real flood-forecast skill."
            if card.get("synthetic_smoke_test")
            else "Metrics reflect the identified dataset and its recorded temporal holdout only; "
            "independent validation is still required."
        ),
    }
