from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.services.dashboard import dashboard_summary

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get("/summary", summary="Command-centre dashboard aggregates")
def summary(db: Session = Depends(get_db)) -> dict:
    return dashboard_summary(db)


@router.get("/system-health", summary="System health cards")
def system_health(db: Session = Depends(get_db)) -> dict:
    data = dashboard_summary(db)
    return {"generated_at": data["generated_at"], "health": data["system_health"], "quick_stats": data["quick_stats"]}
