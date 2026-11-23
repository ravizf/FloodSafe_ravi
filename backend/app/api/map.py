from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.services.map_service import layer_counts, map_feature_collection, postgis_available

router = APIRouter(prefix="/map", tags=["Tactical GIS"])


@router.get("/geojson", summary="Combined GIS feature collection")
def geojson(db: Session = Depends(get_db)) -> dict:
    data = map_feature_collection(db)
    data["metadata"] = {
        "coordinate_system": "EPSG:4326",
        "data_provenance": "SIMULATED DEMONSTRATION DATA",
        "postgis": postgis_available(db),
        "geospatial_storage": "GeoJSON in PostgreSQL (PostGIS extension optional/not installed)",
        "note": "Demo coordinates for a demonstration basin around Nagpur. Not surveyed or operational.",
    }
    return data


@router.get("/layers", summary="Layer counts and availability")
def layers(db: Session = Depends(get_db)) -> dict:
    counts = layer_counts(db)
    counts["postgis"] = postgis_available(db)
    return {"counts": counts, "provenance": "SIMULATED", "coordinate_system": "EPSG:4326"}
