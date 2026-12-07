from .agent import AgentService
from .location import LocationService
from .nearby import NearbyService
from .recommendation import RecommendationService
from .route import RouteService
from .weather import WeatherService

location = LocationService()
weather = WeatherService()
route = RouteService()
nearby = NearbyService()
recommendation = RecommendationService()
agent = AgentService()


def capabilities():
    services = (location, weather, route, nearby, recommendation, agent)
    return {service.module: service.capability for service in services}
