from fastapi import APIRouter

from app.api import (
    advisories,
    auth,
    citizen,
    dashboard,
    data,
    ingest,
    map,
    ml,
    notifications,
    operations,
    predictions,
    stations,
    system,
    zones,
)

api_router = APIRouter()
api_router.include_router(system.router)
api_router.include_router(auth.router)
api_router.include_router(dashboard.router)
api_router.include_router(stations.router)
api_router.include_router(zones.router)
api_router.include_router(map.router)
api_router.include_router(operations.router)
api_router.include_router(advisories.router)
api_router.include_router(predictions.router)
api_router.include_router(citizen.router)
api_router.include_router(data.router)
api_router.include_router(ingest.router)
api_router.include_router(notifications.router)
api_router.include_router(ml.router)
