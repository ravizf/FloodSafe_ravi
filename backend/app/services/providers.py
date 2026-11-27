"""Live data-provider adapters.

Implemented against free, keyless public services:

=====================  =============================================  ======================
Provider               Source                                         Provenance label
=====================  =============================================  ======================
Open-Meteo             Weather forecast + current conditions          LIVE / FORECAST
NASA POWER             Daily precipitation (reanalysis/assimilation)  LIVE / REANALYSIS
NASA GIBS              Satellite imagery tile metadata                CONFIGURED METADATA
USGS NWIS              River gauge stage observations (US sites)      LIVE / OBSERVATION
=====================  =============================================  ======================

"Live" means the provider was contacted in this deployment and returned data.
It does **not** mean the value is a validated flood forecast. Every response
carries its provider, attribution, retrieval time and cache state.

A network failure raises :class:`ProviderUnavailable`; callers must surface the
failure honestly instead of substituting invented values.
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx

from app.core.config import settings

_CACHE: dict[str, tuple[float, Any]] = {}


class ProviderUnavailable(RuntimeError):
    """Raised when a live provider cannot be reached or returns invalid data."""


@dataclass(frozen=True)
class ProviderInfo:
    id: str
    name: str
    category: str
    attribution: str
    license: str
    capability: str
    keyless: bool = True
    notes: str = ""
    endpoints: tuple[str, ...] = field(default_factory=tuple)


PROVIDERS: dict[str, ProviderInfo] = {
    "open-meteo": ProviderInfo(
        id="open-meteo",
        name="Open-Meteo weather",
        category="Weather API",
        attribution="Open-Meteo.com",
        license="CC BY 4.0 (non-commercial free tier)",
        capability="current conditions, hourly rainfall and 7-day forecast",
        notes="Keyless public API. Used only when the operator triggers a sync or requests the weather panel.",
        endpoints=("https://api.open-meteo.com",),
    ),
    "nasa-power": ProviderInfo(
        id="nasa-power",
        name="NASA POWER precipitation",
        category="Satellite / reanalysis rainfall",
        attribution="NASA Langley Research Center POWER Project",
        license="NASA open data (public domain, attribution requested)",
        capability="daily precipitation for a point and date range",
        notes=(
            "POWER is a reanalysis/assimilation product, not a live satellite image. "
            "It is not bias-corrected for this demonstration basin."
        ),
        endpoints=("https://power.larc.nasa.gov",),
    ),
    "nasa-gibs": ProviderInfo(
        id="nasa-gibs",
        name="NASA GIBS imagery tiles",
        category="Satellite imagery",
        attribution="NASA Global Imagery Browse Services (GIBS)",
        license="NASA open data (public domain)",
        capability="WMTS imagery tile metadata for visual context",
        notes=(
            "Provides imagery tiles for situational awareness only. No flood-extent segmentation "
            "or automated water detection is performed."
        ),
        endpoints=("https://gibs.earthdata.nasa.gov",),
    ),
    "usgs-nwis": ProviderInfo(
        id="usgs-nwis",
        name="USGS NWIS river gauge",
        category="River gauge observations",
        attribution="U.S. Geological Survey National Water Information System",
        license="US Government public domain",
        capability="observed gauge height (parameter 00065) for a US site",
        notes=(
            "Only valid for USGS sites. The demonstration basin around Nagpur has no USGS gauge, "
            "so this adapter is shown as available but not mapped to a FloodSafe station."
        ),
        endpoints=("https://waterservices.usgs.gov",),
    ),
}


def provider_catalog() -> list[dict]:
    return [
        {
            "id": info.id,
            "name": info.name,
            "category": info.category,
            "attribution": info.attribution,
            "license": info.license,
            "capability": info.capability,
            "keyless": info.keyless,
            "notes": info.notes,
            "endpoints": list(info.endpoints),
            "configured": info.id in {"open-meteo", "nasa-power", "nasa-gibs", "usgs-nwis"},
        }
        for info in PROVIDERS.values()
    ]


def _cached(key: str, ttl_seconds: float) -> Any | None:
    entry = _CACHE.get(key)
    if entry is None:
        return None
    stored_at, value = entry
    if time.monotonic() - stored_at > ttl_seconds:
        _CACHE.pop(key, None)
        return None
    return value


def _store(key: str, value: Any) -> Any:
    _CACHE[key] = (time.monotonic(), value)
    return value


def clear_provider_cache() -> None:
    _CACHE.clear()


def _get_json(url: str, *, params: dict | None = None, timeout: float = 8.0) -> dict:
    try:
        with httpx.Client(timeout=timeout, follow_redirects=True) as client:
            response = client.get(url, params=params, headers={"User-Agent": "FloodSafe-Academic/1.0"})
            response.raise_for_status()
            return response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise ProviderUnavailable(f"{exc.__class__.__name__}: {exc}") from exc


def fetch_open_meteo(
    latitude: float | None = None,
    longitude: float | None = None,
    *,
    ttl_seconds: float = 600.0,
) -> dict:
    """Current weather plus hourly rainfall from Open-Meteo (keyless)."""
    if not settings.open_meteo_enabled:
        raise ProviderUnavailable("Open-Meteo is disabled by configuration")
    lat = latitude if latitude is not None else settings.weather_default_latitude
    lon = longitude if longitude is not None else settings.weather_default_longitude
    key = f"open-meteo:{round(lat, 3)}:{round(lon, 3)}"
    cached = _cached(key, ttl_seconds)
    if cached is not None:
        return {**cached, "cached": True}

    payload = _get_json(
        settings.open_meteo_base_url,
        params={
            "latitude": lat,
            "longitude": lon,
            "current": "temperature_2m,relative_humidity_2m,precipitation,rain,wind_speed_10m",
            "hourly": "precipitation,rain",
            "forecast_days": 2,
            "timezone": "UTC",
        },
        timeout=settings.open_meteo_timeout_seconds,
    )
    current = payload.get("current") or {}
    hourly = payload.get("hourly") or {}
    times = hourly.get("time") or []
    rain = hourly.get("rain") or hourly.get("precipitation") or []
    now_index = 0
    if times:
        now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:00")
        try:
            now_index = times.index(now_iso)
        except ValueError:
            now_index = 0
    next_24 = rain[now_index : now_index + 24]
    result = {
        "provider": "open-meteo",
        "provider_name": PROVIDERS["open-meteo"].name,
        "attribution": PROVIDERS["open-meteo"].attribution,
        "license": PROVIDERS["open-meteo"].license,
        "provenance": "LIVE FORECAST",
        "live": True,
        "cached": False,
        "fetched_at": datetime.now(timezone.utc).isoformat(),
        "location": {"latitude": lat, "longitude": lon},
        "current": {
            "temperature_c": current.get("temperature_2m"),
            "relative_humidity_pct": current.get("relative_humidity_2m"),
            "rain_mm": current.get("rain"),
            "precipitation_mm": current.get("precipitation"),
            "wind_speed_kmh": current.get("wind_speed_10m"),
            "observed_at": current.get("time"),
        },
        "hourly": {
            "start": times[now_index] if times else None,
            "rain_mm_next_24h": [round(float(value or 0), 2) for value in next_24],
        },
        "rain_next_24h_mm": round(sum(float(value or 0) for value in next_24), 2),
        "units": {"rain": "mm", "temperature": "°C", "wind": "km/h"},
        "note": (
            "Forecast/observation from Open-Meteo. It is not a flood forecast and is not "
            "assimilated into the weighted risk engine automatically."
        ),
    }
    return _store(key, result)


def fetch_nasa_power(
    latitude: float | None = None,
    longitude: float | None = None,
    *,
    days: int = 7,
    ttl_seconds: float = 21600.0,
) -> dict:
    """Daily precipitation from NASA POWER (reanalysis, keyless)."""
    if not settings.nasa_power_enabled:
        raise ProviderUnavailable("NASA POWER is disabled by configuration")
    lat = latitude if latitude is not None else settings.weather_default_latitude
    lon = longitude if longitude is not None else settings.weather_default_longitude
    days = max(1, min(days, 30))
    end = datetime.now(timezone.utc).date() - timedelta(days=1)
    start = end - timedelta(days=days - 1)
    key = f"nasa-power:{round(lat, 3)}:{round(lon, 3)}:{start}:{end}"
    cached = _cached(key, ttl_seconds)
    if cached is not None:
        return {**cached, "cached": True}

    payload = _get_json(
        settings.nasa_power_base_url,
        params={
            "parameters": "PRECTOTCORR",
            "community": "AG",
            "longitude": lon,
            "latitude": lat,
            "start": start.strftime("%Y%m%d"),
            "end": end.strftime("%Y%m%d"),
            "format": "JSON",
        },
        timeout=settings.nasa_power_timeout_seconds,
    )
    parameters = (payload.get("properties") or {}).get("parameter") or {}
    series = parameters.get("PRECTOTCORR") or {}
    values = [
        {"date": date, "precipitation_mm": (None if value in (-999, None) else round(float(value), 2))}
        for date, value in sorted(series.items())
    ]
    result = {
        "provider": "nasa-power",
        "provider_name": PROVIDERS["nasa-power"].name,
        "attribution": PROVIDERS["nasa-power"].attribution,
        "license": PROVIDERS["nasa-power"].license,
        "provenance": "LIVE REANALYSIS",
        "live": True,
        "cached": False,
        "fetched_at": datetime.now(timezone.utc).isoformat(),
        "location": {"latitude": lat, "longitude": lon},
        "period": {"start": str(start), "end": str(end)},
        "daily": values,
        "total_mm": round(sum(item["precipitation_mm"] or 0 for item in values), 2),
        "note": (
            "NASA POWER PRECTOTCORR is bias-corrected reanalysis/assimilation, not a live "
            "satellite overpass and not a validated basin rainfall estimate."
        ),
    }
    return _store(key, result)


def fetch_satellite_imagery_metadata(*, ttl_seconds: float = 3600.0) -> dict:
    """Check NASA GIBS WMTS availability and return visual-layer metadata."""
    if not settings.satellite_imagery_enabled:
        raise ProviderUnavailable("Satellite imagery metadata is disabled by configuration")
    key = "nasa-gibs:metadata"
    cached = _cached(key, ttl_seconds)
    if cached is not None:
        return {**cached, "cached": True}

    reachable = False
    status_code: int | None = None
    error: str | None = None
    try:
        with httpx.Client(timeout=settings.satellite_imagery_timeout_seconds, follow_redirects=True) as client:
            response = client.get(
                settings.satellite_imagery_base_url,
                params={"SERVICE": "WMTS", "REQUEST": "GetCapabilities", "VERSION": "1.0.0"},
                headers={"User-Agent": "FloodSafe-Academic/1.0"},
            )
            status_code = response.status_code
            reachable = response.status_code == 200
    except httpx.HTTPError as exc:
        error = f"{exc.__class__.__name__}: {exc}"

    result = {
        "provider": "nasa-gibs",
        "provider_name": PROVIDERS["nasa-gibs"].name,
        "attribution": PROVIDERS["nasa-gibs"].attribution,
        "license": PROVIDERS["nasa-gibs"].license,
        "provenance": "LIVE METADATA" if reachable else "UNREACHABLE",
        "live": reachable,
        "cached": False,
        "reachable": reachable,
        "status_code": status_code,
        "error": error,
        "fetched_at": datetime.now(timezone.utc).isoformat(),
        "layers": [
            {
                "id": "MODIS_Terra_CorrectedReflectance_TrueColor",
                "label": "MODIS Terra true colour (daily)",
                "role": "visual context only",
            },
            {
                "id": "VIIRS_SNPP_CorrectedReflectance_TrueColor",
                "label": "VIIRS SNPP true colour (daily)",
                "role": "visual context only",
            },
            {
                "id": "IMERG_Precipitation_Rate",
                "label": "GPM IMERG precipitation rate",
                "role": "visual context only",
            },
        ],
        "note": (
            "Imagery tiles are visual context. FloodSafe does not run water segmentation on "
            "these tiles and does not derive flood extent from them."
        ),
    }
    return _store(key, result)


def fetch_usgs_gauge(site_id: str, *, ttl_seconds: float = 300.0) -> dict:
    """Observed gauge height for a USGS site (parameter 00065)."""
    if not site_id or not site_id.strip():
        raise ProviderUnavailable("A USGS site identifier is required")
    site = site_id.strip()
    key = f"usgs:{site}"
    cached = _cached(key, ttl_seconds)
    if cached is not None:
        return {**cached, "cached": True}

    payload = _get_json(
        "https://waterservices.usgs.gov/nwis/iv/",
        params={"format": "json", "sites": site, "parameterCd": "00065", "period": "P2D"},
        timeout=12.0,
    )
    series = (payload.get("value") or {}).get("timeSeries") or []
    if not series:
        raise ProviderUnavailable(f"No 00065 gauge-height series returned for USGS site {site}")
    block = series[0]
    values = ((block.get("values") or [{}])[0]).get("value") or []
    latest = values[-1] if values else {}
    source_info = block.get("sourceInfo") or {}
    result = {
        "provider": "usgs-nwis",
        "provider_name": PROVIDERS["usgs-nwis"].name,
        "attribution": PROVIDERS["usgs-nwis"].attribution,
        "license": PROVIDERS["usgs-nwis"].license,
        "provenance": "LIVE OBSERVATION",
        "live": True,
        "cached": False,
        "fetched_at": datetime.now(timezone.utc).isoformat(),
        "site": site,
        "site_name": source_info.get("siteName"),
        "gauge_height": {
            "value": float(latest["value"]) if latest.get("value") not in (None, "") else None,
            "unit": "ft",
            "observed_at": latest.get("dateTime"),
        },
        "sample_count_48h": len(values),
        "note": (
            "USGS stage observations are for the specified US site only. They are not "
            "interpolated to the demonstration basin."
        ),
    }
    return _store(key, result)


def live_provider_snapshot() -> dict:
    """Lightweight status of each provider without forcing a network call."""
    return {
        "items": [
            {
                "id": info.id,
                "name": info.name,
                "category": info.category,
                "provenance": "LIVE CAPABLE",
                "configured": True,
                "keyless": info.keyless,
                "capability": info.capability,
                "attribution": info.attribution,
                "license": info.license,
            }
            for info in PROVIDERS.values()
        ],
        "note": (
            "These providers are implemented and keyless. Status shows 'LIVE CAPABLE' until a "
            "request is made; a successful call is required before claiming live data."
        ),
    }
