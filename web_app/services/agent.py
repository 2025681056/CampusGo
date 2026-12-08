from ..schemas.agent import AgentQuery, AgentResult
from .base import Service


class AgentService(Service[AgentQuery, AgentResult]):
    module = "agent"
    result_model = AgentResult

    def process_user_request(self, request: AgentQuery):
        return self.run(request)
