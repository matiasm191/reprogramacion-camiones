"""Pydantic mirror of the @rc/domain v1 contract (SCHEMA_VERSION 1.0.0).

Hand-written until domain exports JSON Schema; then this module is generated from it.
Field names follow the TypeScript contract (camelCase on the wire).
"""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator
from pydantic.alias_generators import to_camel

SCHEMA_VERSION = "1.0.0"

Id = Annotated[str, Field(min_length=1, max_length=64, pattern=r"^[a-z0-9][a-z0-9-]*$")]


class Model(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")


class GeoPoint(Model):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


class TimeWindow(Model):
    start: datetime
    end: datetime

    @model_validator(mode="after")
    def _ordered(self) -> TimeWindow:
        if self.start.tzinfo is None or self.end.tzinfo is None:
            raise ValueError("datetimes need an explicit offset")
        if self.start >= self.end:
            raise ValueError("start must be before end")
        return self


SolverLayer = Literal["ai", "solver", "offline"]
LoadKind = Literal["sand", "water", "chemicals", "pipes", "equipment"]
TruckKind = Literal["sand-hauler", "tanker", "flatbed"]


class Site(Model):
    id: Id
    name: str = Field(min_length=1)
    kind: Literal["base", "sand-plant", "yard", "well-pad"]
    location: GeoPoint


class Road(Model):
    id: Id
    name: str = Field(min_length=1)
    from_: Id = Field(alias="from")
    to: Id
    distance_km: float = Field(gt=0)
    base_minutes: int = Field(gt=0)
    surface: Literal["paved", "gravel", "lease"]
    status: Literal["open", "restricted", "closed"]


class Truck(Model):
    id: Id
    plate: str = Field(min_length=1)
    kind: TruckKind
    capacity_kg: int = Field(gt=0)
    carries: list[LoadKind] = Field(min_length=1)
    home_site_id: Id


class Driver(Model):
    id: Id
    name: str = Field(min_length=1)
    shift: TimeWindow
    max_driving_minutes: int = Field(gt=0)
    hazmat_certified: bool


class Load(Model):
    id: Id
    kind: LoadKind
    weight_kg: int = Field(gt=0)
    hazmat: bool


class ReceptionSlot(Model):
    id: Id
    site_id: Id
    window: TimeWindow
    docks: int = Field(gt=0)


class Delivery(Model):
    id: Id
    load_id: Id
    origin_id: Id
    destination_id: Id
    window: TimeWindow
    priority: int = Field(ge=1, le=5)


class Assignment(Model):
    delivery_id: Id
    truck_id: Id
    driver_id: Id
    slot_id: Id
    depart_at: datetime
    arrive_at: datetime
    route: list[Id] = Field(min_length=1)


class Plan(Model):
    id: Id
    layer: SolverLayer
    created_at: datetime
    assignments: list[Assignment]
    unassigned: list[Id]
    cost: float = Field(ge=0)


WeatherCondition = Literal["clear", "wind", "rain", "snow", "dust"]


class WeatherReport(Model):
    site_id: Id | None = None
    window: TimeWindow
    condition: WeatherCondition
    wind_kmh: float = Field(ge=0)
    travel_time_factor: float = Field(ge=1)


class TruckDelay(Model):
    id: Id
    kind: Literal["truck-delay"]
    detected_at: datetime
    truck_id: Id
    delay_minutes: int = Field(gt=0)
    reason: str = Field(min_length=1)


class RoadClosure(Model):
    id: Id
    kind: Literal["road-closure"]
    detected_at: datetime
    road_id: Id
    window: TimeWindow
    reason: str = Field(min_length=1)


class WeatherChange(Model):
    id: Id
    kind: Literal["weather"]
    detected_at: datetime
    report: WeatherReport


Disruption = Annotated[TruckDelay | RoadClosure | WeatherChange, Field(discriminator="kind")]


class Scenario(Model):
    schema_version: Literal["1.0.0"]
    id: Id
    name: str = Field(min_length=1)
    description: str
    starts_at: datetime
    sites: list[Site] = Field(min_length=1)
    roads: list[Road]
    trucks: list[Truck]
    drivers: list[Driver]
    loads: list[Load]
    slots: list[ReceptionSlot]
    deliveries: list[Delivery]
    weather: list[WeatherReport]
    disruptions: list[Disruption]
    baseline_plan: Plan
