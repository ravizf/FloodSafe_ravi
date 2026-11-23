from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.dependencies import require_roles
from app.database.session import get_db
from app.models import EvacuationRoute, FloodZone, Incident, ResponseUnit, Shelter, User
from app.schemas.common import Message, Page
from app.schemas.operations import (
    DEFAULT_CHECKLIST,
    IncidentCreate,
    IncidentOut,
    IncidentUpdate,
    RouteCreate,
    RouteOut,
    RouteUpdate,
    ShelterCreate,
    ShelterOut,
    ShelterUpdate,
    UnitCreate,
    UnitOut,
    UnitUpdate,
)
from app.services.serializers import incident_out, shelter_out, unit_out

router = APIRouter(tags=["Emergency Operations"])


# --------------------------------------------------------------------------
# Shelters
# --------------------------------------------------------------------------
@router.get("/shelters", response_model=Page[ShelterOut], summary="List emergency shelters")
def list_shelters(db: Session = Depends(get_db)) -> Page[ShelterOut]:
    shelters = db.query(Shelter).order_by(Shelter.name).all()
    return Page(items=[shelter_out(shelter) for shelter in shelters], total=len(shelters))


@router.post("/shelters", response_model=ShelterOut, status_code=status.HTTP_201_CREATED, summary="Create shelter")
def create_shelter(
    payload: ShelterCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("ADMIN", "RESPONDER")),
) -> ShelterOut:
    shelter = Shelter(**payload.model_dump())
    db.add(shelter)
    db.commit()
    db.refresh(shelter)
    return shelter_out(shelter)


@router.put("/shelters/{shelter_id}", response_model=ShelterOut, summary="Update shelter")
def update_shelter(
    shelter_id: int,
    payload: ShelterUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("ADMIN", "RESPONDER")),
) -> ShelterOut:
    shelter = db.get(Shelter, shelter_id)
    if shelter is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shelter not found")
    updates = payload.model_dump(exclude_unset=True)
    new_capacity = updates.get("capacity", shelter.capacity)
    new_occupied = updates.get("occupied", shelter.occupied)
    if new_occupied > new_capacity:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="occupied cannot exceed capacity")
    for key, value in updates.items():
        setattr(shelter, key, value)
    db.commit()
    db.refresh(shelter)
    return shelter_out(shelter)


@router.delete("/shelters/{shelter_id}", response_model=Message, summary="Delete shelter")
def delete_shelter(
    shelter_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("ADMIN")),
) -> Message:
    shelter = db.get(Shelter, shelter_id)
    if shelter is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shelter not found")
    db.delete(shelter)
    db.commit()
    return Message(message="Shelter deleted")


# --------------------------------------------------------------------------
# Response units
# --------------------------------------------------------------------------
@router.get("/response-units", response_model=Page[UnitOut], summary="List response units")
def list_units(db: Session = Depends(get_db)) -> Page[UnitOut]:
    units = db.query(ResponseUnit).order_by(ResponseUnit.unit_code).all()
    return Page(items=[unit_out(unit) for unit in units], total=len(units))


@router.post("/response-units", response_model=UnitOut, status_code=status.HTTP_201_CREATED, summary="Create response unit")
def create_unit(
    payload: UnitCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("ADMIN", "RESPONDER")),
) -> UnitOut:
    if db.query(ResponseUnit).filter(ResponseUnit.unit_code == payload.unit_code).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Unit code already exists")
    if payload.assigned_zone_id and db.get(FloodZone, payload.assigned_zone_id) is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="assigned zone not found")
    unit = ResponseUnit(**payload.model_dump())
    db.add(unit)
    db.commit()
    db.refresh(unit)
    return unit_out(unit)


@router.put("/response-units/{unit_id}", response_model=UnitOut, summary="Update response unit")
def update_unit(
    unit_id: int,
    payload: UnitUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("ADMIN", "RESPONDER")),
) -> UnitOut:
    unit = db.get(ResponseUnit, unit_id)
    if unit is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Response unit not found")
    updates = payload.model_dump(exclude_unset=True)
    if updates.get("assigned_zone_id") and db.get(FloodZone, updates["assigned_zone_id"]) is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="assigned zone not found")
    if updates.get("status"):
        updates["status"] = updates["status"].upper()
    for key, value in updates.items():
        setattr(unit, key, value)
    db.commit()
    db.refresh(unit)
    return unit_out(unit)


@router.delete("/response-units/{unit_id}", response_model=Message, summary="Delete response unit")
def delete_unit(
    unit_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("ADMIN")),
) -> Message:
    unit = db.get(ResponseUnit, unit_id)
    if unit is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Response unit not found")
    db.delete(unit)
    db.commit()
    return Message(message="Response unit deleted")


