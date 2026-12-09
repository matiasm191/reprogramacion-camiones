import { z } from 'zod'

/**
 * Bump on every contract change (semver). PRs that touch this package need 2 reviews.
 * The full v1 entities (Truck, Driver, Load, Road, Destination, Delivery, Weather...) land in issue #2.
 */
export const SCHEMA_VERSION = '0.1.0' as const

export const ModuleOwner = z.enum(['A', 'B', 'A+B'])
export type ModuleOwner = z.infer<typeof ModuleOwner>

export const SolverLayer = z.enum(['ai', 'solver', 'offline'])
export type SolverLayer = z.infer<typeof SolverLayer>

export const MODULES = [
  { id: 'domain', path: 'packages/domain', owner: 'A+B', role: 'Contrato compartido' },
  { id: 'web', path: 'apps/web', owner: 'A', role: 'UI: mapa, Gantt, alternativas, simulador' },
  {
    id: 'simulator',
    path: 'packages/simulator',
    owner: 'A',
    role: 'Eventos discretos con semilla',
  },
  {
    id: 'ai-orchestrator',
    path: 'packages/ai-orchestrator',
    owner: 'A',
    role: 'Agente LLM con tools',
  },
  { id: 'validator', path: 'packages/validator', owner: 'B', role: 'Restricciones duras' },
  {
    id: 'fallback-solver',
    path: 'packages/fallback-solver',
    owner: 'B',
    role: 'Heurísticas offline',
  },
  { id: 'optimizer', path: 'services/optimizer', owner: 'B', role: 'OR-Tools VRPTW + CP-SAT' },
  { id: 'predictor', path: 'services/predictor', owner: 'B', role: 'ETA P50/P90 y P(demora)' },
] as const satisfies ReadonlyArray<{ id: string; path: string; owner: ModuleOwner; role: string }>
