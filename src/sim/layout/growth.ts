// WHAT GROWS WHERE
// Tall grass to hide in, and mud that slows everybody down. No place is ever too far from cover, and
// the barn and the way into it can always be seen.

import { CONFIG } from '../../config.ts';
import { type Field, MUD, SHORT, TALL, type Terrain } from '../field.ts';
import { distance } from '../maths.ts';
import type { Rng } from '../rng.ts';
import type { Spot } from '../types.ts';
import type { Base } from './base.ts';
import type { HomeMap } from './homeMap.ts';
import { grassGaps, mostGap } from './layoutChecks.ts';
import { forEachCell, growPatches } from './patches.ts';
import { pathGap, pathsFrom } from './paths.ts';

export type Where = (x: number, z: number) => boolean;

// TALL GRASS

// Where no tall grass may grow, so that the barn and the way into it can always be seen.
export function openGround(base: Base): Where {
  const { yard, nearBase, besideBarn, besidePath } = CONFIG.layout;
  const { pen } = base;
  const paths = pathsFrom(base);

  return (x, z) => {
    const away = distance(x, z, base.x, base.z);
    if (away < yard) return true;
    if (away > nearBase) return false;

    const beside = Math.max(
      Math.abs(x - pen.x) - pen.halfWidth,
      Math.abs(z - pen.z) - pen.halfDepth,
    );

    return beside < besideBarn || pathGap(paths, x, z) < besidePath;
  };
}

export function growTallGrass(field: Field, staysOpen: Where, rng: Rng): void {
  const { grassPatchScale, tallGrassShare } = CONFIG.layout;
  growPatches(field, grassPatchScale, tallGrassShare, rng, (x, z, cell) => {
    if (!staysOpen(x, z)) field.terrain[cell] = TALL;
  });
}

// Leaves only short grass right around the place where a goat starts.
export function clearAround(field: Field, { x, z }: Spot): void {
  stamp(field, x, z, 1.6, SHORT);
}

// Plants extra grass wherever cover would be too far away. Each round fills every gap that is far
// enough from the other gaps of that round, so only a few rounds are needed.
export function fillGrassGaps(field: Field, base: Base, staysOpen: Where, rng: Rng): void {
  const canGrow: Where = (x, z) => field.terrainAt(x, z) === SHORT && !staysOpen(x, z);
  const limit = (x: number, z: number) => mostGap(distance(x, z, base.x, base.z)) * 0.9;

  for (let round = 0; round < 12; round++) {
    clearScraps(field, base);

    const gaps = grassGaps(field);
    const open: (Spot & { gap: number })[] = [];

    forEachCell(field, (x, z, cell) => {
      const gap = gaps[cell]!;
      if (gap <= limit(x, z) || !canGrow(x, z) || field.isBlocked(x, z, 0.4)) return;
      open.push({ x, z, gap });
    });

    if (open.length === 0) return;

    open.sort((a, b) => b.gap - a.gap);
    const planted: Spot[] = [];

    for (const spot of open) {
      if (
        planted.some((other) => distance(other.x, other.z, spot.x, spot.z) < limit(spot.x, spot.z))
      ) {
        continue;
      }

      planted.push(spot);
      plantPatch(field, spot, canGrow, rng);
    }
  }
}

// The yard and the paths cut some patches down to a few blades, which hide nobody and look lost.
function clearScraps(field: Field, base: Base): void {
  const { nearBase, smallestPatch } = CONFIG.layout;
  const seen = new Uint8Array(field.terrain.length);

  forEachCell(field, (x, z, first) => {
    if (seen[first] || field.terrain[first] !== TALL || distance(x, z, base.x, base.z) > nearBase) {
      return;
    }

    seen[first] = 1;
    const patch = [first];

    for (const cell of patch) {
      for (const next of [cell - 1, cell + 1, cell - field.size, cell + field.size]) {
        if (seen[next] || field.terrain[next] !== TALL) continue;

        seen[next] = 1;
        patch.push(next);
      }
    }

    if (patch.length >= smallestPatch) return;

    for (const cell of patch) field.terrain[cell] = SHORT;
  });
}

function plantPatch(field: Field, spot: Spot, canGrow: Where, rng: Rng): void {
  for (let i = 0; i < 4; i++) {
    const x = spot.x + rng.range(-1.8, 1.8);
    const z = spot.z + rng.range(-1.8, 1.8);
    stamp(field, x, z, rng.range(1.6, 2.8), TALL, canGrow);
  }
}

// MUD

export function growMud(field: Field, base: Base, rng: Rng): void {
  const { mudPatchScale, mudShare } = CONFIG.layout;
  growPatches(field, mudPatchScale, mudShare, rng, (x, z, cell) => {
    if (field.terrain[cell] === TALL) return;
    if (distance(x, z, base.x, base.z) > 15) field.terrain[cell] = MUD;
  });
}

// Follows the way home from a goat and puts two muddy places on it, so bringing it home is not all
// quiet, easy ground. The ground right around the base stays clean.
export function muddyWayHome(field: Field, home: HomeMap, base: Base, goat: Spot, rng: Rng): void {
  const path = tracePath(home, goat);
  for (const share of [rng.range(0.18, 0.32), rng.range(0.5, 0.68)]) {
    const spot = path[Math.floor(path.length * share)];
    if (spot === undefined || distance(spot.x, spot.z, base.x, base.z) < 16) continue;

    stamp(field, spot.x, spot.z, rng.range(1.7, 2.7), MUD);
    stamp(
      field,
      spot.x + rng.range(-1.5, 1.5),
      spot.z + rng.range(-1.5, 1.5),
      rng.range(1.2, 2),
      MUD,
    );
  }
}

function tracePath(home: HomeMap, from: Spot): Spot[] {
  const path: Spot[] = [];
  const at = { x: from.x, z: from.z };
  const way = { x: 0, z: 0 };

  for (let i = 0; i < 1200; i++) {
    path.push({ x: at.x, z: at.z });
    if (home.costAt(at.x, at.z) < 2 || !home.direction(at.x, at.z, way)) break;

    at.x += way.x * 0.38;
    at.z += way.z * 0.38;
  }

  return path;
}

// Changes the ground in a circle, but only where that is allowed.
function stamp(
  field: Field,
  x: number,
  z: number,
  radius: number,
  terrain: Terrain,
  where: Where = () => true,
): void {
  const x0 = Math.max(0, Math.floor(x - radius));
  const x1 = Math.min(field.size - 1, Math.ceil(x + radius));
  const z0 = Math.max(0, Math.floor(z - radius));
  const z1 = Math.min(field.size - 1, Math.ceil(z + radius));

  for (let cz = z0; cz <= z1; cz++) {
    for (let cx = x0; cx <= x1; cx++) {
      if (distance(cx + 0.5, cz + 0.5, x, z) > radius || !where(cx + 0.5, cz + 0.5)) continue;
      field.terrain[cz * field.size + cx] = terrain;
    }
  }
}
