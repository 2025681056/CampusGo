from ..schemas.common import Failure, Success
from ..schemas.agent import AgentQuery, AgentResult
from ..services import registry
from .contract import ERROR_RESPONSES, module_router

router = module_router("agent")


@router.post("/api/agent", response_model=Success[AgentResult],
             responses={**ERROR_RESPONSES, 501: {"model": Failure}})
def process_user_request(body: AgentQuery):
    return registry.agent.process_user_request(body)
