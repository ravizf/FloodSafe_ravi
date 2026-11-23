"""Synthetic dataset generator for pipeline smoke-testing ONLY.

This is not real flood data. It exists so that the training pipeline can be run
end-to-end without pretending that a real trained model or real performance
figures exist. Any metrics produced from this file are synthetic validation and
must not be cited as flood-model accuracy.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
import pandas as pd

FEATURES = [
    "rainfall_intensity_mm_hr",
    "rainfall_duration_hours",
    "water_level_m",
    "rate_of_rise_m_hr",
    "soil_saturation_pct",
    "elevation_m",
    "drainage_capacity_index",
    "land_use_runoff_coefficient",
]


def generate(rows: int = 1200, seed: int = 42) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    rainfall_intensity = rng.gamma(2.2, 14, rows).clip(0, 180)
    rainfall_duration = rng.gamma(2.0, 4.0, rows).clip(0, 60)
    water_level = rng.normal(2.8, 1.0, rows).clip(0.3, 7.5)
    rate_of_rise = rng.normal(0.12, 0.18, rows).clip(-0.4, 0.9)
    soil = rng.normal(62, 18, rows).clip(5, 100)
    elevation = rng.normal(282, 22, rows).clip(240, 380)
    drainage = rng.normal(58, 17, rows).clip(5, 98)
    runoff = rng.normal(0.56, 0.14, rows).clip(0.08, 0.92)

    latent = (
        0.40 * (rainfall_intensity / 100)
        + 0.25 * (water_level / 5.0)
        + 0.12 * (soil / 100)
        + 0.08 * (rainfall_duration / 24)
        + 0.08 * (1 - drainage / 100)
        + 0.07 * runoff
        + rng.normal(0, 0.06, rows)
    )
    thresholds = [0.24, 0.40, 0.55]
    labels = np.select(
        [latent < thresholds[0], latent < thresholds[1], latent < thresholds[2]],
        ["LOW", "MODERATE", "HIGH"],
        default="CRITICAL",
    )

    return pd.DataFrame(
        {
            "rainfall_intensity_mm_hr": rainfall_intensity.round(2),
            "rainfall_duration_hours": rainfall_duration.round(2),
            "water_level_m": water_level.round(2),
            "rate_of_rise_m_hr": rate_of_rise.round(3),
            "soil_saturation_pct": soil.round(1),
            "elevation_m": elevation.round(1),
            "drainage_capacity_index": drainage.round(1),
            "land_use_runoff_coefficient": runoff.round(3),
            "flood_risk": labels,
        }
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate a SYNTHETIC smoke-test dataset.")
    parser.add_argument("--output", default="ml/data/sample_synthetic.csv")
    parser.add_argument("--rows", type=int, default=1200)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    frame = generate(args.rows, args.seed)
    frame.to_csv(output, index=False)
    print(f"Wrote {len(frame)} SYNTHETIC rows to {output}")
    print("WARNING: this file is not real flood data and cannot validate a real model.")


if __name__ == "__main__":
    main()
