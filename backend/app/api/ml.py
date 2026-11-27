from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.database.session import get_db
from app.models import User
from app.schemas.prediction import RiskInput
from app.services import ml_registry

router = APIRouter(prefix="/ml", tags=["Machine Learning"])


@router.get("/status", summary="Trained-model availability and honest evaluation status")
def ml_status() -> dict:
    return ml_registry.status()


@router.get("/models", summary="Models present in the artifact directory")
def ml_models() -> dict:
    data = ml_registry.status()
    return {
        "items": data.get("models", []),
        "selected_model": data.get("selected_model"),
        "selection_rule": data.get("selection_rule"),
        "dataset": data.get("dataset"),
        "synthetic": data.get("synthetic"),
        "warning": data.get("warning"),
    }


@router.get("/model-card", summary="Full model card produced by the training run")
def model_card() -> dict:
    card = ml_registry.model_card()
    if card is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No model card exists. Run backend/ml/train_risk_model.py first.",
        )
    return card


@router.post("/predict", summary="Classify risk with the trained model")
def ml_predict(payload: RiskInput, _: User = Depends(get_current_user)) -> dict:
    if ml_registry.load_artifact() is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "No trained ML artifact is available. The baseline weighted engine remains active; "
                "train a model under backend/ml before calling this endpoint."
            ),
        )
    try:
        return ml_registry.predict(payload.model_dump(mode="json"))
    except RuntimeError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
