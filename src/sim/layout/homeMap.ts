// THE WAY HOME
// Distances from every cell to the pen, so goats in the light of the lantern can walk into the barn
// around everything solid without searching for a path themselves. The layout uses it as well, to
// check that every goat can be brought home. Tall grass and mud count as longer than they are, so
// the route prefers open ground.

import { type Field, MUD, TALL } from '../field.ts';

const TALL_COST = 2.1;
const MUD_COST = 2.6;
const BODY = 0.4;
const DIAGONAL = Math.SQRT2;
const LOOK_AHEAD = 3;

// The eight neighbours as separate lists. The search visits them millions of times, and plain
// numbers are fastest.
const STEP_X = [1, -1, 0, 0, 1, 1, -1, -1];
const STEP_Z = [0, 0, 1, -1, 1, -1, 1, -1];
const STEP_LENGTH = [1, 1, 1, 1, DIAGONAL, DIAGONAL, DIAGONAL, DIAGONAL];

export class HomeMap {
  readonly size: number;

  // Full precision matters. A rounded cost can look improvable forever and the search would never
  // end.
  readonly cost: Float64Array;
  readonly walkable: Uint8Array;

  constructor(field: Field, homeX: number, homeZ: number) {
    this.size = field.size;
    this.cost = new Float64Array(field.size * field.size).fill(Infinity);
    this.walkable = walkableCells(field);
    this.spread(field, homeX, homeZ);
  }

  costAt(x: number, z: number): number {
    const cx = Math.floor(x);
    const cz = Math.floor(z);
    if (cx < 0 || cz < 0 || cx >= this.size || cz >= this.size) return Infinity;

    return this.cost[cz * this.size + cx]!;
  }

  // Writes the direction that leads home from a point. Returns false when there is no way home from
  // there. It aims a few cells ahead on the cheapest route, as far as the straight way there is
  // open.
  direction(x: number, z: number, out: { x: number; z: number }): boolean {
    out.x = 0;
    out.z = 0;
    if (!Number.isFinite(this.costAt(x, z))) return this.escape(x, z, out);

    let cell = this.nextCell(Math.floor(z) * this.size + Math.floor(x));
    for (let i = 1; i < LOOK_AHEAD; i++) {
      const further = this.nextCell(cell);
      if (!this.isOpenWay(x, z, further)) break;
      cell = further;
    }

    const dx = (cell % this.size) + 0.5 - x;
    const dz = Math.floor(cell / this.size) + 0.5 - z;
    const length = Math.hypot(dx, dz);
    if (length < 0.05) return false;

    out.x = dx / length;
    out.z = dz / length;

    return true;
  }

  private isOpenWay(x: number, z: number, cell: number): boolean {
    const dx = (cell % this.size) + 0.5 - x;
    const dz = Math.floor(cell / this.size) + 0.5 - z;
    const steps = Math.ceil(Math.hypot(dx, dz) * 4);

    for (let i = 1; i <= steps; i++) {
      if (!this.isWalkable(Math.floor(x + (dx * i) / steps), Math.floor(z + (dz * i) / steps))) {
        return false;
      }
    }

    return true;
  }

  // The neighbour that the cheapest route home goes through, or the same cell at the end of the
  // route.
  private nextCell(cell: number): number {
    const cx = cell % this.size;
    const cz = Math.floor(cell / this.size);
    const here = this.cost[cell]!;
    let best = cell;
    let bestGain = 0;

    for (let i = 0; i < 8; i++) {
      if (!this.canStep(cx, cz, i)) continue;

      const next = (cz + STEP_Z[i]!) * this.size + cx + STEP_X[i]!;
      const gain = (here - this.cost[next]!) / STEP_LENGTH[i]!;
      if (gain <= bestGain) continue;

      bestGain = gain;
      best = next;
    }

    return best;
  }

