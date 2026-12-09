# rc-optimizer

**Dueño:** B

Solver principal: VRPTW con OR-Tools, CP-SAT para turnos de recepción y reparación local con término de estabilidad.

Primer issue: #14, #15 (Sprint 2)

```bash
cd services/optimizer
python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
uvicorn app.main:app --reload --port 8001
pytest
```
