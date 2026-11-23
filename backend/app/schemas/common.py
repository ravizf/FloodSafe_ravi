from datetime import datetime
from typing import Generic, TypeVar

from pydantic import BaseModel, ConfigDict, Field

T = TypeVar("T")


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int


class Message(BaseModel):
    message: str


class HealthResponse(BaseModel):
    status: str
    app: str
    version: str
    environment: str
    database: str
    database_backend: str
    postgis: bool
    timestamp: datetime


class GeoJSONFeature(BaseModel):
    type: str = "Feature"
    geometry: dict | None = None
    properties: dict = Field(default_factory=dict)


class GeoJSONFeatureCollection(BaseModel):
    type: str = "FeatureCollection"
    features: list[GeoJSONFeature]


class SystemHealthItem(BaseModel):
    name: str
    status: str
    detail: str
