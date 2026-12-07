from ..schemas.nearby import NearbyQuery, NearbyResult
from .base import Service


class NearbyService(Service[NearbyQuery, NearbyResult]):
    module = "nearby"
    result_model = NearbyResult

    def search_places(self, request: NearbyQuery):
        return self.run(request)
