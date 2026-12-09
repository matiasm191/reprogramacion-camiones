"""Minimal deterministic scenario builder (mirrors the shape of @rc/domain fixtures)."""

from __future__ import annotations

from copy import deepcopy
from typing import Any

from app.models import Scenario

DAY = "2026-12-14"


def t(hhmm: str) -> str:
    return f"{DAY}T{hhmm}:00-03:00"


def window(start: str, end: str) -> dict[str, str]:
    return {"start": t(start), "end": t(end)}


def _site(id_: str, kind: str, lat: float) -> dict[str, Any]:
    return {"id": id_, "name": id_, "kind": kind, "location": {"lat": lat, "lng": -68.9}}


def _road(id_: str, a: str, b: str, minutes: int) -> dict[str, Any]:
    return {
        "id": id_,
        "name": id_,
        "from": a,
        "to": b,
        "distanceKm": minutes,
        "baseMinutes": minutes,
        "surface": "paved",
        "status": "open",
    }


BASE: dict[str, Any] = {
    "schemaVersion": "1.0.0",
    "id": "mini",
    "name": "mini",
    "description": "",
    "startsAt": t("06:00"),
    "sites": [
        _site("base", "base", -38.90),
        _site("arenera", "sand-plant", -38.80),
        _site("lc1", "well-pad", -38.40),
        _site("lc2", "well-pad", -38.30),
    ],
    "roads": [
        _road("rn7", "base", "arenera", 30),
        _road("rp17", "arenera", "lc1", 60),
        _road("rp7", "arenera", "lc2", 90),
        _road("lc-link", "lc1", "lc2", 40),
    ],
    "trucks": [
        {
            "id": "arenero-1",
            "plate": "AA111AA",
            "kind": "sand-hauler",
            "capacityKg": 30000,
            "carries": ["sand"],
            "homeSiteId": "base",
        },
        {
            "id": "cisterna-1",
            "plate": "BB222BB",
            "kind": "tanker",
            "capacityKg": 28000,
            "carries": ["water", "chemicals"],
            "homeSiteId": "base",
        },
    ],
    "drivers": [
        {
            "id": "juan",
            "name": "Juan",
            "shift": window("06:00", "18:00"),
            "maxDrivingMinutes": 540,
            "hazmatCertified": False,
        },
        {
            "id": "ana",
            "name": "Ana",
            "shift": window("06:00", "18:00"),
            "maxDrivingMinutes": 540,
            "hazmatCertified": True,
        },
    ],
    "loads": [
        {"id": "arena-1", "kind": "sand", "weightKg": 25000, "hazmat": False},
        {"id": "quimico-1", "kind": "chemicals", "weightKg": 20000, "hazmat": True},
    ],
    "slots": [
        {"id": "lc1-a", "siteId": "lc1", "window": window("08:00", "10:00"), "docks": 1},
        {"id": "lc1-b", "siteId": "lc1", "window": window("10:00", "12:00"), "docks": 1},
        {"id": "lc2-a", "siteId": "lc2", "window": window("09:00", "13:00"), "docks": 2},
    ],
    "deliveries": [
        {
            "id": "pedido-01",
            "loadId": "arena-1",
            "originId": "arenera",
            "destinationId": "lc1",
            "window": window("07:00", "12:00"),
            "priority": 2,
        },
        {
            "id": "pedido-02",
            "loadId": "quimico-1",
            "originId": "arenera",
            "destinationId": "lc2",
            "window": window("08:00", "13:00"),
            "priority": 1,
        },
    ],
    "weather": [],
    "disruptions": [],
    "baselinePlan": {
        "id": "baseline",
        "layer": "offline",
        "createdAt": t("05:00"),
        "assignments": [],
        "unassigned": [],
        "cost": 0,
    },
}


def raw(**overrides: Any) -> dict[str, Any]:
    data = deepcopy(BASE)
    data.update(deepcopy(overrides))
    return data


def scenario(**overrides: Any) -> Scenario:
    return Scenario.model_validate(raw(**overrides))
