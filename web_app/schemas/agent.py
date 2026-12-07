from typing import Literal

from pydantic import BaseModel, Field

from .common import Evidence, Module, NonBlank
from .location import LocationCandidate
from .nearby import NearbyResult
from .recommendation import RecommendationResult
from .route import RouteResult
from .weather import WeatherResult


class AgentMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: NonBlank = Field(max_length=2000)


class AgentQuery(BaseModel):
    message: NonBlank = Field(max_length=2000)
    history: list[AgentMessage] = Field(default_factory=list, max_length=20)
    confirmed_origin: Evidence[LocationCandidate] | None = None
    confirmed_destination: Evidence[LocationCandidate] | None = None

    @property
    def has_mock_evidence(self) -> bool:
        return any(place is not None and place.source == "mock"
                   for place in (self.confirmed_origin, self.confirmed_destination))


class AgentResult(BaseModel):
    status: Literal["needs_input", "needs_confirmation", "completed"]
    message: NonBlank
    missing_fields: list[str] = Field(default_factory=list)
    candidates: list[Evidence[LocationCandidate]] = Field(default_factory=list)
    tool_modules: list[Module] = Field(default_factory=list)
    weather: Evidence[WeatherResult] | None = None
    route: Evidence[RouteResult] | None = None
    nearby: Evidence[NearbyResult] | None = None
    recommendation: Evidence[RecommendationResult] | None = None

    @property
    def has_mock_evidence(self) -> bool:
        results = (*self.candidates, self.weather, self.route, self.nearby, self.recommendation)
        return any(result is not None and result.source == "mock" for result in results)
