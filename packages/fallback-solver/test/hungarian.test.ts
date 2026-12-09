import { describe, expect, it } from 'vitest';
import { FORBIDDEN, hungarian, InvalidCostMatrixError } from '../src';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fuerza bruta: maximiza filas asignadas y, a igualdad, minimiza costo. */
function bruteForce(cost: number[][]): { assigned: number; totalCost: number } {
  const rows = cost.length;
  const cols = cost[0]?.length ?? 0;
  let best = { assigned: -1, totalCost: Number.POSITIVE_INFINITY };
  const usedCols = new Array<boolean>(cols).fill(false);
  const walk = (i: number, assigned: number, total: number): void => {
    if (i === rows) {
      if (assigned > best.assigned || (assigned === best.assigned && total < best.totalCost)) {
        best = { assigned, totalCost: total };
      }
      return;
    }
    walk(i + 1, assigned, total);
    for (let j = 0; j < cols; j++) {
      const value = cost[i]![j]!;
      if (usedCols[j] || !Number.isFinite(value)) continue;
      usedCols[j] = true;
      walk(i + 1, assigned + 1, total + value);
      usedCols[j] = false;
    }
  };
  walk(0, 0, 0);
  return best;
}

function expectValid(cost: number[][], assignment: (number | null)[]): void {
  const seen = new Set<number>();
  assignment.forEach((col, i) => {
    if (col === null) return;
    expect(seen.has(col)).toBe(false);
    seen.add(col);
    expect(Number.isFinite(cost[i]![col]!)).toBe(true);
  });
}

describe('hungarian', () => {
  it('resuelve una matriz cuadrada conocida', () => {
    const cost = [
      [4, 1, 3],
      [2, 0, 5],
      [3, 2, 2],
    ];
    const result = hungarian(cost);
    expect(result.assignment).toEqual([1, 0, 2]);
    expect(result.totalCost).toBe(5);
    expect(result.unassigned).toEqual([]);
  });

  it('matriz vacía devuelve asignación vacía', () => {
    expect(hungarian([])).toEqual({ assignment: [], totalCost: 0, unassigned: [] });
  });

  it('más turnos que camiones: asigna todos los camiones al menor costo', () => {
    const cost = [
      [10, 3, 8, 7],
      [9, 6, 1, 4],
    ];
    const result = hungarian(cost);
    expect(result.assignment).toEqual([1, 2]);
    expect(result.totalCost).toBe(4);
  });

  it('más camiones que turnos: deja sin asignar a los que más cuesta ubicar', () => {
    const cost = [[5], [1], [3]];
    const result = hungarian(cost);
    expect(result.assignment).toEqual([null, 0, null]);
    expect(result.unassigned).toEqual([0, 2]);
    expect(result.totalCost).toBe(1);
  });

  it('nunca elige una celda prohibida aunque sea la única opción de la fila', () => {
    const cost = [
      [FORBIDDEN, FORBIDDEN],
      [2, 1],
    ];
    const result = hungarian(cost);
    expect(result.assignment).toEqual([null, 1]);
    expect(result.unassigned).toEqual([0]);
  });

  it('prefiere asignar más filas aunque suba el costo (restricción de turno incompatible)', () => {
    // Fila 0 solo puede ir al turno 0; la fila 1 tiene que ceder ese turno aunque le resulte más barato.
    const cost = [
      [100, FORBIDDEN],
      [1, 50],
    ];
    const result = hungarian(cost);
    expect(result.assignment).toEqual([0, 1]);
    expect(result.totalCost).toBe(150);
  });

  it('respeta un unassignedCost explícito bajo (conviene no asignar)', () => {
    const cost = [
      [100, 200],
      [1, 300],
    ];
    const result = hungarian(cost, { unassignedCost: 10 });
    expect(result.assignment).toEqual([null, 0]);
    expect(result.totalCost).toBe(1);
  });

  it('acepta costos negativos (bonificaciones)', () => {
    const cost = [
      [-5, 0],
      [0, -3],
    ];
    expect(hungarian(cost).totalCost).toBe(-8);
  });

  it('coincide con fuerza bruta en matrices aleatorias con celdas prohibidas (semilla fija)', () => {
    const rand = mulberry32(42);
    for (let iter = 0; iter < 300; iter++) {
      const rows = 1 + Math.floor(rand() * 5);
      const cols = 1 + Math.floor(rand() * 5);
      const cost = Array.from({ length: rows }, () =>
        Array.from({ length: cols }, () =>
          rand() < 0.2 ? FORBIDDEN : Math.floor(rand() * 100) - 20,
        ),
      );
      const result = hungarian(cost);
      const expected = bruteForce(cost);
      expectValid(cost, result.assignment);
      expect(rows - result.unassigned.length).toBe(expected.assigned);
      expect(result.totalCost).toBe(expected.totalCost);
    }
  });

  it('es determinista: mismo input, mismo output', () => {
    const cost = [
      [1, 1, 1],
      [1, 1, 1],
      [1, 1, 1],
    ];
    const first = hungarian(cost);
    for (let k = 0; k < 5; k++) expect(hungarian(cost)).toEqual(first);
  });

  it('no muta la matriz de entrada', () => {
    const cost = [
      [3, FORBIDDEN],
      [1, 2],
    ];
    const copy = cost.map((row) => [...row]);
    hungarian(cost);
    expect(cost).toEqual(copy);
  });

  it('rechaza matrices irregulares', () => {
    expect(() => hungarian([[1, 2], [3]])).toThrow(InvalidCostMatrixError);
  });

  it('rechaza NaN y -Infinity', () => {
    expect(() => hungarian([[Number.NaN]])).toThrow(InvalidCostMatrixError);
    expect(() => hungarian([[Number.NEGATIVE_INFINITY]])).toThrow(InvalidCostMatrixError);
  });

  it('rechaza unassignedCost no finito', () => {
    expect(() => hungarian([[1]], { unassignedCost: Number.POSITIVE_INFINITY })).toThrow(
      InvalidCostMatrixError,
    );
  });
});
