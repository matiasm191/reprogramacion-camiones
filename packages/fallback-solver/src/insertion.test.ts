import { describe, expect, it } from 'vitest'
import {
  greedyInsertion,
  insertionHeuristic,
  InvalidInsertionProblemError,
  regret2Insertion,
  type InsertionProblem,
  type InsertionResult,
} from './index'

const INF = Number.POSITIVE_INFINITY

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Matriz de tiempos sobre una recta: |x_i - x_j|. */
function lineMatrix(xs: number[]): number[][] {
  return xs.map((a) => xs.map((b) => Math.abs(a - b)))
}

/** Verificador independiente: recalcula cada ruta y comprueba todas las restricciones duras. */
function assertFeasible(problem: InsertionProblem, result: InsertionResult): void {
  const seen = new Set<number>()
  let total = 0
  for (const route of result.routes) {
    const vehicle = problem.vehicles[route.vehicle]!
    let node = vehicle.startNode
    let time = vehicle.shiftStart ?? 0
    let travel = 0
    let load = 0
    for (const stop of route.stops) {
      expect(seen.has(stop.job)).toBe(false)
      seen.add(stop.job)
      const job = problem.jobs[stop.job]!
      const leg = problem.travelTime[node]![job.node]!
      expect(Number.isFinite(leg)).toBe(true)
      const arrival = time + leg
      const start = Math.max(arrival, job.earliest ?? 0)
      expect(stop.arrival).toBeCloseTo(arrival)
      expect(stop.start).toBeCloseTo(start)
      expect(start).toBeLessThanOrEqual(job.latest ?? INF)
      time = start + (job.serviceTime ?? 0)
      expect(stop.departure).toBeCloseTo(time)
      travel += leg
      load += job.demand ?? 0
      node = job.node
    }
    expect(load).toBeLessThanOrEqual(vehicle.capacity ?? INF)
    expect(route.load).toBe(load)
    if (route.stops.length > 0) {
      const back = problem.travelTime[node]![vehicle.endNode ?? vehicle.startNode]!
      travel += back
      time += back
      expect(time).toBeLessThanOrEqual(vehicle.shiftEnd ?? INF)
      expect(route.end).toBeCloseTo(time)
    }
    expect(route.travelTime).toBeCloseTo(travel)
    total += travel
  }
  for (const job of result.unassigned) expect(seen.has(job)).toBe(false)
  expect(seen.size + result.unassigned.length).toBe(problem.jobs.length)
  expect(result.totalTravelTime).toBeCloseTo(total)
}

