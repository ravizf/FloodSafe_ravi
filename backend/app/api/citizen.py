from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_roles
from app.database.session import get_db
from app.models import CitizenReport, FloodZone, User
from app.schemas.citizen import CitizenReportCreate, CitizenReportOut, CitizenReportReview
from app.schemas.common import Page
from app.services.serializers import citizen_report_out

router = APIRouter(prefix="/citizen-reports", tags=["Community Safety"])


@router.get("", response_model=Page[CitizenReportOut], summary="List citizen reports")
def list_reports(
    status_filter: str | None = None,
    db: Session = Depends(get_db),
) -> Page[CitizenReportOut]:
    query = db.query(CitizenReport)
    if status_filter:
        query = query.filter(CitizenReport.status == status_filter.upper())
    reports = query.order_by(CitizenReport.created_at.desc()).all()
    return Page(items=[citizen_report_out(report) for report in reports], total=len(reports))


@router.post("", response_model=CitizenReportOut, status_code=status.HTTP_201_CREATED, summary="Submit citizen waterlogging report")
def create_report(payload: CitizenReportCreate, db: Session = Depends(get_db)) -> CitizenReportOut:
    if payload.zone_id and db.get(FloodZone, payload.zone_id) is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Flood zone not found")
    report = CitizenReport(**payload.model_dump(), status="UNVERIFIED")
    db.add(report)
    db.commit()
    db.refresh(report)
    return citizen_report_out(report)


@router.patch("/{report_id}", response_model=CitizenReportOut, summary="Review citizen report")
def review_report(
    report_id: int,
    payload: CitizenReportReview,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("ADMIN", "RESPONDER")),
) -> CitizenReportOut:
    report = db.get(CitizenReport, report_id)
    if report is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Citizen report not found")
    report.status = payload.status
    report.review_note = payload.review_note
    report.reviewed_by = user.full_name
    report.reviewed_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(report)
    return citizen_report_out(report)
