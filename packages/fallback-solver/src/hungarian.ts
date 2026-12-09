/**
 * Asignación de costo mínimo (algoritmo Húngaro / Kuhn-Munkres con potenciales, O(n³)).
 *
 * Filas = demandantes (p. ej. entregas o camiones), columnas = ofertas (p. ej. turnos de recepción).
 * - La matriz puede ser rectangular.
 * - `Infinity` marca una asignación prohibida (restricción dura). Nunca se elige.
 * - Cada fila puede quedar sin asignar pagando `unassignedCost`. Por defecto esa penalidad es
 *   mayor que cualquier diferencia de costo factible, así que el algoritmo primero maximiza la
 *   cantidad de filas asignadas y después minimiza el costo.
 * - Determinista: mismo input, mismo output (no usa aleatoriedad ni depende del orden de iteración de objetos).
 */

export const FORBIDDEN = Number.POSITIVE_INFINITY;

export interface HungarianOptions {
  /** Costo de dejar una fila sin asignar. Debe ser finito. */
  unassignedCost?: number;
}

export interface AssignmentResult {
  /** `assignment[fila]` = índice de columna asignada, o `null` si la fila quedó sin asignar. */
  assignment: (number | null)[];
  /** Suma de los costos de las asignaciones realizadas (sin incluir penalidades por no asignar). */
  totalCost: number;
  /** Filas que quedaron sin asignar, en orden ascendente. */
  unassigned: number[];
}

export class InvalidCostMatrixError extends Error {
  override name = 'InvalidCostMatrixError';
}

function validate(cost: readonly (readonly number[])[]): number {
  const cols = cost[0]?.length ?? 0;
  cost.forEach((row, i) => {
    if (row.length !== cols) {
      throw new InvalidCostMatrixError(
        `La fila ${i} tiene ${row.length} columnas; se esperaban ${cols}.`,
      );
    }
    row.forEach((value, j) => {
      if (typeof value !== 'number' || Number.isNaN(value) || value === Number.NEGATIVE_INFINITY) {
        throw new InvalidCostMatrixError(`Costo inválido en [${i}][${j}]: ${String(value)}.`);
      }
    });
  });
  return cols;
}

export function hungarian(
  cost: readonly (readonly number[])[],
  options: HungarianOptions = {},
): AssignmentResult {
  const rows = cost.length;
  const cols = validate(cost);

  if (rows === 0) return { assignment: [], totalCost: 0, unassigned: [] };

  let maxAbs = 0;
  for (const row of cost) {
    for (const value of row) {
      if (Number.isFinite(value)) maxAbs = Math.max(maxAbs, Math.abs(value));
    }
  }

  if (options.unassignedCost !== undefined && !Number.isFinite(options.unassignedCost)) {
    throw new InvalidCostMatrixError('unassignedCost debe ser un número finito.');
  }
  const unassignedCost = options.unassignedCost ?? 2 * rows * maxAbs + 1;
  // Mayor que dejar todas las filas sin asignar: una celda prohibida nunca conviene.
  const forbiddenCost = (2 * rows * maxAbs + Math.abs(unassignedCost) + 1) * (rows + 1);

  // Matriz cuadrada de tamaño rows + cols:
  //   [ costo real       | unassignedCost ]   filas reales
  //   [ 0                | 0              ]   filas ficticias
  // Hay una columna ficticia por fila real, así que toda fila siempre puede quedar sin asignar.
  const n = rows + cols;
  const at = (i: number, j: number): number => {
    if (i >= rows) return 0;
    if (j >= cols) return unassignedCost;
    const value = cost[i]![j]!;
    return Number.isFinite(value) ? value : forbiddenCost;
  };

  // Implementación 1-indexada clásica con potenciales u (filas) y v (columnas).
  const u = new Float64Array(n + 1);
  const v = new Float64Array(n + 1);
  const p = new Int32Array(n + 1); // p[columna] = fila asignada
  const way = new Int32Array(n + 1);

  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Float64Array(n + 1).fill(Number.POSITIVE_INFINITY);
    const used = new Uint8Array(n + 1);
    do {
      used[j0] = 1;
      const i0 = p[j0]!;
      let delta = Number.POSITIVE_INFINITY;
      let j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue;
        const cur = at(i0 - 1, j - 1) - u[i0]! - v[j]!;
        if (cur < minv[j]!) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j]! < delta) {
          delta = minv[j]!;
          j1 = j;
        }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) {
          const row = p[j]!;
          u[row] = u[row]! + delta;
          v[j] = v[j]! - delta;
        } else {
          minv[j] = minv[j]! - delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0]!;
      p[j0] = p[j1]!;
      j0 = j1;
    } while (j0 !== 0);
  }

  const assignment: (number | null)[] = new Array<number | null>(rows).fill(null);
  for (let j = 1; j <= cols; j++) {
    const i = p[j]! - 1;
    if (i < rows && Number.isFinite(cost[i]![j - 1]!)) assignment[i] = j - 1;
  }

  let totalCost = 0;
  const unassigned: number[] = [];
  assignment.forEach((col, i) => {
    if (col === null) unassigned.push(i);
    else totalCost += cost[i]![col]!;
  });

  return { assignment, totalCost, unassigned };
}
