from fastapi import FastAPI

SERVICE_ID = "predictor"
SCHEMA_VERSION = "0.1.0"

app = FastAPI(title="rc-predictor", version="0.1.0")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": SERVICE_ID, "schemaVersion": SCHEMA_VERSION}