# --------------------------------------------------------------------------
# Evacuation routes
# --------------------------------------------------------------------------
def _line_geometry(payload: RouteCreate | RouteUpdate, existing: EvacuationRoute | None = None) -> dict:
    start_lon = payload.start_lon if getattr(payload, "start_lon", None) is not None else existing.start_lon
    start_lat = payload.start_lat if getattr(payload, "start_lat", None) is not None else existing.start_lat
    end_lon = payload.end_lon if getattr(payload, "end_lon", None) is not None else existing.end_lon
    end_lat = payload.end_lat if getattr(payload, "end_lat", None) is not None else existing.end_lat
    return {
        "type": "LineString",
        "coordinates": [[start_lon, start_lat], [(start_lon + end_lon) / 2 + 0.002, (start_lat + end_lat) / 2 + 0.001], [end_lon, end_lat]],
    }


@router.get("/evacuation-routes", response_model=Page[RouteOut], summary="List evacuation routes")
def list_routes(db: Session = Depends(get_db)) -> Page[RouteOut]:
    routes = db.query(EvacuationRoute).order_by(EvacuationRoute.route_name).all()
    return Page(items=[RouteOut.model_validate(route) for route in routes], total=len(routes))


@router.post("/evacuation-routes", response_model=RouteOut, status_code=status.HTTP_201_CREATED, summary="Create evacuation route")
def create_route(
    payload: RouteCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("ADMIN", "RESPONDER")),
) -> RouteOut:
    data = payload.model_dump()
    data["geometry_geojson"] = payload.geometry_geojson or _line_geometry(payload)
    route = EvacuationRoute(**data)
    db.add(route)
    db.commit()
    db.refresh(route)
    return RouteOut.model_validate(route)


@router.put("/evacuation-routes/{route_id}", response_model=RouteOut, summary="Update evacuation route")
def update_route(
    route_id: int,
    payload: RouteUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("ADMIN", "RESPONDER")),
) -> RouteOut:
    route = db.get(EvacuationRoute, route_id)
    if route is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evacuation route not found")
    updates = payload.model_dump(exclude_unset=True)
    if updates.get("status"):
        updates["status"] = updates["status"].upper()
    if updates.get("risk_level"):
        updates["risk_level"] = updates["risk_level"].upper()
    if not updates.get("geometry_geojson"):
        updates["geometry_geojson"] = _line_geometry(payload, route)
    for key, value in updates.items():
        setattr(route, key, value)
    db.commit()
    db.refresh(route)
    return RouteOut.model_validate(route)


@router.delete("/evacuation-routes/{route_id}", response_model=Message, summary="Delete evacuation route")
def delete_route(
    route_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("ADMIN")),
) -> Message:
    route = db.get(EvacuationRoute, route_id)
    if route is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evacuation route not found")
    db.delete(route)
    db.commit()
    return Message(message="Evacuation route deleted")


# --------------------------------------------------------------------------
# Incidents / checklists
# --------------------------------------------------------------------------
@router.get("/incidents", response_model=Page[IncidentOut], summary="List incidents")
def list_incidents(db: Session = Depends(get_db)) -> Page[IncidentOut]:
    incidents = db.query(Incident).order_by(Incident.created_at.desc()).all()
    return Page(items=[incident_out(incident) for incident in incidents], total=len(incidents))


@router.post("/incidents", response_model=IncidentOut, status_code=status.HTTP_201_CREATED, summary="Create incident")
def create_incident(
    payload: IncidentCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("ADMIN", "RESPONDER")),
) -> IncidentOut:
    if payload.zone_id and db.get(FloodZone, payload.zone_id) is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Flood zone not found")
    data = payload.model_dump()
    data["checklist"] = payload.checklist or [dict(item) for item in DEFAULT_CHECKLIST]
    data["assigned_to"] = payload.assigned_to or user.full_name
    incident = Incident(**data)
    db.add(incident)
    db.commit()
    db.refresh(incident)
    return incident_out(incident)


@router.put("/incidents/{incident_id}", response_model=IncidentOut, summary="Update incident or checklist")
def update_incident(
    incident_id: int,
    payload: IncidentUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("ADMIN", "RESPONDER")),
) -> IncidentOut:
    incident = db.get(Incident, incident_id)
    if incident is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found")
    updates = payload.model_dump(exclude_unset=True)
    if updates.get("zone_id") and db.get(FloodZone, updates["zone_id"]) is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Flood zone not found")
    for key, value in updates.items():
        setattr(incident, key, value)
    incident.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(incident)
    return incident_out(incident)


@router.delete("/incidents/{incident_id}", response_model=Message, summary="Delete incident")
def delete_incident(
    incident_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("ADMIN")),
) -> Message:
    incident = db.get(Incident, incident_id)
    if incident is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found")
    db.delete(incident)
    db.commit()
    return Message(message="Incident deleted")
