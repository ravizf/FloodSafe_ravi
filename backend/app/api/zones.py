from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.dependencies import require_roles
from app.database.session import get_db
from app.models import FloodZone, User
from app.schemas.common import Message, Page
from app.schemas.zone import ZoneCreate, ZoneOut, ZoneUpdate

router = APIRouter(prefix="/flood-zones", tags=["Flood Zones"])


@router.get("", response_model=Page[ZoneOut], summary="List flood-risk zones")
def list_zones(
    risk_level: str | None = None,
    db: Session = Depends(get_db),
) -> Page[ZoneOut]:
    query = db.query(FloodZone)
    if risk_level:
        query = query.filter(FloodZone.risk_level == risk_level.upper())
    zones = query.order_by(FloodZone.risk_score.desc()).all()
    return Page(items=[ZoneOut.model_validate(zone) for zone in zones], total=len(zones))


@router.get("/{zone_id}", response_model=ZoneOut, summary="Get flood zone")
def get_zone(zone_id: int, db: Session = Depends(get_db)) -> ZoneOut:
    zone = db.get(FloodZone, zone_id)
    if zone is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Flood zone not found")
    return ZoneOut.model_validate(zone)


@router.post("", response_model=ZoneOut, status_code=status.HTTP_201_CREATED, summary="Create flood zone")
def create_zone(
    payload: ZoneCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("ADMIN")),
) -> ZoneOut:
    if db.query(FloodZone).filter(FloodZone.code == payload.code).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Zone code already exists")
    zone = FloodZone(**payload.model_dump())
    db.add(zone)
    db.commit()
    db.refresh(zone)
    return ZoneOut.model_validate(zone)


@router.put("/{zone_id}", response_model=ZoneOut, summary="Update flood zone")
def update_zone(
    zone_id: int,
    payload: ZoneUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("ADMIN", "RESPONDER")),
) -> ZoneOut:
    zone = db.get(FloodZone, zone_id)
    if zone is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Flood zone not found")
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(zone, key, value)
    db.commit()
    db.refresh(zone)
    return ZoneOut.model_validate(zone)


@router.delete("/{zone_id}", response_model=Message, summary="Delete flood zone")
def delete_zone(
    zone_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("ADMIN")),
) -> Message:
    zone = db.get(FloodZone, zone_id)
    if zone is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Flood zone not found")
    db.delete(zone)
    db.commit()
    return Message(message="Flood zone deleted")
