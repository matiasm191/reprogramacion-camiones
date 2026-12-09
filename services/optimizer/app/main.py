from fastapi import FastAPI

from .models import SCHEMA_VERSION, Model, Scenario
from .solve import SolveResult, SolverParams, solve_scenario

SERVICE_ID = "optimizer"

app = FastAPI(title="rc-optimizer", version="0.2.0")


class SolveRequest(Model):
    scenario: Scenario
    params: SolverParams = SolverParams()


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": SERVICE_ID, "schemaVersion": SCHEMA_VERSION}


@app.post("/solve", response_model=SolveResult, response_model_by_alias=True)
def solve(request: SolveRequest) -> SolveResult:
    return solve_scenario(request.scenario, request.params)
