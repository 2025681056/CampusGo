from typing import Literal

from pydantic import BaseModel, Field, FiniteFloat

from .common import Coordinates, NonBlank

PlaceCategory = Literal["dining", "coffee", "park", "attraction", "mall", "convenience"]


class NearbyQuery(BaseModel):
    center: Coordinates
    category: PlaceCategory
    radius_m: int = Field(1000, ge=1, le=5000)
    limit: int = Field(10, ge=1, le=30)


class NearbyPlace(Coordinates):
    name: NonBlank
    address: str
    category: PlaceCategory
    distance_m: FiniteFloat = Field(ge=0)


class NearbyResult(BaseModel):
    places: list[NearbyPlace] = Field(min_length=1)
