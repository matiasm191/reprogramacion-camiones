"""Scenario -> Plan: route, assign reception slots, re-route inside the chosen slots."""

from __future__ import annotations

import time
from dataclasses import replace
from datetime import datetime, timedelta

from pydantic import Field

from .models import Assignment, Model, Plan, Scenario, TruckDelay
from .network import RoadNetwork
from .slots import SlotOption, SlotRequest, SlotWeights, assign_slots
from .vrptw import Job, Metaheuristic, RoutingParams, Vehicle, solve_routes


class SolverParams(Model):
    """Tunable weights and operating rules. Nothing normative is hardcoded in the solver."""

    time_limit_seconds: float = Field(default=15.0, gt=0, le=60)
    load_minutes: int = Field(default=30, ge=0)
    unload_minutes: int = Field(default=30, ge=0)
    restricted_road_factor: float = Field(default=1.25, ge=1)
    drop_penalty: int = Field(default=100_000, gt=0)
    slot_wait_per_minute: int = Field(default=1, ge=0)
    slot_change_penalty: int = Field(default=30, ge=0)
    metaheuristic: Metaheuristic = "greedy-descent"


class Diagnostics(Model):
    routing_status: str
    elapsed_ms: int
    served: int
    total: int


class SolveResult(Model):
    plan: Plan
    diagnostics: Diagnostics


def _minutes(t: datetime, origin: datetime) -> int:
    return round((t - origin).total_seconds() / 60)


def _pair_vehicles(scenario: Scenario) -> list[tuple[str, str]]:
    """Truck/driver pairs: keep baseline pairings, then match the rest in list order."""
    pairs: dict[str, str] = {}
    for a in scenario.baseline_plan.assignments:
        if a.truck_id not in pairs and a.driver_id not in pairs.values():
            pairs[a.truck_id] = a.driver_id
    free = [d.id for d in scenario.drivers if d.id not in pairs.values()]
    for truck in scenario.trucks:
        if truck.id not in pairs and free:
            pairs[truck.id] = free.pop(0)
    return [(t.id, pairs[t.id]) for t in scenario.trucks if t.id in pairs]


