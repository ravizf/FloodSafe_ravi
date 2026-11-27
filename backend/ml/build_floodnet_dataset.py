"""Build a real labelled street-flood dataset from NYC FloodNet + Open-Meteo.

This script assembles *observed* labels and *observed* weather features. Nothing
is simulated and no synthetic rows are mixed in.

Sources
-------
1. NYC Open Data, ``aq7i-eu5q`` — "FloodNet: Street Flooding Events Measured by
   FloodNet Sensors" (NYC Department of Environmental Protection). One row per
   detected flood event per sensor, with the measured maximum water depth.
2. NYC Open Data, ``kb2e-tjy3`` — "FloodNet Sensor Locations" (sensor latitude,
   longitude, borough and installation/removal dates).
3. Open-Meteo Historical Weather API (ERA5-Land reanalysis, CC BY 4.0), daily
   aggregates at one representative point per New York City borough.

Label definition
----------------
For every sensor-day inside the sensor's active period:

* a recorded flood event -> severity from the measured maximum depth
  (``< 4 in`` MODERATE, ``4-12 in`` HIGH, ``>= 12 in`` CRITICAL);
* no recorded event -> LOW.

Honest caveat: FloodNet records an event when a sensor measures more than
10 mm (0.4 in) of water. A day without a recorded event is *absence of a
positive detection*, which is not the same as proof that no street flooding
occurred (sensor outages, ponding away from the sensor and the detection
threshold all create false negatives). This is recorded in the model card and
must be reported with any metric derived from this file.

Spatial resolution caveat
-------------------------
Daily weather is sampled at one representative point per borough rather than at
every sensor. Weather varies less than the sensor network over a day, but this
is a real simplification and is documented with the dataset.

Feature contract
----------------
Only features the running API can supply from ``RiskInput`` are exported as
model features:

    rainfall_intensity_mm_hr, rainfall_duration_hours,
    rainfall_total_mm, soil_saturation_pct

Antecedent-rainfall columns are exported for transparency and future work but
are deliberately excluded from the deployed model, because ``RiskInput`` has no
antecedent-rainfall field and inventing one at inference time would be
fabrication.

Usage (from ``backend/``)::

    .\\.venv\\Scripts\\python.exe -m ml.build_floodnet_dataset
    .\\.venv\\Scripts\\python.exe -m ml.build_floodnet_dataset --refresh
"""

from __future__ import annotations

import argparse
import hashlib
import json
import random
import time
from datetime import date, datetime
from pathlib import Path

import httpx
import pandas as pd

EVENTS_URL = "https://data.cityofnewyork.us/resource/aq7i-eu5q.csv?$limit=50000"
SENSORS_URL = "https://data.cityofnewyork.us/resource/kb2e-tjy3.csv?$limit=5000"
WEATHER_URL = "https://archive-api.open-meteo.com/v1/archive"
DAILY_VARIABLES = [
    "precipitation_sum",
    "precipitation_hours",
    "temperature_2m_max",
    "wind_gusts_10m_max",
    "soil_moisture_0_to_7cm_mean",
]
TIMEZONE = "America/New_York"
LABEL_BINS = [(12.0, "CRITICAL"), (4.0, "HIGH"), (0.0, "MODERATE")]
DATASET_LICENSE = (
    "NYC Open Data Terms of Use (FloodNet, NYC DEP) + Open-Meteo CC BY 4.0"
)
FEATURE_COLUMNS = [
    "rainfall_intensity_mm_hr",
    "rainfall_duration_hours",
    "rainfall_total_mm",
    "soil_saturation_pct",
]
DATASET_COLUMNS = [
    "sensor_id",
    "borough",
    "date",
    *FEATURE_COLUMNS,
    "antecedent_rain_3d_mm",
    "antecedent_rain_7d_mm",
    "temperature_2m_max",
    "wind_gusts_10m_max",
    "max_depth_inches",
    "flood_observed",
    "flood_risk",
]


