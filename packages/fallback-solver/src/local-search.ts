/**
 * Búsqueda local sobre rutas VRPTW (mismo modelo y restricciones que `insertion.ts`).
 *
 * Operadores dentro de una ruta:
 * - `two-opt`: invierte un segmento de la ruta (deshace cruces).
 * - `or-opt`: mueve un bloque de 1 a 3 paradas seguidas a otra posición, sin invertirlo.
 *
 * Operadores entre camiones:
 * - `relocate`: mueve un bloque de 1 a 3 paradas de un camión a otro (puede ser uno vacío).
 * - `swap`: intercambia una parada de un camión con una de otro (útil cuando la capacidad
 *   impide `relocate`).
 * - `two-opt-star`: intercambia las colas de dos rutas a partir de un punto de corte en cada una.
 * - `insert-unassigned`: inserta trabajos de `unassigned` en su posición factible más barata.
 *
 * Objetivo lexicográfico: primero minimizar trabajos sin asignar, luego el tiempo total de viaje.
 * Sólo se aplican movimientos que mantienen todas las restricciones duras (capacidad, ventanas,
 * fin de turno) y mejoran el objetivo, así que el resultado nunca es peor que la solución inicial.
 *
 * Estrategia first-improvement: se recorren los operadores en orden fijo y se aplica el primer
 * movimiento que mejora; luego se reinicia. Determinista para una misma entrada.
 */

import {
  insertionHeuristic,
  InvalidInsertionProblemError,
  normalize,
  simulate,
  type InsertionProblem,
  type InsertionResult,
  type InsertionStrategy,
  type NormalizedJob,
  type NormalizedVehicle,
  type VehicleRoute,
} from './insertion'

export type LocalSearchOperator =
  'insert-unassigned' | 'two-opt' | 'or-opt' | 'relocate' | 'swap' | 'two-opt-star'

export const LOCAL_SEARCH_OPERATORS: readonly LocalSearchOperator[] = [
  'insert-unassigned',
  'two-opt',
  'or-opt',
  'relocate',
  'swap',
  'two-opt-star',
]

export interface LocalSearchOptions {
  /** Operadores habilitados (el orden de evaluación es siempre el de `LOCAL_SEARCH_OPERATORS`). */
  operators?: readonly LocalSearchOperator[]
  /** Tope de movimientos aplicados. Por defecto, 10 000. */
  maxIterations?: number
}

export interface LocalSearchResult extends InsertionResult {
  /** Movimientos aplicados en total. */
  iterations: number
  movesApplied: Record<LocalSearchOperator, number>
}

/** Secuencias de trabajos por vehículo (índice = vehículo). */
export type RouteSequences = readonly (readonly number[])[]

export interface SolveRoutingOptions extends LocalSearchOptions {
  strategy?: InsertionStrategy
  /** Por defecto `true`. */
  localSearch?: boolean
}

const EPS = 1e-9
const MAX_BLOCK = 3

interface Context {
  travelTime: readonly (readonly number[])[]
  jobs: readonly NormalizedJob[]
  vehicles: readonly NormalizedVehicle[]
}

interface State {
  sequences: number[][]
  costs: number[]
  loads: number[]
  unassigned: number[]
}

interface Change {
  vehicle: number
  sequence: number[]
}

function routeCost(ctx: Context, vehicle: number, sequence: readonly number[]): number | null {
  if (sequence.length === 0) return 0
  const schedule = simulate(ctx.travelTime, ctx.jobs, ctx.vehicles[vehicle]!, sequence)
  return schedule ? schedule.travelTime : null
}

function routeLoad(ctx: Context, sequence: readonly number[]): number {
  return sequence.reduce((sum, job) => sum + ctx.jobs[job]!.demand, 0)
}

/** Aplica los cambios si son factibles y bajan el costo total; devuelve si se aplicaron. */
function applyIfImproving(ctx: Context, state: State, changes: readonly Change[]): boolean {
  let delta = 0
  const evaluated: { vehicle: number; sequence: number[]; cost: number; load: number }[] = []
  for (const { vehicle, sequence } of changes) {
    const load = routeLoad(ctx, sequence)
    if (load > ctx.vehicles[vehicle]!.capacity) return false
    const cost = routeCost(ctx, vehicle, sequence)
    if (cost === null) return false
    delta += cost - state.costs[vehicle]!
    evaluated.push({ vehicle, sequence, cost, load })
  }
  if (delta >= -EPS) return false
  for (const { vehicle, sequence, cost, load } of evaluated) {
    state.sequences[vehicle] = sequence
    state.costs[vehicle] = cost
    state.loads[vehicle] = load
  }
  return true
}