def solve_scenario(scenario: Scenario, params: SolverParams | None = None) -> SolveResult:
    params = params or SolverParams()
    started = time.monotonic()
    t0 = scenario.starts_at
    horizon_end = max(
        [d.shift.end for d in scenario.drivers]
        + [s.window.end for s in scenario.slots]
        + [d.window.end for d in scenario.deliveries]
        + [t0 + timedelta(hours=24)]
    )
    horizon = _minutes(horizon_end, t0)
    network = RoadNetwork(scenario, horizon_end, params.restricted_road_factor)

    trucks = {t.id: t for t in scenario.trucks}
    drivers = {d.id: d for d in scenario.drivers}
    loads = {ld.id: ld for ld in scenario.loads}
    delays = {
        d.truck_id: (d.detected_at, d.delay_minutes)
        for d in scenario.disruptions
        if isinstance(d, TruckDelay)
    }

    vehicles: list[Vehicle] = []
    for truck_id, driver_id in _pair_vehicles(scenario):
        truck, driver = trucks[truck_id], drivers[driver_id]
        ready = driver.shift.start
        if truck_id in delays:
            detected_at, delay = delays[truck_id]
            ready = max(ready, detected_at) + timedelta(minutes=delay)
        earliest = max(_minutes(ready, t0), 0)
        vehicles.append(
            Vehicle(
                truck_id=truck.id,
                driver_id=driver.id,
                home_site_id=truck.home_site_id,
                capacity_kg=truck.capacity_kg,
                carries=frozenset(truck.carries),
                hazmat_certified=driver.hazmat_certified,
                max_driving_minutes=driver.max_driving_minutes,
                earliest=earliest,
                latest=min(_minutes(driver.shift.end, t0), horizon),
            )
        )

    slot_options = [
        SlotOption(
            s.id, s.site_id, _minutes(s.window.start, t0), _minutes(s.window.end, t0), s.docks
        )
        for s in scenario.slots
    ]
    jobs: list[Job] = []
    for delivery in scenario.deliveries:
        at_site = [s for s in slot_options if s.site_id == delivery.destination_id]
        if not at_site or network.path(delivery.origin_id, delivery.destination_id) is None:
            continue
        load = loads[delivery.load_id]
        jobs.append(
            Job(
                delivery_id=delivery.id,
                origin_id=delivery.origin_id,
                destination_id=delivery.destination_id,
                weight_kg=load.weight_kg,
                load_kind=load.kind,
                hazmat=load.hazmat,
                priority=delivery.priority,
                open=max(_minutes(delivery.window.start, t0), min(s.start for s in at_site)),
                close=min(_minutes(delivery.window.end, t0), max(s.end for s in at_site)),
            )
        )

    routing_params = RoutingParams(
        horizon=horizon,
        load_minutes=params.load_minutes,
        unload_minutes=params.unload_minutes,
        drop_penalty=params.drop_penalty,
        time_limit_s=params.time_limit_seconds * 0.4,
        metaheuristic=params.metaheuristic,
    )
    first = solve_routes(vehicles, jobs, network, routing_params)

    baseline_slot = {a.delivery_id: a.slot_id for a in scenario.baseline_plan.assignments}
    jobs_by_id = {j.delivery_id: j for j in jobs}
    requests = [
        SlotRequest(
            delivery_id=delivery_id,
            site_id=jobs_by_id[delivery_id].destination_id,
            arrival=visit.arrived_at,
            latest=jobs_by_id[delivery_id].close,
            priority=jobs_by_id[delivery_id].priority,
            baseline_slot=baseline_slot.get(delivery_id),
        )
        for delivery_id, visit in sorted(first.visits.items())
    ]
    chosen = assign_slots(
        requests,
        slot_options,
        SlotWeights(params.slot_wait_per_minute, params.slot_change_penalty, params.drop_penalty),
        time_limit_s=params.time_limit_seconds * 0.2,
    )

    slot_by_id = {s.id: s for s in slot_options}
    pinned = [
        replace(
            job,
            open=max(job.open, slot_by_id[chosen[job.delivery_id]].start),
            close=min(job.close, slot_by_id[chosen[job.delivery_id]].end),
        )
        for job in jobs
        if job.delivery_id in chosen
    ]
    final = solve_routes(
        vehicles,
        pinned,
        network,
        replace(routing_params, time_limit_s=params.time_limit_seconds * 0.4),
    )

    def at(minutes: int) -> datetime:
        return t0 + timedelta(minutes=minutes)

    deliveries = {d.id: d for d in scenario.deliveries}
    assignments: list[Assignment] = []
    for delivery_id, visit in sorted(final.visits.items()):
        delivery = deliveries[delivery_id]
        vehicle = vehicles[visit.vehicle]
        path = network.path(delivery.origin_id, delivery.destination_id)
        assert path is not None
        assignments.append(
            Assignment(
                delivery_id=delivery_id,
                truck_id=vehicle.truck_id,
                driver_id=vehicle.driver_id,
                slot_id=chosen[delivery_id],
                depart_at=at(visit.picked_at + params.load_minutes),
                arrive_at=at(visit.arrived_at),
                route=list(path.roads),
            )
        )

    served = {a.delivery_id for a in assignments}
    plan = Plan(
        id=f"solver-{scenario.id}",
        layer="solver",
        created_at=t0,
        assignments=assignments,
        unassigned=[d.id for d in scenario.deliveries if d.id not in served],
        cost=float(final.objective),
    )
    return SolveResult(
        plan=plan,
        diagnostics=Diagnostics(
            routing_status=final.status,
            elapsed_ms=round((time.monotonic() - started) * 1000),
            served=len(served),
            total=len(scenario.deliveries),
        ),
    )
