import { describe, expect, it } from 'vitest'
import { MODULES, SCHEMA_VERSION, SolverLayer } from './index'

describe('domain', () => {
  it('exposes a semver schema version', () => {
    expect(SCHEMA_VERSION).toMatch(/^\d+\.\d+\.\d+$/)
  })

  it('declares the three resolution layers', () => {
    expect(SolverLayer.options).toEqual(['ai', 'solver', 'offline'])
  })

  it('lists every module exactly once', () => {
    const ids = MODULES.map((m) => m.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})