def _download(url: str, target: "Path", refresh: bool) -> "Path":
    if target.exists() and not refresh and target.stat().st_size > 0:
        return target
    target.parent.mkdir(parents=True, exist_ok=True)
    with httpx.stream("GET", url, timeout=120.0, follow_redirects=True) as response:
        response.raise_for_status()
        with target.open("wb") as handle:
            for chunk in response.iter_bytes():
                handle.write(chunk)
    return target


def _sha256(path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _label(depth_inches: float | None) -> str:
    if depth_inches is None or pd.isna(depth_inches) or depth_inches <= 0:
        return "LOW"
    for threshold, name in LABEL_BINS:
        if depth_inches >= threshold:
            return name
    return "MODERATE"


def _fetch_weather(params: dict) -> dict | list:
    """GET Open-Meteo with backoff on 429/5xx responses."""
    delay = 10.0
    for attempt in range(1, 7):
        with httpx.Client(timeout=240.0, follow_redirects=True) as client:
            response = client.get(WEATHER_URL, params=params)
        if response.status_code == 429 or response.status_code >= 500:
            retry_after = response.headers.get("Retry-After")
            wait = float(retry_after) if retry_after and retry_after.isdigit() else delay
            print(f"Open-Meteo HTTP {response.status_code}; retry {attempt}/6 in {wait:.0f}s")
            time.sleep(wait)
            delay = min(delay * 2, 120.0)
            continue
        response.raise_for_status()
        return response.json()
    raise RuntimeError("Open-Meteo stayed rate limited after six attempts")


def _borough_weather(
    sensors: pd.DataFrame, start: date, end: date, cache_dir, refresh: bool
) -> tuple[pd.DataFrame, list[dict]]:
    """Fetch one daily weather series per borough and derive model features."""
    frames: list[pd.DataFrame] = []
    provenance: list[dict] = []
    centroids = (
        sensors.groupby("borough")[["latitude", "longitude"]].mean().reset_index()
    )
    for index, row in centroids.reset_index(drop=True).iterrows():
        borough = row["borough"]
        cache_file = cache_dir / f"openmeteo_borough_{index:02d}.json"
        payload = None
        if cache_file.exists() and not refresh:
            payload = json.loads(cache_file.read_text(encoding="utf-8"))
        if payload is None:
            payload = _fetch_weather(
                {
                    "latitude": f"{row['latitude']:.5f}",
                    "longitude": f"{row['longitude']:.5f}",
                    "start_date": start.isoformat(),
                    "end_date": end.isoformat(),
                    "daily": ",".join(DAILY_VARIABLES),
                    "timezone": TIMEZONE,
                }
            )
            cache_file.parent.mkdir(parents=True, exist_ok=True)
            cache_file.write_text(json.dumps(payload), encoding="utf-8")
            time.sleep(2.0)
        daily = payload.get("daily") if isinstance(payload, dict) else None
        if not daily:
            continue
        frame = pd.DataFrame(daily)
        frame["borough"] = borough
        frames.append(frame)
        provenance.append(
            {
                "borough": borough,
                "latitude": round(float(row["latitude"]), 5),
                "longitude": round(float(row["longitude"]), 5),
                "days": int(len(frame)),
            }
        )
        print(f"weather: borough {borough} ({len(frame)} days)")

    if not frames:
        raise RuntimeError("No borough weather data was returned by Open-Meteo")
    combined = pd.concat(frames, ignore_index=True)
    combined["date"] = pd.to_datetime(combined["time"]).dt.date
    combined = combined.sort_values(["borough", "date"]).reset_index(drop=True)

    hours = pd.to_numeric(combined["precipitation_hours"], errors="coerce").fillna(0.0)
    rain = pd.to_numeric(combined["precipitation_sum"], errors="coerce").fillna(0.0)
    soil = pd.to_numeric(combined["soil_moisture_0_to_7cm_mean"], errors="coerce") * 100.0
    combined["rainfall_total_mm"] = rain.round(3)
    combined["rainfall_duration_hours"] = hours.round(2)
    combined["rainfall_intensity_mm_hr"] = (rain / hours.where(hours > 0, 1.0)).round(3)
    combined["soil_saturation_pct"] = soil.clip(lower=0, upper=100).round(2)
    shifted = combined.groupby("borough", sort=False)["precipitation_sum"].shift(1)
    for window, column in ((3, "antecedent_rain_3d_mm"), (7, "antecedent_rain_7d_mm")):
        combined[column] = (
            shifted.groupby(combined["borough"])
            .rolling(window, min_periods=1)
            .sum()
            .reset_index(level=0, drop=True)
        )
    return combined, provenance


def _sensor_days(sensor: pd.Series, start: date, end: date, event_dates: set) -> list[date]:
    first = sensor["installed"] if not pd.isna(sensor["installed"]) else start
    last = sensor["removed"] if not pd.isna(sensor["removed"]) else end
    first = max(first, start)
    last = min(last, end)
    if last < first:
        return []
    return [
        day
        for day in pd.date_range(first, last, freq="D").date
        if day not in event_dates
    ]


def build(
    raw_dir,
    output,
    *,
    start: date,
    end: date,
    negatives_per_positive: int,
    seed: int,
    refresh: bool,
) -> dict:
    raw_dir.mkdir(parents=True, exist_ok=True)
    events_path = _download(EVENTS_URL, raw_dir / "floodnet_events.csv", refresh)
    sensors_path = _download(SENSORS_URL, raw_dir / "floodnet_sensors.csv", refresh)

    events = pd.read_csv(events_path)
    sensors = pd.read_csv(sensors_path)
    sensors = sensors.dropna(subset=["latitude", "longitude", "sensor_id"])
    sensors["sensor_id"] = sensors["sensor_id"].astype(str)
    sensors["borough"] = sensors["borough"].fillna("UNKNOWN").astype(str)
    sensors["latitude"] = pd.to_numeric(sensors["latitude"], errors="coerce")
    sensors["longitude"] = pd.to_numeric(sensors["longitude"], errors="coerce")
    sensors = sensors.dropna(subset=["latitude", "longitude"])
    sensors["installed"] = pd.to_datetime(sensors["date_installed"], errors="coerce").dt.date
    sensors["removed"] = pd.to_datetime(sensors["date_removed"], errors="coerce").dt.date

    events["sensor_id"] = events["sensor_id"].astype(str)
    events["event_date"] = pd.to_datetime(events["flood_start_time"], errors="coerce").dt.date
    events = events.dropna(subset=["event_date"])
    events["max_depth_inches"] = pd.to_numeric(events["max_depth_inches"], errors="coerce")
    daily_events = (
        events.groupby(["sensor_id", "event_date"], as_index=False)["max_depth_inches"]
        .max()
        .rename(columns={"event_date": "date"})
    )
    active = sensors[sensors["sensor_id"].isin(daily_events["sensor_id"])].copy()
    print(f"event sensors with coordinates: {len(active)} / {daily_events['sensor_id'].nunique()}")

    weather, weather_sources = _borough_weather(active, start, end, raw_dir, refresh)

    positives = daily_events.merge(
        active[["sensor_id", "borough"]], on="sensor_id", how="inner"
    )
    positives = positives[(positives["date"] >= start) & (positives["date"] <= end)]

    rng = random.Random(seed)
    negative_rows: list[dict] = []
    for _, sensor in active.iterrows():
        sensor_events = set(
            positives.loc[positives["sensor_id"] == sensor["sensor_id"], "date"]
        )
        positives_for_sensor = int(
            len(positives[positives["sensor_id"] == sensor["sensor_id"]])
        )
        wanted = max(1, positives_for_sensor * negatives_per_positive)
        candidates = _sensor_days(sensor, start, end, sensor_events)
        if not candidates:
            continue
        sample = candidates if len(candidates) <= wanted else rng.sample(candidates, wanted)
        for day in sample:
            negative_rows.append(
                {
                    "sensor_id": sensor["sensor_id"],
                    "borough": sensor["borough"],
                    "date": day,
                    "max_depth_inches": 0.0,
                    "flood_observed": False,
                }
            )
    negatives = pd.DataFrame(negative_rows)
    labels = pd.concat(
        [
            positives.assign(flood_observed=True),
            negatives,
        ],
        ignore_index=True,
    )

    dataset = labels.merge(weather, on=["borough", "date"], how="inner")
    dataset["max_depth_inches"] = pd.to_numeric(
        dataset["max_depth_inches"], errors="coerce"
    ).fillna(0.0)
    dataset["flood_observed"] = dataset["flood_observed"].astype(bool)
    dataset["flood_risk"] = dataset["max_depth_inches"].map(_label)
    dataset = dataset[DATASET_COLUMNS].sort_values(["date", "sensor_id"]).reset_index(drop=True)
    dataset.to_csv(output, index=False)

    counts = dataset["flood_risk"].value_counts().to_dict()
    provenance = {
        "built_at": datetime.now().astimezone().isoformat(),
        "output": str(output),
        "rows": int(len(dataset)),
        "date_range": [str(dataset["date"].min()), str(dataset["date"].max())],
        "sensors": int(dataset["sensor_id"].nunique()),
        "boroughs": int(dataset["borough"].nunique()),
        "class_distribution": {str(key): int(value) for key, value in counts.items()},
        "positives": int(dataset["flood_observed"].sum()),
        "negatives_sampled": int((~dataset["flood_observed"]).sum()),
        "negatives_per_positive": negatives_per_positive,
        "seed": seed,
        "feature_contract": FEATURE_COLUMNS,
        "label_definition": (
            "Measured FloodNet maximum depth per sensor-day: <4 in MODERATE, 4-12 in HIGH, "
            ">=12 in CRITICAL; sensor-days without a recorded event are LOW."
        ),
        "label_caveat": (
            "A missing event is absence of a positive detection, not proof of no flooding. "
            "FloodNet triggers above roughly 10 mm of water and sensors can be offline."
        ),
        "spatial_resolution_caveat": (
            "Daily weather comes from one representative Open-Meteo grid point per borough, "
            "not from a point at each sensor."
        ),
        "weather_sources": weather_sources,
        "sources": [
            {
                "name": "NYC Open Data FloodNet street flooding events (aq7i-eu5q)",
                "url": EVENTS_URL,
                "license": "NYC Open Data Terms of Use",
                "sha256": _sha256(events_path),
                "bytes": events_path.stat().st_size,
            },
            {
                "name": "NYC Open Data FloodNet sensor locations (kb2e-tjy3)",
                "url": SENSORS_URL,
                "license": "NYC Open Data Terms of Use",
                "sha256": _sha256(sensors_path),
                "bytes": sensors_path.stat().st_size,
            },
            {
                "name": "Open-Meteo Historical Weather API (ERA5-Land, daily)",
                "url": WEATHER_URL,
                "license": "CC BY 4.0 (Open-Meteo)",
                "timezone": TIMEZONE,
                "variables": DAILY_VARIABLES,
            },
        ],
        "license": DATASET_LICENSE,
    }
    (output.parent / "floodnet_dataset_provenance.json").write_text(
        json.dumps(provenance, indent=2), encoding="utf-8"
    )
    print(
        json.dumps(
            {
                key: provenance[key]
                for key in ("rows", "sensors", "date_range", "class_distribution")
            },
            indent=2,
        )
    )
    return provenance


def main() -> None:
    parser = argparse.ArgumentParser(description="Build the real FloodNet street-flood dataset.")
    parser.add_argument("--raw-dir", default="ml/data/real")
    parser.add_argument("--output", default="ml/data/floodnet_nyc_daily.csv")
    parser.add_argument("--start", default="2020-01-01")
    parser.add_argument("--end", default="2026-11-20")
    parser.add_argument("--negatives-per-positive", type=int, default=3)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--refresh", action="store_true")
    args = parser.parse_args()
    build(
        Path(args.raw_dir),
        Path(args.output),
        start=date.fromisoformat(args.start),
        end=date.fromisoformat(args.end),
        negatives_per_positive=args.negatives_per_positive,
        seed=args.seed,
        refresh=args.refresh,
    )


if __name__ == "__main__":
    main()
