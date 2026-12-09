/**
 * Construcción de rutas por inserción (VRPTW con capacidad), estrategias `greedy` y `regret-2`.
 *
 * - `travelTime[i][j]` es el tiempo de viaje del nodo `i` al `j`. `Infinity` = no hay camino.
 * - Cada trabajo (entrega) se visita a lo sumo una vez, dentro de su ventana `[earliest, latest]`
 *   (la ventana restringe el inicio del servicio; llegar antes implica esperar).
 * - Cada vehículo sale de `startNode` no antes de `shiftStart`, respeta `capacity` y debe llegar a
 *   `endNode` no después de `shiftEnd`.
 * - Costo = tiempo total de viaje (sin contar esperas ni servicio).
 * - Los trabajos sin inserción factible quedan en `unassigned`; nunca se viola una restricción dura.
 * - Determinista: los empates se resuelven por menor índice (trabajo, vehículo, posición).
 *
 * `greedy` inserta en cada paso el trabajo con la inserción más barata.
 * `regret-2` inserta primero el trabajo con mayor arrepentimiento: diferencia entre su mejor
 * inserción en un vehículo y la mejor en el segundo vehículo. Si sólo un vehículo lo admite, el
 * arrepentimiento es infinito (hay que insertarlo antes de perder esa única opción).
 */

export type InsertionStrategy = 'greedy' | 'regret-2'

export interface InsertionJob {
  node: number
  demand?: number
  serviceTime?: number
  earliest?: number
  latest?: number
}

export interface InsertionVehicle {
  startNode: number
  /** Por defecto, igual a `startNode`. */
  endNode?: number
  capacity?: number
  shiftStart?: number
  shiftEnd?: number
}

export interface InsertionProblem {
  travelTime: readonly (readonly number[])[]
  jobs: readonly InsertionJob[]
  vehicles: readonly InsertionVehicle[]
}

export interface InsertionOptions {
  strategy?: InsertionStrategy
}

export interface RouteStop {
  job: number
  arrival: number
  /** Inicio del servicio (≥ `arrival`, dentro de la ventana). */
  start: number
  departure: number
}

export interface VehicleRoute {
  vehicle: number
  stops: RouteStop[]
  load: number
  travelTime: number
  /** Hora de llegada a `endNode`. */
  end: number
}

export interface InsertionResult {
  routes: VehicleRoute[]
  /** Trabajos sin inserción factible, en orden ascendente. */
  unassigned: number[]
  totalTravelTime: number
}

export class InvalidInsertionProblemError extends Error {
  override name = 'InvalidInsertionProblemError'
}

/** @internal Compartido con `local-search.ts`; no se exporta desde `index.ts`. */
export interface NormalizedJob {
  node: number
  demand: number
  serviceTime: number
  earliest: number
  latest: number
}

/** @internal */
export interface NormalizedVehicle {
  startNode: number
  endNode: number
  capacity: number
  shiftStart: number
  shiftEnd: number
}

/** @internal */
export interface Schedule {
  stops: RouteStop[]
  travelTime: number
  end: number
}

const INF = Number.POSITIVE_INFINITY

function fail(message: string): never {
  throw new InvalidInsertionProblemError(message)
}

function checkNode(node: number, nodes: number, label: string): void {
  if (!Number.isInteger(node) || node < 0 || node >= nodes) {
    fail(`${label}: nodo ${String(node)} fuera de rango [0, ${nodes - 1}].`)
  }
}

function checkNonNegative(value: number, label: string, allowInfinity: boolean): void {
  if (typeof value !== 'number' || Number.isNaN(value) || value < 0) {
    fail(`${label}: valor inválido ${String(value)}.`)
  }
  if (!allowInfinity && !Number.isFinite(value)) fail(`${label}: debe ser finito.`)
}

/** @internal */
export function normalize(problem: InsertionProblem): {
  jobs: NormalizedJob[]
  vehicles: NormalizedVehicle[]
} {
  const { travelTime } = problem
  const nodes = travelTime.length
  travelTime.forEach((row, i) => {
    if (row.length !== nodes)
      fail(`travelTime: la fila ${i} tiene ${row.length} columnas; se esperaban ${nodes}.`)
    row.forEach((t, j) => checkNonNegative(t, `travelTime[${i}][${j}]`, true))
  })

  const jobs = problem.jobs.map((job, k): NormalizedJob => {
    const label = `jobs[${k}]`
    checkNode(job.node, nodes, label)
    const normalized = {
      node: job.node,
      demand: job.demand ?? 0,
      serviceTime: job.serviceTime ?? 0,
      earliest: job.earliest ?? 0,
      latest: job.latest ?? INF,
    }
    checkNonNegative(normalized.demand, `${label}.demand`, false)
    checkNonNegative(normalized.serviceTime, `${label}.serviceTime`, false)
    checkNonNegative(normalized.earliest, `${label}.earliest`, false)
    checkNonNegative(normalized.latest, `${label}.latest`, true)
    if (normalized.earliest > normalized.latest) fail(`${label}: earliest > latest.`)
    return normalized
  })

  const vehicles = problem.vehicles.map((vehicle, k): NormalizedVehicle => {
    const label = `vehicles[${k}]`
    const endNode = vehicle.endNode ?? vehicle.startNode
    checkNode(vehicle.startNode, nodes, `${label}.startNode`)
    checkNode(endNode, nodes, `${label}.endNode`)
    const normalized = {
      startNode: vehicle.startNode,
      endNode,
      capacity: vehicle.capacity ?? INF,
      shiftStart: vehicle.shiftStart ?? 0,
      shiftEnd: vehicle.shiftEnd ?? INF,
    }
    checkNonNegative(normalized.capacity, `${label}.capacity`, true)
    checkNonNegative(normalized.shiftStart, `${label}.shiftStart`, false)
    checkNonNegative(normalized.shiftEnd, `${label}.shiftEnd`, true)
    if (normalized.shiftStart > normalized.shiftEnd) fail(`${label}: shiftStart > shiftEnd.`)
    return normalized
  })

  return { jobs, vehicles }
}

