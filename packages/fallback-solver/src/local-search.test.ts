import { describe, expect, it } from 'vitest'

import { regret2Insertion, type InsertionProblem, type InsertionResult } from './insertion'
import { localSearch, solveRouting } from './local-search'

function euclidean(points: readonly (readonly [number, number])[]): number[][] {
  return points.map(([x1, y1]) => points.map(([x2, y2]) => Math.hypot(x1 - x2, y1 - y2)))
}

function sequences(result: InsertionResult): number[][] {
  return result.routes.map((r) => r.stops.map((s) => s.job))
}

/** Verifica restricciones duras y que cada trabajo aparezca a lo sumo una vez. */
function expectFeasible(problem: InsertionProblem, result: InsertionResult): void {
  const seen = new Set<number>(result.unassigned)
  for (const route of result.routes) {
    const vehicle = problem.vehicles[route.vehicle]!
    let load = 0
    for (const stop of route.stops) {
      expect(seen.has(stop.job)).toBe(false)
      seen.add(stop.job)
      const job = problem.jobs[stop.job]!
      load += job.demand ?? 0
      expect(stop.start).toBeGreaterThanOrEqual(job.earliest ?? 0)
      expect(stop.start).toBeLessThanOrEqual(job.latest ?? Infinity)
    }
    expect(load).toBeLessThanOrEqual(vehicle.capacity ?? Infinity)
    expect(route.end).toBeLessThanOrEqual(vehicle.shiftEnd ?? Infinity)
  }
  expect(seen.size).toBe(problem.jobs.length)
}

function lcg(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

function randomProblem(seed: number): InsertionProblem {
  const rand = lcg(seed)
  const n = 14
  const points: [number, number][] = [[50, 50]]
  for (let k = 0; k < n; k++) points.push([rand() * 100, rand() * 100])
  return {
    travelTime: euclidean(points),
    jobs: Array.from({ length: n }, (_, k) => {
      const earliest = Math.floor(rand() * 200)
      return {
        node: k + 1,
        demand: 1 + Math.floor(rand() * 3),
        serviceTime: 5,
        earliest,
        latest: earliest + 60 + Math.floor(rand() * 120),
      }
    }),
    vehicles: Array.from({ length: 3 }, () => ({ startNode: 0, capacity: 10, shiftEnd: 600 })),
  }
}

describe('localSearch: dentro de una ruta', () => {
  // Depósito en (0,0); A=(0,1), B=(1,1), C=(1,0). Óptimo D-A-B-C-D = 4.
  const square: InsertionProblem = {
    travelTime: euclidean([
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 0],
    ]),
    jobs: [{ node: 1 }, { node: 2 }, { node: 3 }],
    vehicles: [{ startNode: 0 }],
  }

  it('2-opt deshace un cruce', () => {
    const result = localSearch(square, [[0, 2, 1]], { operators: ['two-opt'] })
    expect(result.totalTravelTime).toBeCloseTo(4)
    expect(result.movesApplied['two-opt']).toBe(1)
  })

  it('or-opt mueve una parada mal ubicada', () => {
    const result = localSearch(square, [[1, 0, 2]], { operators: ['or-opt'] })
    expect(result.totalTravelTime).toBeCloseTo(4)
    expect(result.movesApplied['or-opt']).toBeGreaterThan(0)
  })

  it('respeta ventanas horarias al elegir entre óptimos', () => {
    // C debe atenderse antes de t=1: de los dos recorridos de costo 4, sólo D-C-B-A-D es factible.
    const problem: InsertionProblem = {
      ...square,
      jobs: [{ node: 1 }, { node: 2 }, { node: 3, latest: 1 }],
    }
    const result = localSearch(problem, [[2, 0, 1]])
    expectFeasible(problem, result)
    expect(sequences(result)).toEqual([[2, 1, 0]])
    expect(result.totalTravelTime).toBeCloseTo(4)
  })
})

describe('localSearch: entre camiones', () => {
  // Depósito 1 en x=0, depósito 2 en x=10; trabajo 0 en x=1, trabajo 1 en x=9.
  const line = (capacity?: number): InsertionProblem => ({
    travelTime: euclidean([
      [0, 0],
      [10, 0],
      [1, 0],
      [9, 0],
    ]),
    jobs: [
      { node: 2, demand: 1 },
      { node: 3, demand: 1 },
    ],
    vehicles: [
      { startNode: 0, capacity },
      { startNode: 1, capacity },
    ],
  })

  it('relocate pasa una entrega al camión más cercano', () => {
    const result = localSearch(line(), [[0, 1], []], { operators: ['relocate'] })
    expect(sequences(result)).toEqual([[0], [1]])
    expect(result.totalTravelTime).toBeCloseTo(4)
  })

  it('swap intercambia cuando la capacidad bloquea relocate', () => {
    const problem = line(1)
    const blocked = localSearch(problem, [[1], [0]], { operators: ['relocate'] })
    expect(blocked.totalTravelTime).toBeCloseTo(36)

    const result = localSearch(problem, [[1], [0]], { operators: ['swap'] })
    expect(sequences(result)).toEqual([[0], [1]])
    expect(result.movesApplied.swap).toBe(1)
  })

  it('2-opt* intercambia colas de rutas', () => {
    const result = localSearch(line(), [[1], [0]], { operators: ['two-opt-star'] })
    expect(result.totalTravelTime).toBeCloseTo(4)
    expect(result.movesApplied['two-opt-star']).toBeGreaterThan(0)
  })

  it('inserta trabajos que estaban sin asignar', () => {
    const result = localSearch(line(), [[], []])
    expect(result.unassigned).toEqual([])
    expect(sequences(result)).toEqual([[0], [1]])
  })
})

describe('localSearch: garantías', () => {
  it('nunca empeora regret-2 y mantiene la factibilidad', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const problem = randomProblem(seed)
      const initial = regret2Insertion(problem)
      const improved = localSearch(problem, initial)
      expectFeasible(problem, improved)
      expect(improved.unassigned.length).toBeLessThanOrEqual(initial.unassigned.length)
      if (improved.unassigned.length === initial.unassigned.length) {
        expect(improved.totalTravelTime).toBeLessThanOrEqual(initial.totalTravelTime + 1e-9)
      }
    }
  })

  it('es determinista', () => {
    const problem = randomProblem(7)
    expect(solveRouting(problem)).toEqual(solveRouting(problem))
  })

  it('respeta maxIterations', () => {
    const problem = randomProblem(3)
    const result = localSearch(problem, [[], [], []], { maxIterations: 2 })
    expect(result.iterations).toBe(2)
  })

  it('rechaza soluciones iniciales inválidas', () => {
    const problem = randomProblem(1)
    expect(() => localSearch(problem, [[0, 0], [], []])).toThrow(/más de una vez/)
    expect(() => localSearch(problem, [[0]])).toThrow(/rutas/)
    expect(() => localSearch(problem, [[99], [], []])).toThrow(/inválido/)
  })
})
