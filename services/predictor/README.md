# rc-predictor

**Dueño:** B

Predictor de ETA P50/P90 y probabilidad de nueva demora (LightGBM).

Primer issue: Sprint 4

```bash
cd services/predictor
python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
uvicorn app.main:app --reload --port 8002
pytest
```