  // A body pushed against an obstacle can stand on a blocked cell. The nearest open cell leads it
  // out. A cheaper cell further away is no use, because it can lie on the other side of a fence.
  private escape(x: number, z: number, out: { x: number; z: number }): boolean {
    const cx = Math.floor(x);
    const cz = Math.floor(z);
    let best = Infinity;

    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        const px = cx + dx + 0.5;
        const pz = cz + dz + 0.5;
        const away = Math.hypot(px - x, pz - z);
        const cost = this.costAt(px, pz);
        const score = away + Math.min(cost, 500) * 0.0005;
        if (!Number.isFinite(cost) || score >= best || away < 0.01) continue;

        best = score;
        out.x = (px - x) / away;
        out.z = (pz - z) / away;
      }
    }

    return Number.isFinite(best);
  }

  // A diagonal step also needs both cells beside it to be open, so nothing squeezes past a corner.
  private canStep(cx: number, cz: number, i: number): boolean {
    const dx = STEP_X[i]!;
    const dz = STEP_Z[i]!;
    if (!this.isWalkable(cx + dx, cz + dz)) return false;

    return i < 4 || (this.isWalkable(cx + dx, cz) && this.isWalkable(cx, cz + dz));
  }

  isWalkable(cx: number, cz: number): boolean {
    if (cx < 0 || cz < 0 || cx >= this.size || cz >= this.size) return false;
    return this.walkable[cz * this.size + cx] === 1;
  }

  private spread(field: Field, homeX: number, homeZ: number): void {
    const heap = new CellHeap();
    const start = Math.floor(homeZ) * this.size + Math.floor(homeX);

    this.cost[start] = 0;
    heap.push(start, 0);

    while (heap.length > 0) {
      const reached = heap.topCost();
      const cell = heap.pop();
      if (reached > this.cost[cell]!) continue;

      const cx = cell % this.size;
      const cz = Math.floor(cell / this.size);

      for (let i = 0; i < 8; i++) {
        const next = (cz + STEP_Z[i]!) * this.size + cx + STEP_X[i]!;
        const total = reached + STEP_LENGTH[i]! * cellCost(field.terrain[next]!);
        if (total >= this.cost[next]! || !this.canStep(cx, cz, i)) continue;

        this.cost[next] = total;
        heap.push(next, total);
      }
    }
  }
}

function cellCost(terrain: number): number {
  if (terrain === TALL) return TALL_COST;
  if (terrain === MUD) return MUD_COST;
  return 1;
}

function walkableCells(field: Field): Uint8Array {
  const cells = new Uint8Array(field.size * field.size);
  for (let z = 0; z < field.size; z++) {
    for (let x = 0; x < field.size; x++) {
      cells[z * field.size + x] = field.isBlocked(x + 0.5, z + 0.5, BODY) ? 0 : 1;
    }
  }

  return cells;
}

// A small binary heap that always gives the cheapest cell first.
class CellHeap {
  private readonly cells: number[] = [];
  private readonly costs: number[] = [];

  get length(): number {
    return this.cells.length;
  }

  topCost(): number {
    return this.costs[0]!;
  }

  push(cell: number, cost: number): void {
    let i = this.cells.length;
    this.cells.push(cell);
    this.costs.push(cost);

    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.costs[parent]! <= cost) break;

      this.cells[i] = this.cells[parent]!;
      this.costs[i] = this.costs[parent]!;
      i = parent;
    }

    this.cells[i] = cell;
    this.costs[i] = cost;
  }

  pop(): number {
    const top = this.cells[0]!;
    const cell = this.cells.pop()!;
    const cost = this.costs.pop()!;
    const length = this.cells.length;
    if (length === 0) return top;

    let i = 0;
    for (;;) {
      let child = i * 2 + 1;
      if (child >= length) break;

      if (child + 1 < length && this.costs[child + 1]! < this.costs[child]!) child++;
      if (this.costs[child]! >= cost) break;

      this.cells[i] = this.cells[child]!;
      this.costs[i] = this.costs[child]!;
      i = child;
    }

    this.cells[i] = cell;
    this.costs[i] = cost;

    return top;
  }
}