function insertUnassigned(ctx: Context, state: State): boolean {
  for (let u = 0; u < state.unassigned.length; u++) {
    const jobIndex = state.unassigned[u]!
    const demand = ctx.jobs[jobIndex]!.demand
    let best: { vehicle: number; sequence: number[]; cost: number; delta: number } | null = null
    state.sequences.forEach((sequence, v) => {
      if (state.loads[v]! + demand > ctx.vehicles[v]!.capacity) return
      for (let p = 0; p <= sequence.length; p++) {
        const candidate = [...sequence.slice(0, p), jobIndex, ...sequence.slice(p)]
        const cost = routeCost(ctx, v, candidate)
        if (cost === null) continue
        const delta = cost - state.costs[v]!
        if (!best || delta < best.delta - EPS)
          best = { vehicle: v, sequence: candidate, cost, delta }
      }
    })
    if (best) {
      const { vehicle, sequence, cost } = best
      state.sequences[vehicle] = sequence
      state.costs[vehicle] = cost
      state.loads[vehicle] = state.loads[vehicle]! + demand
      state.unassigned.splice(u, 1)
      return true
    }
  }
  return false
}

function twoOpt(ctx: Context, state: State): boolean {
  for (let v = 0; v < state.sequences.length; v++) {
    const seq = state.sequences[v]!
    for (let i = 0; i < seq.length - 1; i++) {
      for (let j = i + 1; j < seq.length; j++) {
        const candidate = [
          ...seq.slice(0, i),
          ...seq.slice(i, j + 1).reverse(),
          ...seq.slice(j + 1),
        ]
        if (applyIfImproving(ctx, state, [{ vehicle: v, sequence: candidate }])) return true
      }
    }
  }
  return false
}

function orOpt(ctx: Context, state: State): boolean {
  for (let v = 0; v < state.sequences.length; v++) {
    const seq = state.sequences[v]!
    for (let len = 1; len <= MAX_BLOCK; len++) {
      for (let i = 0; i + len <= seq.length; i++) {
        const block = seq.slice(i, i + len)
        const rest = [...seq.slice(0, i), ...seq.slice(i + len)]
        for (let p = 0; p <= rest.length; p++) {
          if (p === i) continue
          const candidate = [...rest.slice(0, p), ...block, ...rest.slice(p)]
          if (applyIfImproving(ctx, state, [{ vehicle: v, sequence: candidate }])) return true
        }
      }
    }
  }
  return false
}

function relocate(ctx: Context, state: State): boolean {
  const n = state.sequences.length
  for (let a = 0; a < n; a++) {
    const from = state.sequences[a]!
    for (let len = 1; len <= MAX_BLOCK; len++) {
      for (let i = 0; i + len <= from.length; i++) {
        const block = from.slice(i, i + len)
        const blockLoad = routeLoad(ctx, block)
        const rest = [...from.slice(0, i), ...from.slice(i + len)]
        for (let b = 0; b < n; b++) {
          if (b === a) continue
          if (state.loads[b]! + blockLoad > ctx.vehicles[b]!.capacity) continue
          const to = state.sequences[b]!
          for (let p = 0; p <= to.length; p++) {
            const candidate = [...to.slice(0, p), ...block, ...to.slice(p)]
            const changes = [
              { vehicle: a, sequence: rest },
              { vehicle: b, sequence: candidate },
            ]
            if (applyIfImproving(ctx, state, changes)) return true
          }
        }
      }
    }
  }
  return false
}

function swap(ctx: Context, state: State): boolean {
  const n = state.sequences.length
  for (let a = 0; a < n; a++) {
    for (let b = a + 1; b < n; b++) {
      const sa = state.sequences[a]!
      const sb = state.sequences[b]!
      for (let i = 0; i < sa.length; i++) {
        for (let j = 0; j < sb.length; j++) {
          const na = sa.slice()
          const nb = sb.slice()
          na[i] = sb[j]!
          nb[j] = sa[i]!
          const changes = [
            { vehicle: a, sequence: na },
            { vehicle: b, sequence: nb },
          ]
          if (applyIfImproving(ctx, state, changes)) return true
        }
      }
    }
  }
  return false
}

function twoOptStar(ctx: Context, state: State): boolean {
  const n = state.sequences.length
  for (let a = 0; a < n; a++) {
    for (let b = a + 1; b < n; b++) {
      const sa = state.sequences[a]!
      const sb = state.sequences[b]!
      for (let i = 0; i <= sa.length; i++) {
        for (let j = 0; j <= sb.length; j++) {
          if (i === sa.length && j === sb.length) continue
          const na = [...sa.slice(0, i), ...sb.slice(j)]
          const nb = [...sb.slice(0, j), ...sa.slice(i)]
          const changes = [
            { vehicle: a, sequence: na },
            { vehicle: b, sequence: nb },
          ]
          if (applyIfImproving(ctx, state, changes)) return true
        }
      }
    }
  }
  return false
}

