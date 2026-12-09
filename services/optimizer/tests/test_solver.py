from fastapi.testclient import TestClient

from app.main import app
from app.network import RoadNetwork
from app.slots import SlotOption, SlotRequest, assign_slots
from app.solve import SolverParams, solve_scenario
from tests.scenario import BASE, raw, scenario, t, window

FAST = SolverParams(time_limit_seconds=2)


def by_delivery(result):
    return {a.delivery_id: a for a in result.plan.assignments}


def test_network_shortest_path_and_closure():
    s = scenario()
    net = RoadNetwork(s, s.starts_at.replace(hour=23))
    assert net.path("arenera", "lc2").roads == ("rp7",)
    assert net.minutes("arenera", "lc2") == 90

    closed = scenario(
        disruptions=[
            {
                "id": "corte-rp7",
                "kind": "road-closure",
                "detectedAt": t("06:00"),
                "roadId": "rp7",
                "window": window("06:00", "20:00"),
                "reason": "viento",
            }
        ]
    )
    net = RoadNetwork(closed, closed.starts_at.replace(hour=23))
    assert net.path("arenera", "lc2").roads == ("rp17", "lc-link")
    assert net.minutes("arenera", "lc2") == 100


def test_network_weather_factor():
    s = scenario(
        weather=[
            {
                "window": window("06:00", "20:00"),
                "condition": "rain",
                "windKmh": 20,
                "travelTimeFactor": 1.5,
            }
        ]
    )
    net = RoadNetwork(s, s.starts_at.replace(hour=23))
    assert net.minutes("base", "arenera") == 45


def test_solve_serves_compatible_trucks_and_slots():
    result = solve_scenario(scenario(), FAST)
    plan = by_delivery(result)
    assert result.plan.layer == "solver"
    assert result.plan.unassigned == []
    assert plan["pedido-01"].truck_id == "arenero-1"
    assert plan["pedido-02"].truck_id == "cisterna-1"
    assert plan["pedido-02"].driver_id == "ana"
    for a in result.plan.assignments:
        slot = next(s for s in scenario().slots if s.id == a.slot_id)
        assert slot.window.start <= a.arrive_at <= slot.window.end
        assert a.depart_at < a.arrive_at


def test_hazmat_requires_certified_driver():
    data = raw()
    for d in data["drivers"]:
        d["hazmatCertified"] = False
    result = solve_scenario(scenario(drivers=data["drivers"]), FAST)
    assert "pedido-02" in result.plan.unassigned


def test_capacity_excludes_overweight_load():
    data = raw()
    data["loads"][0]["weightKg"] = 35000
    result = solve_scenario(scenario(loads=data["loads"]), FAST)
    assert "pedido-01" in result.plan.unassigned


def test_truck_delay_shifts_arrival_to_later_slot():
    delayed = scenario(
        disruptions=[
            {
                "id": "demora-1",
                "kind": "truck-delay",
                "detectedAt": t("06:00"),
                "truckId": "arenero-1",
                "delayMinutes": 180,
                "reason": "pinchadura",
            }
        ]
    )
    a = by_delivery(solve_scenario(delayed, FAST))["pedido-01"]
    assert a.slot_id == "lc1-b"
    assert a.arrive_at.hour >= 10


def test_driving_limit_drops_delivery():
    data = raw()
    data["drivers"][0]["maxDrivingMinutes"] = 60
    result = solve_scenario(scenario(drivers=data["drivers"]), FAST)
    assert "pedido-01" in result.plan.unassigned


def test_slots_respect_docks_and_minimize_wait():
    slots = [SlotOption("a", "lc1", 120, 240, 1), SlotOption("b", "lc1", 240, 360, 1)]
    requests = [
        SlotRequest("p1", "lc1", arrival=150, latest=400, priority=1),
        SlotRequest("p2", "lc1", arrival=160, latest=400, priority=3),
    ]
    chosen = assign_slots(requests, slots)
    assert sorted(chosen.values()) == ["a", "b"]
    assert chosen["p1"] == "a"


def test_slots_drop_when_arrival_after_every_slot():
    slots = [SlotOption("a", "lc1", 120, 240, 1)]
    assert assign_slots([SlotRequest("p1", "lc1", 300, 400, 1)], slots) == {}


def test_deterministic():
    first = solve_scenario(scenario(), FAST).plan
    second = solve_scenario(scenario(), FAST).plan
    assert first.model_dump() == second.model_dump()


def test_api_solve_round_trip():
    response = TestClient(app).post(
        "/solve", json={"scenario": BASE, "params": {"timeLimitSeconds": 2}}
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["plan"]["layer"] == "solver"
    assert {a["deliveryId"] for a in body["plan"]["assignments"]} == {"pedido-01", "pedido-02"}
    assert body["diagnostics"]["served"] == 2


def test_api_rejects_wrong_schema_version():
    response = TestClient(app).post("/solve", json={"scenario": raw(schemaVersion="0.1.0")})
    assert response.status_code == 422