/**
 * @internal
 * Simula la secuencia; devuelve `null` si viola alguna ventana o el fin de turno.
 */
export function simulate(
  travelTime: readonly (readonly number[])[],
  jobs: readonly NormalizedJob[],
  vehicle: NormalizedVehicle,
  sequence: readonly number[],
): Schedule | null {
  let node = vehicle.startNode
  let time = vehicle.shiftStart
  let travel = 0
  const stops: RouteStop[] = []
  for (const jobIndex of sequence) {
    const job = jobs[jobIndex]!
    const leg = travelTime[node]![job.node]!
    if (!Number.isFinite(leg)) return null
    const arrival = time + leg
    const start = Math.max(arrival, job.earliest)
    if (start > job.latest) return null
    const departure = start + job.serviceTime
    stops.push({ job: jobIndex, arrival, start, departure })
    travel += leg
    time = departure
    node = job.node
  }
  const back = travelTime[node]![vehicle.endNode]!
  if (!Number.isFinite(back)) return null
  const end = time + back
  if (end > vehicle.shiftEnd) return null
  return { stops, travelTime: travel + back, end }
}

interface RouteState {
  sequence: number[]
  load: number
  schedule: Schedule
}

interface BestInsertion {
  cost: number
  vehicle: number
  position: number
}

/** Mejor inserción del trabajo en cada vehículo factible, ordenadas por costo (y luego vehículo). */
function insertionsByVehicle(
  travelTime: readonly (readonly number[])[],
  jobs: readonly NormalizedJob[],
  vehicles: readonly NormalizedVehicle[],
  routes: readonly RouteState[],
  jobIndex: number,
): BestInsertion[] {
  const job = jobs[jobIndex]!
  const options: BestInsertion[] = []
  routes.forEach((route, v) => {
    const vehicle = vehicles[v]!
    if (route.load + job.demand > vehicle.capacity) return
    let best: BestInsertion | null = null
    for (let position = 0; position <= route.sequence.length; position++) {
      const candidate = route.sequence.slice()
      candidate.splice(position, 0, jobIndex)
      const schedule = simulate(travelTime, jobs, vehicle, candidate)
      if (!schedule) continue
      const cost = schedule.travelTime - route.schedule.travelTime
      if (!best || cost < best.cost) best = { cost, vehicle: v, position }
    }
    if (best) options.push(best)
  })
  options.sort((a, b) => a.cost - b.cost || a.vehicle - b.vehicle)
  return options
}

export function insertionHeuristic(
  problem: InsertionProblem,
  options: InsertionOptions = {},
): InsertionResult {
  const strategy = options.strategy ?? 'regret-2'
  const { travelTime } = problem
  const { jobs, vehicles } = normalize(problem)

  const routes: RouteState[] = vehicles.map((vehicle) => {
    const schedule = simulate(travelTime, jobs, vehicle, [])
    // Un vehículo que ni siquiera puede ir y volver vacío no admite trabajos.
    return {
      sequence: [],
      load: 0,
      schedule: schedule ?? { stops: [], travelTime: 0, end: vehicle.shiftStart },
    }
  })
  const usable = vehicles.map((vehicle) => simulate(travelTime, jobs, vehicle, []) !== null)

  const pending = new Set<number>(jobs.map((_, k) => k))
  const unassigned: number[] = []

  while (pending.size > 0) {
    let chosen: { job: number; insertion: BestInsertion; score: number } | null = null
    for (const jobIndex of pending) {
      const candidates = insertionsByVehicle(travelTime, jobs, vehicles, routes, jobIndex).filter(
        (c) => usable[c.vehicle],
      )
      const best = candidates[0]
      if (!best) {
        pending.delete(jobIndex)
        unassigned.push(jobIndex)
        continue
      }
      // Mayor score = más prioritario.
      const score = strategy === 'greedy' ? -best.cost : (candidates[1]?.cost ?? INF) - best.cost
      if (
        !chosen ||
        score > chosen.score ||
        (score === chosen.score && best.cost < chosen.insertion.cost)
      ) {
        chosen = { job: jobIndex, insertion: best, score }
      }
    }
    if (!chosen) break

    const route = routes[chosen.insertion.vehicle]!
    const vehicle = vehicles[chosen.insertion.vehicle]!
    route.sequence.splice(chosen.insertion.position, 0, chosen.job)
    route.load += jobs[chosen.job]!.demand
    route.schedule = simulate(travelTime, jobs, vehicle, route.sequence)!
    pending.delete(chosen.job)
  }

  const result: VehicleRoute[] = routes.map((route, v) => ({
    vehicle: v,
    stops: route.schedule.stops,
    load: route.load,
    travelTime: route.sequence.length > 0 ? route.schedule.travelTime : 0,
    end: route.sequence.length > 0 ? route.schedule.end : vehicles[v]!.shiftStart,
  }))

  return {
    routes: result,
    unassigned: unassigned.sort((a, b) => a - b),
    totalTravelTime: result.reduce((sum, r) => sum + r.travelTime, 0),
  }
}

export function greedyInsertion(problem: InsertionProblem): InsertionResult {
  return insertionHeuristic(problem, { strategy: 'greedy' })
}

export function regret2Insertion(problem: InsertionProblem): InsertionResult {
  return insertionHeuristic(problem, { strategy: 'regret-2' })
}
