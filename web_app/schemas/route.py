from typing import Literal, Self

from pydantic import BaseModel, Field, FiniteFloat, model_validator

from .common import CoordinateSystem, Coordinates, NonBlank

TravelMode = Literal["walking", "transit", "driving"]


class RouteQuery(BaseModel):
    origin: Coordinates
    destination: Coordinates
    mode: TravelMode = "walking"
    city: NonBlank = Field(default="深圳", max_length=40)


class RouteStep(BaseModel):
    instruction: NonBlank
    distance_m: FiniteFloat = Field(ge=0)
    duration_s: int = Field(ge=0)


class RouteOption(BaseModel):
    distance_m: FiniteFloat = Field(ge=0)
    duration_s: int = Field(ge=0)
    steps: list[RouteStep] = Field(min_length=1)
    geometry: list[Coordinates] = Field(min_length=2)
    coordinate_system: CoordinateSystem

    @model_validator(mode="after")
    def check_geometry(self) -> Self:
        if any(point.coordinate_system != self.coordinate_system for point in self.geometry):
            raise ValueError("路线点与整条路线的坐标系必须一致")
        return self


class RouteResult(BaseModel):
    mode: TravelMode
    routes: list[RouteOption] = Field(min_length=1)
