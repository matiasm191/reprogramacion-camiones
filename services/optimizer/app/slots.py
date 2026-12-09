"""Reception slot assignment with CP-SAT.

Given each delivery's estimated arrival (minutes from scenario start), choose one slot at its
destination such that the truck can still be received (arrival <= slot end, waiting allowed)
and no slot exceeds its dock count. Minimizes waiting, changes vs. the baseline slot and drops.
"""

from __future__ import annotations

from dataclasses import dataclass

from ortools.sat.python import cp_model


@dataclass(frozen=True)
class SlotOption:
    id: str
    site_id: str
    start: int
    end: int
    docks: int


@dataclass(frozen=True)
class SlotRequest:
    delivery_id: str
    site_id: str
    arrival: int
    latest: int
    priority: int
    baseline_slot: str | None = None


@dataclass(frozen=True)
class SlotWeights:
    wait_per_minute: int = 1
    change_penalty: int = 30
    drop_penalty: int = 10_000


def assign_slots(
    requests: list[SlotRequest],
    slots: list[SlotOption],
    weights: SlotWeights = SlotWeights(),
    time_limit_s: float = 5.0,
) -> dict[str, str]:
    """Returns delivery id -> slot id. Deliveries left out could not be received."""
    model = cp_model.CpModel()
    choice: dict[tuple[str, str], cp_model.IntVar] = {}
    objective: list[cp_model.LinearExprT] = []

    for req in requests:
        options = []
        for slot in slots:
            served_at = max(req.arrival, slot.start)
            if slot.site_id != req.site_id or served_at > slot.end or served_at > req.latest:
                continue
            var = model.new_bool_var(f"x[{req.delivery_id},{slot.id}]")
            choice[req.delivery_id, slot.id] = var
            options.append(var)
            cost = weights.wait_per_minute * (served_at - req.arrival)
            if req.baseline_slot is not None and req.baseline_slot != slot.id:
                cost += weights.change_penalty
            objective.append(cost * var)
        dropped = model.new_bool_var(f"drop[{req.delivery_id}]")
        model.add_exactly_one([*options, dropped])
        objective.append(weights.drop_penalty * (6 - req.priority) * dropped)

    for slot in slots:
        used = [v for (_, sid), v in choice.items() if sid == slot.id]
        if used:
            model.add(sum(used) <= slot.docks)

    model.minimize(sum(objective))
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit_s
    solver.parameters.num_workers = 1
    solver.parameters.random_seed = 0
    status = solver.solve(model)
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return {}
    return {d: s for (d, s), v in choice.items() if solver.value(v)}
