import { SCHEMA_VERSION } from '@rc/domain'

export const MODULE_ID = 'fallback-solver' as const
export const COMPATIBLE_SCHEMA_VERSION = SCHEMA_VERSION

export {
  FORBIDDEN,
  hungarian,
  InvalidCostMatrixError,
  type AssignmentResult,
  type HungarianOptions,
} from './hungarian'

export {
  greedyInsertion,
  insertionHeuristic,
  InvalidInsertionProblemError,
  regret2Insertion,
  type InsertionJob,
  type InsertionOptions,
  type InsertionProblem,
  type InsertionResult,
  type InsertionStrategy,
  type InsertionVehicle,
  type RouteStop,
  type VehicleRoute,
} from './insertion'

export {
  LOCAL_SEARCH_OPERATORS,
  localSearch,
  solveRouting,
  type LocalSearchOperator,
  type LocalSearchOptions,
  type LocalSearchResult,
  type RouteSequences,
  type SolveRoutingOptions,
} from './local-search'
