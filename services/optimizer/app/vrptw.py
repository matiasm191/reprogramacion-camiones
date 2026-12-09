"""VRPTW with pickup and delivery on OR-Tools Routing.

Each delivery is a pickup node (origin) paired with a delivery node (destination) served by the
same truck. Hard constraints: capacity (kg), load-kind compatibility, hazmat-certified driver,
driver shift, max driving minutes and the arrival window at destination. Deliveries that cannot
be served are dropped through a priority-weighted disjunction and reported as unassigned.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from ortools.constraint_solver import pywrapcp, routing_enums_pb2

from .network import RoadNetwork

Metaheuristic = Literal["greedy-descent", "guided-local-search"]


@dataclass(frozen=True)
class Vehicle:
    truck_id: str
    driver_id: str
    home_site_id: str
    capacity_kg: int
    carries: frozenset[str]
    hazmat_certified: bool
    max_driving_minutes: int
    earliest: int
    latest: int


@dataclass(frozen=True)
class Job:
    delivery_id: str
    origin_id: str
    destination_id: str
    weight_kg: int
    load_kind: str
    hazmat: bool
    priority: int
    open: int
    close: int


@dataclass(frozen=True)
class Visit:
    vehicle: int
    picked_at: int
    arrived_at: int


@dataclass(frozen=True)
class RoutingParams:
    horizon: int
    load_minutes: int = 30
    unload_minutes: int = 30
    drop_penalty: int = 100_000
    time_limit_s: float = 5.0
    metaheuristic: Metaheuristic = "greedy-descent"


@dataclass(frozen=True)
class RoutingResult:
    visits: dict[str, Visit]
    objective: int
    status: str


def can_carry(vehicle: Vehicle, job: Job) -> bool:
    return (
        job.load_kind in vehicle.carries
        and job.weight_kg <= vehicle.capacity_kg
        and (not job.hazmat or vehicle.hazmat_certified)
    )


def solve_routes(
    vehicles: list[Vehicle],
    jobs: list[Job],
    network: RoadNetwork,
    params: RoutingParams,
) -> RoutingResult:
    jobs = [j for j in jobs if j.open <= j.close and any(can_carry(v, j) for v in vehicles)]
    if not vehicles or not jobs:
        return RoutingResult({}, 0, "empty")

    n_vehicles = len(vehicles)
    sites = [v.home_site_id for v in vehicles] * 2
    for job in jobs:
        sites += [job.origin_id, job.destination_id]

    def pickup(j: int) -> int:
        return 2 * n_vehicles + 2 * j

    manager = pywrapcp.RoutingIndexManager(
        len(sites), n_vehicles, list(range(n_vehicles)), list(range(n_vehicles, 2 * n_vehicles))
    )
    routing = pywrapcp.RoutingModel(manager)
    first_job_node = 2 * n_vehicles

    def node_of(index: int) -> int:
        return manager.IndexToNode(index)

    def travel(from_index: int, to_index: int) -> int:
        return network.minutes(sites[node_of(from_index)], sites[node_of(to_index)])

    def service(node: int) -> int:
        if node < first_job_node:
            return 0
        return params.load_minutes if (node - first_job_node) % 2 == 0 else params.unload_minutes

    def elapsed(from_index: int, to_index: int) -> int:
        return service(node_of(from_index)) + travel(from_index, to_index)

    def demand(index: int) -> int:
        node = node_of(index)
        if node < first_job_node:
            return 0
        job = jobs[(node - first_job_node) // 2]
        return job.weight_kg if (node - first_job_node) % 2 == 0 else -job.weight_kg

    travel_cb = routing.RegisterTransitCallback(travel)
    elapsed_cb = routing.RegisterTransitCallback(elapsed)
    demand_cb = routing.RegisterUnaryTransitCallback(demand)
    routing.SetArcCostEvaluatorOfAllVehicles(travel_cb)

    routing.AddDimension(elapsed_cb, params.horizon, params.horizon, False, "time")
    time = routing.GetDimensionOrDie("time")
    routing.AddDimensionWithVehicleCapacity(
        travel_cb, 0, [v.max_driving_minutes for v in vehicles], True, "driving"
    )
    routing.AddDimensionWithVehicleCapacity(
        demand_cb, 0, [v.capacity_kg for v in vehicles], True, "load"
    )

    for v, vehicle in enumerate(vehicles):
        time.CumulVar(routing.Start(v)).SetRange(vehicle.earliest, vehicle.latest)
        time.CumulVar(routing.End(v)).SetRange(vehicle.earliest, vehicle.latest)
        routing.AddVariableMinimizedByFinalizer(time.CumulVar(routing.End(v)))

    solver = routing.solver()
    for j, job in enumerate(jobs):
        p = manager.NodeToIndex(pickup(j))
        d = manager.NodeToIndex(pickup(j) + 1)
        routing.AddPickupAndDelivery(p, d)
        solver.Add(routing.VehicleVar(p) == routing.VehicleVar(d))
        solver.Add(time.CumulVar(p) <= time.CumulVar(d))
        time.CumulVar(d).SetRange(job.open, job.close)
        allowed = [v for v, vehicle in enumerate(vehicles) if can_carry(vehicle, job)]
        # -1 keeps the node droppable through its disjunction.
        routing.VehicleVar(p).SetValues([-1, *allowed])
        routing.VehicleVar(d).SetValues([-1, *allowed])
        routing.AddDisjunction([p, d], params.drop_penalty * (6 - job.priority), 2)
        routing.AddVariableMinimizedByFinalizer(time.CumulVar(d))

    search = pywrapcp.DefaultRoutingSearchParameters()
    search.first_solution_strategy = (
        routing_enums_pb2.FirstSolutionStrategy.PARALLEL_CHEAPEST_INSERTION
    )
    if params.metaheuristic == "guided-local-search":
        search.local_search_metaheuristic = (
            routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
        )
    else:
        search.local_search_metaheuristic = (
            routing_enums_pb2.LocalSearchMetaheuristic.GREEDY_DESCENT
        )
    search.time_limit.FromMilliseconds(max(1, int(params.time_limit_s * 1000)))

    solution = routing.SolveWithParameters(search)
    status = routing.status()
    status_name = routing_enums_pb2.RoutingSearchStatus.Value.Name(status)
    if solution is None:
        return RoutingResult({}, 0, status_name)

    visits: dict[str, Visit] = {}
    for v in range(n_vehicles):
        picked: dict[int, int] = {}
        index = solution.Value(routing.NextVar(routing.Start(v)))
        while not routing.IsEnd(index):
            node = node_of(index)
            j, is_delivery = divmod(node - first_job_node, 2)
            at = solution.Min(time.CumulVar(index))
            if is_delivery:
                visits[jobs[j].delivery_id] = Visit(v, picked[j], at)
            else:
                picked[j] = at
            index = solution.Value(routing.NextVar(index))
    return RoutingResult(visits, solution.ObjectiveValue(), status_name)
