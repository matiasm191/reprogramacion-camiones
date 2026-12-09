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