const RUNNERS: Record<LocalSearchOperator, (ctx: Context, state: State) => boolean> = {
  'insert-unassigned': insertUnassigned,
  'two-opt': twoOpt,
  'or-opt': orOpt,
  relocate,
  swap,
  'two-opt-star': twoOptStar,
}

function toSequences(initial: InsertionResult | RouteSequences, vehicles: number): number[][] {
  if (Array.isArray(initial)) return (initial as RouteSequences).map((seq) => [...seq])
  const sequences: number[][] = Array.from({ length: vehicles }, () => [])
  for (const route of (initial as InsertionResult).routes) {
    if (!Number.isInteger(route.vehicle) || route.vehicle < 0 || route.vehicle >= vehicles) {
      throw new InvalidInsertionProblemError(`initial: vehículo ${String(route.vehicle)} inválido.`)
    }
    sequences[route.vehicle] = route.stops.map((stop) => stop.job)
  }
  return sequences
}

function buildState(ctx: Context, sequences: number[][]): State {
  if (sequences.length !== ctx.vehicles.length) {
    throw new InvalidInsertionProblemError(
      `initial: ${sequences.length} rutas; se esperaban ${ctx.vehicles.length}.`,
    )
  }
  const seen = new Set<number>()
  const costs: number[] = []
  const loads: number[] = []
  sequences.forEach((sequence, v) => {
    for (const job of sequence) {
      if (!Number.isInteger(job) || job < 0 || job >= ctx.jobs.length) {
        throw new InvalidInsertionProblemError(`initial[${v}]: trabajo ${String(job)} inválido.`)
      }
      if (seen.has(job)) {
        throw new InvalidInsertionProblemError(`initial: el trabajo ${job} aparece más de una vez.`)
      }
      seen.add(job)
    }
    const load = routeLoad(ctx, sequence)
    if (load > ctx.vehicles[v]!.capacity) {
      throw new InvalidInsertionProblemError(`initial[${v}]: excede la capacidad.`)
    }
    const cost = routeCost(ctx, v, sequence)
    if (cost === null) {
      throw new InvalidInsertionProblemError(`initial[${v}]: viola ventanas o fin de turno.`)
    }
    costs.push(cost)
    loads.push(load)
  })
  const unassigned = ctx.jobs.map((_, k) => k).filter((k) => !seen.has(k))
  return { sequences, costs, loads, unassigned }
}

function toResult(ctx: Context, state: State): InsertionResult {
  const routes: VehicleRoute[] = state.sequences.map((sequence, v) => {
    const vehicle = ctx.vehicles[v]!
    if (sequence.length === 0) {
      return { vehicle: v, stops: [], load: 0, travelTime: 0, end: vehicle.shiftStart }
    }
    const schedule = simulate(ctx.travelTime, ctx.jobs, vehicle, sequence)!
    return {
      vehicle: v,
      stops: schedule.stops,
      load: state.loads[v]!,
      travelTime: schedule.travelTime,
      end: schedule.end,
    }
  })
  return {
    routes,
    unassigned: [...state.unassigned].sort((a, b) => a - b),
    totalTravelTime: routes.reduce((sum, r) => sum + r.travelTime, 0),
  }
}

/** Mejora una solución factible. Lanza `InvalidInsertionProblemError` si la inicial no lo es. */
export function localSearch(
  problem: InsertionProblem,
  initial: InsertionResult | RouteSequences,
  options: LocalSearchOptions = {},
): LocalSearchResult {
  const { jobs, vehicles } = normalize(problem)
  const ctx: Context = { travelTime: problem.travelTime, jobs, vehicles }
  const state = buildState(ctx, toSequences(initial, vehicles.length))

  const enabled = new Set(options.operators ?? LOCAL_SEARCH_OPERATORS)
  const order = LOCAL_SEARCH_OPERATORS.filter((op) => enabled.has(op))
  const maxIterations = options.maxIterations ?? 10_000
  const movesApplied = Object.fromEntries(LOCAL_SEARCH_OPERATORS.map((op) => [op, 0])) as Record<
    LocalSearchOperator,
    number
  >

  let iterations = 0
  while (iterations < maxIterations) {
    const applied = order.find((op) => RUNNERS[op](ctx, state))
    if (!applied) break
    movesApplied[applied]++
    iterations++
  }

  return { ...toResult(ctx, state), iterations, movesApplied }
}

/** Construcción (`regret-2` por defecto) seguida de búsqueda local. */
export function solveRouting(
  problem: InsertionProblem,
  options: SolveRoutingOptions = {},
): LocalSearchResult {
  const initial = insertionHeuristic(problem, { strategy: options.strategy ?? 'regret-2' })
  if (options.localSearch === false) {
    const movesApplied = Object.fromEntries(LOCAL_SEARCH_OPERATORS.map((op) => [op, 0])) as Record<
      LocalSearchOperator,
      number
    >
    return { ...initial, iterations: 0, movesApplied }
  }
  return localSearch(problem, initial, options)
}
