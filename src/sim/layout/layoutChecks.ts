// LAYOUT CHECKS
// A night is only fair when every goat can be reached and brought home, cover is always near, and
// nothing starts too close. Each problem found is described in words, so a failing seed explains
// itself.

import { CONFIG } from '../../config.ts';
import { type Field, MUD, TALL } from '../field.ts';
import { distance } from '../maths.ts';
import type { Layout } from './layout.ts';

export function checkLayout(layout: Layout): string[] {
  return [
    ...checkRoutes(layout),
    ...checkCover(layout),
    ...checkGoatDistances(layout),
    ...checkMonsterDistances(layout),
  ];
}

function checkRoutes(layout: Layout): string[] {
  const { field, home, base, goats, player } = layout;
  const problems: string[] = [];
  const any = flood(field, home.walkable, base.pen.x, base.pen.z, false);
  const dry = flood(field, home.walkable, base.pen.x, base.pen.z, true);
  const at = (x: number, z: number) => Math.floor(z) * field.size + Math.floor(x);

  if (!any[at(player.x, player.z)]) problems.push('the player cannot reach the pen');
  goats.forEach((goat, i) => {
    if (!any[at(goat.x, goat.z)]) problems.push(`goat ${i} cannot reach the base`);
    else if (!dry[at(goat.x, goat.z)]) problems.push(`mud blocks every route of goat ${i}`);
  });

  return problems;
}

function checkCover(layout: Layout): string[] {
  const { field, base, home } = layout;
  const gaps = grassGaps(field);

  for (let z = 0; z < field.size; z++) {
    for (let x = 0; x < field.size; x++) {
      const cell = z * field.size + x;
      const most = mostGap(distance(x + 0.5, z + 0.5, base.x, base.z));
      if (gaps[cell]! > most && home.walkable[cell] === 1) {
        return [`no cover within ${most} m of ${x}, ${z}`];
      }
    }
  }

  return [];
}

// How far the nearest tall grass may be from a place, which depends on how far that place is from
// the base.
export function mostGap(fromBase: number): number {
  if (fromBase < CONFIG.monster.baseRadius) return Infinity;
  return fromBase < CONFIG.layout.nearBase
    ? CONFIG.layout.maxGapNearBase
    : CONFIG.layout.maxGrassGap;
}

function checkGoatDistances(layout: Layout): string[] {
  const { goats, base, rules } = layout;
  const problems: string[] = [];

  goats.forEach((goat, i) => {
    const away = distance(goat.x, goat.z, base.x, base.z);
    if (away < rules.goatNear) problems.push(`goat ${i} starts too close to the base`);
    if (away > rules.goatFar) problems.push(`goat ${i} starts too far from the base`);

    for (const other of goats.slice(i + 1)) {
      if (distance(goat.x, goat.z, other.x, other.z) < CONFIG.layout.goatMinApart) {
        problems.push(`goat ${i} starts too close to another goat`);
      }
    }
  });

  return problems;
}

function checkMonsterDistances(layout: Layout): string[] {
  const { monster, player, field } = layout;
  const away = distance(monster.x, monster.z, player.x, player.z);
  return away < field.size * CONFIG.layout.monsterMinPlayer
    ? ['the monster starts too close to the player']
    : [];
}

// Marks every cell that can be walked to from a point, optionally without stepping in mud.
function flood(
  field: Field,
  walkable: Uint8Array,
  x: number,
  z: number,
  avoidMud: boolean,
): Uint8Array {
  const size = field.size;
  const reached = new Uint8Array(size * size);
  const start = Math.floor(z) * size + Math.floor(x);
  const queue = [start];

  reached[start] = 1;
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head]!;
    const cx = cell % size;
    for (const next of [
      cell - size,
      cell + size,
      cx > 0 ? cell - 1 : -1,
      cx < size - 1 ? cell + 1 : -1,
    ]) {
      if (next < 0 || next >= reached.length || reached[next] || !walkable[next]) continue;
      if (avoidMud && field.terrain[next] === MUD) continue;

      reached[next] = 1;
      queue.push(next);
    }
  }

  return reached;
}

// The distance from every cell to the nearest tall grass. Two sweeps give a value that is never too
// small.
export function grassGaps(field: Field): Float32Array {
  const size = field.size;
  const gaps = new Float32Array(size * size);

  for (let i = 0; i < gaps.length; i++) gaps[i] = field.terrain[i] === TALL ? 0 : 1e6;
  const relax = (cell: number, x: number, z: number, step: number) => {
    if (x < 0 || z < 0 || x >= size || z >= size) return;
    const through = gaps[z * size + x]! + step;
    if (through < gaps[cell]!) gaps[cell] = through;
  };

  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) sweep(relax, z * size + x, x, z, -1);
  }

  for (let z = size - 1; z >= 0; z--) {
    for (let x = size - 1; x >= 0; x--) sweep(relax, z * size + x, x, z, 1);
  }

  return gaps;
}

type Relax = (cell: number, x: number, z: number, step: number) => void;

function sweep(relax: Relax, cell: number, x: number, z: number, way: 1 | -1): void {
  relax(cell, x + way, z, 1);
  relax(cell, x, z + way, 1);
  relax(cell, x + way, z + way, Math.SQRT2);
  relax(cell, x - way, z + way, Math.SQRT2);
}
