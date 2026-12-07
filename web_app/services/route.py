from ..schemas.route import RouteQuery, RouteResult
from .base import Service


class RouteService(Service[RouteQuery, RouteResult]):
    module = "route"
    result_model = RouteResult

    def get_route(self, request: RouteQuery):
        return self.run(request)
