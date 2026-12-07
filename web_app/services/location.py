import os

import weather_mcp

from ..schemas.common import Capability
from ..schemas.location import LocationQuery, LocationResult, SearchRequest
from .base import Service, ServiceError, unwrap_mcp


class LocationService(Service[LocationQuery, LocationResult]):
    module = "location"
    result_model = LocationResult

    def __init__(self):
        super().__init__(self._search)

    @property
    def capability(self) -> Capability:
        if not (os.getenv("AMAP_KEY") or "").strip():
            return "unavailable"
        return super().capability

    def legacy(self, request: SearchRequest) -> dict:
        return weather_mcp.search_location(request.keyword.strip(), request.city.strip())

    def search_location(self, request: LocationQuery):
        return self.run(request)

    def _search(self, request: LocationQuery) -> dict:
        data = unwrap_mcp(self.legacy(request))
        if data.get("exact_match") == [] and data.get("fuzzy_match") == []:
            raise ServiceError(404, "NO_RESULTS", "没有找到匹配地点")
        return data
