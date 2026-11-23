from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.dependencies import require_roles
from app.database.session import get_db
from app.models import User
from app.services.data_sources import data_stats, fetch_source, list_sources

router = APIRouter(tags=["Data Management"])


@router.get("/data-sources", summary="List modular data-source adapters")
def sources() -> dict:
    return {
        "items": list_sources(),
        "note": (
            "Only the simulated generator is configured. Weather, satellite, DEM, historical "
            "and urban GIS adapters are interface stubs for future integration."
        ),
    }


@router.get("/data-management/stats", summary="Database row counts and provenance")
def stats(db: Session = Depends(get_db)) -> dict:
    data = data_stats(db)
    data["provenance_note"] = "All demonstration telemetry is synthetic unless explicitly imported."
    return data


@router.post("/data-sources/{source_id}/sync", summary="Run a data-source adapter")
def sync_source(
    source_id: str,
    station_id: int | None = None,
    count: int = 1,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("ADMIN", "RESPONDER")),
) -> dict:
    try:
        result = fetch_source(source_id, db, station_id=station_id, count=count)
    except KeyError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Data source not found") from exc
    if result.get("status") == "NOT CONFIGURED":
        raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail=result["note"])
    return result
