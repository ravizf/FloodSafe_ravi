from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_optional_user, require_roles
from app.database.session import get_db
from app.models import EmergencyAdvisory, FloodZone, User
from app.schemas.advisory import AcknowledgeRequest, AdvisoryCreate, AdvisoryOut
from app.schemas.common import Page
from app.services.serializers import advisory_out

router = APIRouter(prefix="/advisories", tags=["CAP Advisories"])


@router.get("", response_model=Page[AdvisoryOut], summary="List advisory history")
def list_advisories(
    status_filter: str | None = None,
    db: Session = Depends(get_db),
) -> Page[AdvisoryOut]:
    query = db.query(EmergencyAdvisory)
    if status_filter:
        query = query.filter(EmergencyAdvisory.status == status_filter.upper())
    advisories = query.order_by(EmergencyAdvisory.issued_at.desc()).all()
    return Page(items=[advisory_out(advisory) for advisory in advisories], total=len(advisories))


@router.get("/{advisory_id}", response_model=AdvisoryOut, summary="Get advisory")
def get_advisory(advisory_id: int, db: Session = Depends(get_db)) -> AdvisoryOut:
    advisory = db.get(EmergencyAdvisory, advisory_id)
    if advisory is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Advisory not found")
    return advisory_out(advisory)


@router.post("", response_model=AdvisoryOut, status_code=status.HTTP_201_CREATED, summary="Create CAP-inspired advisory")
def create_advisory(
    payload: AdvisoryCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("ADMIN", "RESPONDER")),
) -> AdvisoryOut:
    if payload.zone_id and db.get(FloodZone, payload.zone_id) is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Flood zone not found")
    identifier = f"FS-DEMO-{datetime.now(timezone.utc):%Y%m%d%H%M}-{uuid4().hex[:6].upper()}"
    data = payload.model_dump()
    data["is_demo"] = True
    advisory = EmergencyAdvisory(
        **data,
        identifier=identifier,
        issued_by=user.full_name,
        issued_at=datetime.now(timezone.utc),
    )
    db.add(advisory)
    db.commit()
    db.refresh(advisory)
    return advisory_out(advisory)


@router.post("/{advisory_id}/acknowledge", response_model=AdvisoryOut, summary="Acknowledge advisory")
def acknowledge_advisory(
    advisory_id: int,
    payload: AcknowledgeRequest | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_optional_user),
) -> AdvisoryOut:
    advisory = db.get(EmergencyAdvisory, advisory_id)
    if advisory is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Advisory not found")
    advisory.status = "ACKNOWLEDGED"
    advisory.acknowledged_at = datetime.now(timezone.utc)
    advisory.acknowledged_by = user.full_name if user else (payload.note if payload else "Public viewer")
    db.commit()
    db.refresh(advisory)
    return advisory_out(advisory)