describe('insertionHeuristic', () => {
  it('ordena las paradas sobre una recta con un único vehículo', () => {
    const problem: InsertionProblem = {
      travelTime: lineMatrix([0, 3, 1, 2]),
      jobs: [{ node: 1 }, { node: 2 }, { node: 3 }],
      vehicles: [{ startNode: 0 }],
    }
    for (const result of [greedyInsertion(problem), regret2Insertion(problem)]) {
      assertFeasible(problem, result)
      // Ida y vuelta sobre la recta: ambos sentidos cuestan lo mismo.
      expect([
        [1, 2, 0],
        [0, 2, 1],
      ]).toContainEqual(result.routes[0]!.stops.map((s) => s.job))
      expect(result.totalTravelTime).toBe(6)
      expect(result.unassigned).toEqual([])
    }
  })

  it('respeta ventanas horarias aunque alarguen el recorrido', () => {
    const problem: InsertionProblem = {
      travelTime: lineMatrix([0, 1, 2]),
      jobs: [
        { node: 1, earliest: 10, latest: 12 },
        { node: 2, earliest: 0, latest: 3 },
      ],
      vehicles: [{ startNode: 0 }],
    }
    const result = regret2Insertion(problem)
    assertFeasible(problem, result)
    expect(result.routes[0]!.stops.map((s) => s.job)).toEqual([1, 0])
    expect(result.routes[0]!.stops[1]!.start).toBe(10)
  })

  it('reparte por capacidad entre vehículos', () => {
    const problem: InsertionProblem = {
      travelTime: lineMatrix([0, 1, 2, 3]),
      jobs: [
        { node: 1, demand: 6 },
        { node: 2, demand: 6 },
        { node: 3, demand: 6 },
      ],
      vehicles: [
        { startNode: 0, capacity: 10 },
        { startNode: 0, capacity: 10 },
      ],
    }
    const result = regret2Insertion(problem)
    assertFeasible(problem, result)
    expect(result.unassigned).toEqual([2])
    expect(result.routes.every((r) => r.load <= 10)).toBe(true)
  })

  it('deja sin asignar trabajos imposibles (ventana, camino o turno)', () => {
    const problem: InsertionProblem = {
      travelTime: [
        [0, 5, INF],
        [5, 0, INF],
        [INF, INF, 0],
      ],
      jobs: [{ node: 1, latest: 4 }, { node: 2 }, { node: 1, serviceTime: 1 }],
      vehicles: [{ startNode: 0, shiftEnd: 11 }],
    }
    const result = regret2Insertion(problem)
    assertFeasible(problem, result)
    expect(result.unassigned).toEqual([0, 1])
    expect(result.routes[0]!.stops.map((s) => s.job)).toEqual([2])
  })

  it('regret-2 evita la trampa miope del greedy', () => {
    // Nodos: 0 = base A, 1 = base B, 2 = X, 3 = Y. Capacidad 1 por vehículo.
    // Greedy pone X en A (costo 1) y obliga a Y a ir con B (costo 10): total 11.
    // Regret-2 ve que Y pierde 8.5 si no va con A: Y→A (1.5) y X→B (2): total 3.5.
    const travelTime = [
      [0, 9, 0.5, 0.75],
      [9, 0, 1, 5],
      [0.5, 1, 0, 9],
      [0.75, 5, 9, 0],
    ]
    const problem: InsertionProblem = {
      travelTime,
      jobs: [
        { node: 2, demand: 1 },
        { node: 3, demand: 1 },
      ],
      vehicles: [
        { startNode: 0, capacity: 1 },
        { startNode: 1, capacity: 1 },
      ],
    }
    const greedy = greedyInsertion(problem)
    const regret = regret2Insertion(problem)
    assertFeasible(problem, greedy)
    assertFeasible(problem, regret)
    expect(greedy.totalTravelTime).toBe(11)
    expect(regret.totalTravelTime).toBe(3.5)
    expect(regret.routes[0]!.stops.map((s) => s.job)).toEqual([1])
    expect(regret.routes[1]!.stops.map((s) => s.job)).toEqual([0])
  })

  it('usa endNode distinto al de salida', () => {
    const problem: InsertionProblem = {
      travelTime: lineMatrix([0, 1, 4]),
      jobs: [{ node: 1 }],
      vehicles: [{ startNode: 0, endNode: 2 }],
    }
    const result = greedyInsertion(problem)
    assertFeasible(problem, result)
    expect(result.totalTravelTime).toBe(4)
    expect(result.routes[0]!.end).toBe(4)
  })

  it('maneja casos vacíos', () => {
    expect(regret2Insertion({ travelTime: [[0]], jobs: [], vehicles: [{ startNode: 0 }] })).toEqual(
      {
        routes: [{ vehicle: 0, stops: [], load: 0, travelTime: 0, end: 0 }],
        unassigned: [],
        totalTravelTime: 0,
      },
    )
    expect(
      regret2Insertion({ travelTime: [[0]], jobs: [{ node: 0 }], vehicles: [] }).unassigned,
    ).toEqual([0])
  })

  it('es factible y determinista en instancias aleatorias', () => {
    const rand = mulberry32(42)
    for (let trial = 0; trial < 60; trial++) {
      const nodes = 2 + Math.floor(rand() * 12)
      const pts = Array.from({ length: nodes }, () => [rand() * 100, rand() * 100] as const)
      const travelTime = pts.map(([ax, ay]) => pts.map(([bx, by]) => Math.hypot(ax - bx, ay - by)))
      const jobs = Array.from({ length: Math.floor(rand() * 15) }, () => {
        const earliest = rand() * 300
        return {
          node: 1 + Math.floor(rand() * (nodes - 1)),
          demand: Math.floor(rand() * 5),
          serviceTime: rand() * 10,
          earliest,
          latest: earliest + rand() * 150,
        }
      })
      const vehicles = Array.from({ length: 1 + Math.floor(rand() * 3) }, () => ({
        startNode: 0,
        capacity: 5 + Math.floor(rand() * 10),
        shiftEnd: 400 + rand() * 200,
      }))
      const problem: InsertionProblem = { travelTime, jobs, vehicles }
      for (const strategy of ['greedy', 'regret-2'] as const) {
        const a = insertionHeuristic(problem, { strategy })
        assertFeasible(problem, a)
        expect(insertionHeuristic(problem, { strategy })).toEqual(a)
      }
    }
  })

  it('rechaza problemas inválidos', () => {
    const base: InsertionProblem = { travelTime: [[0]], jobs: [], vehicles: [{ startNode: 0 }] }
    expect(() => regret2Insertion({ ...base, travelTime: [[0, 1]] })).toThrow(
      InvalidInsertionProblemError,
    )
    expect(() => regret2Insertion({ ...base, travelTime: [[Number.NaN]] })).toThrow(
      InvalidInsertionProblemError,
    )
    expect(() => regret2Insertion({ ...base, jobs: [{ node: 3 }] })).toThrow(
      InvalidInsertionProblemError,
    )
    expect(() =>
      regret2Insertion({ ...base, jobs: [{ node: 0, earliest: 5, latest: 1 }] }),
    ).toThrow(InvalidInsertionProblemError)
    expect(() => regret2Insertion({ ...base, jobs: [{ node: 0, demand: -1 }] })).toThrow(
      InvalidInsertionProblemError,
    )
    expect(() => regret2Insertion({ ...base, vehicles: [{ startNode: 0, capacity: -1 }] })).toThrow(
      InvalidInsertionProblemError,
    )
  })
})
