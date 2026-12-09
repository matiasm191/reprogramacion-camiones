"""Travel times between sites: Dijkstra over usable roads with weather multipliers."""

from __future__ import annotations

import heapq
from dataclasses import dataclass
from datetime import datetime

from .models import RoadClosure, Scenario, WeatherChange, WeatherReport

UNREACHABLE = 10**7


@dataclass(frozen=True)
class Path:
    minutes: int
    roads: tuple[str, ...]


def _overlaps(report: WeatherReport, start: datetime, end: datetime) -> bool:
    return report.window.start < end and report.window.end > start


class RoadNetwork:
    """All-pairs shortest travel times for one scenario snapshot.

    A road is unusable when its status is `closed` or a `road-closure` disruption overlaps the
    planning horizon. `restricted` roads stay usable with `restricted_factor` applied.
    """

    def __init__(
        self,
        scenario: Scenario,
        horizon_end: datetime,
        restricted_factor: float = 1.25,
    ) -> None:
        start = scenario.starts_at
        closed = {
            d.road_id
            for d in scenario.disruptions
            if isinstance(d, RoadClosure) and d.window.start < horizon_end and d.window.end > start
        }
        reports = list(scenario.weather) + [
            d.report for d in scenario.disruptions if isinstance(d, WeatherChange)
        ]
        active = [r for r in reports if _overlaps(r, start, horizon_end)]
        area_factor = max((r.travel_time_factor for r in active if r.site_id is None), default=1.0)
        site_factor: dict[str, float] = {}
        for r in active:
            if r.site_id is not None:
                site_factor[r.site_id] = max(site_factor.get(r.site_id, 1.0), r.travel_time_factor)

        self._adj: dict[str, list[tuple[str, int, str]]] = {s.id: [] for s in scenario.sites}
        for road in scenario.roads:
            if road.status == "closed" or road.id in closed:
                continue
            factor = max(
                area_factor, site_factor.get(road.from_, 1.0), site_factor.get(road.to, 1.0)
            )
            if road.status == "restricted":
                factor *= restricted_factor
            minutes = max(1, round(road.base_minutes * factor))
            self._adj[road.from_].append((road.to, minutes, road.id))
            self._adj[road.to].append((road.from_, minutes, road.id))
        for edges in self._adj.values():
            edges.sort()
        self._paths = {site: self._dijkstra(site) for site in self._adj}

    def _dijkstra(self, source: str) -> dict[str, Path]:
        best: dict[str, Path] = {source: Path(0, ())}
        queue: list[tuple[int, tuple[str, ...], str]] = [(0, (), source)]
        done: set[str] = set()
        while queue:
            minutes, roads, site = heapq.heappop(queue)
            if site in done:
                continue
            done.add(site)
            for nxt, cost, road_id in self._adj[site]:
                candidate = Path(minutes + cost, (*roads, road_id))
                current = best.get(nxt)
                if current is None or (candidate.minutes, candidate.roads) < (
                    current.minutes,
                    current.roads,
                ):
                    best[nxt] = candidate
                    heapq.heappush(queue, (candidate.minutes, candidate.roads, nxt))
        return best

    def path(self, origin: str, destination: str) -> Path | None:
        return self._paths.get(origin, {}).get(destination)

    def minutes(self, origin: str, destination: str) -> int:
        found = self.path(origin, destination)
        return UNREACHABLE if found is None else found.minutes
