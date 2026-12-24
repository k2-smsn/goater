// THE WORN PATHS
// Feet and hooves have worn a path from the ramp of the barn into the field. The ground shows bare
// soil there, and no tall grass grows on it near the barn.

import { clamp } from '../maths.ts';
import type { Spot } from '../types.ts';
import type { Base } from './base.ts';

// Paths start at the foot of the ramp, this far from the wall of the barn.
const RAMP = 2.6;

// One path leads away from the ramp and soon splits.
export function pathsFrom({ pen }: Base): Spot[][] {
  const { x } = pen;
  const z = pen.z + pen.halfDepth + RAMP;
  const fork = { x: x + 1.2, z: z + 5 };

  return [
    [{ x, z: z - 1.5 }, { x: x + 0.2, z: z + 2 }, fork],
    [fork, { x: x + 4.5, z: z + 9 }, { x: x + 11, z: z + 12 }, { x: x + 17, z: z + 17 }],
    [fork, { x: x - 1.5, z: z + 10 }, { x: x - 6, z: z + 15 }, { x: x - 9, z: z + 22 }],
  ];
}

// How far a place is from the middle of the nearest path.
export function pathGap(paths: readonly Spot[][], x: number, z: number): number {
  let gap = Infinity;
  for (const path of paths) {
    for (let i = 0; i + 1 < path.length; i++) {
      gap = Math.min(gap, toLine(x, z, path[i]!, path[i + 1]!));
    }
  }

  return gap;
}

function toLine(x: number, z: number, a: Spot, b: Spot): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);

  return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
}
