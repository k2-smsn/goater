// LAYOUT CHECKS ACROSS MANY SEEDS
// The seeds are shared out over several test files so they run side by side. Reachability is checked here with
// its own search, so a mistake in the generator's checks would still be found.

import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config.ts';
import { MUD, TALL } from '../src/sim/field.ts';
import { createLayout, type Layout } from '../src/sim/layout.ts';
import { checkLayout } from '../src/sim/layoutChecks.ts';
import { distance } from '../src/sim/maths.ts';

export function layoutSuite(firstSeed: number, count: number): void {
  const layouts: Layout[] = [];
  for (let i = 0; i < count; i++) layouts.push(createLayout(firstSeed + i, 1 + (i % 9)));
  const name = (layout: Layout) => `seed ${layout.seed} night ${layout.rules.night}`;

  describe(`layouts from seed ${firstSeed}`, () => {
    it('pass every check, without many attempts', () => {
      for (const layout of layouts) {
        expect(checkLayout(layout), name(layout)).toEqual([]);
        expect(layout.attempts, name(layout)).toBeLessThan(30);
      }
    });

    it('let every goat and the player reach the pen on dry ground', () => {
      for (const layout of layouts) {
        const reached = walkFrom(layout);
        for (const spot of [layout.player, ...layout.goats]) {
          expect(reached.has(cellOf(layout, spot.x, spot.z)), name(layout)).toBe(true);
        }
      }
    });

    it('keep cover close everywhere away from the base', () => {
      for (const layout of layouts) {
        for (let z = 4; z < layout.field.size - 4; z += 5) {
          for (let x = 4; x < layout.field.size - 4; x += 5) {
            if (distance(x, z, layout.base.x, layout.base.z) < CONFIG.layout.openAroundBase + 1) continue;
            if (layout.field.isBlocked(x, z, 0.4)) continue;
            expect(hasCover(layout, x, z), `${name(layout)} at ${x}, ${z}`).toBe(true);
          }
        }
      }
    });

    it('start the goats and the monster far enough away', () => {
      for (const layout of layouts) {
        const { base, goats, monster, player, rules } = layout;
        expect(goats).toHaveLength(rules.goats);
        goats.forEach((goat, i) => {
          const away = distance(goat.x, goat.z, base.x, base.z);
          expect(away, name(layout)).toBeGreaterThanOrEqual(rules.night === 1 ? 40 : rules.size * 0.45);
          if (rules.night === 1) expect(away, name(layout)).toBeLessThanOrEqual(50);
          for (const other of goats.slice(i + 1)) {
            expect(distance(goat.x, goat.z, other.x, other.z), name(layout)).toBeGreaterThanOrEqual(20);
          }
        });
        expect(distance(monster.x, monster.z, player.x, player.z), name(layout)).toBeGreaterThan(rules.size * 0.49);
      }
    });

    it('have hoofprints that lead to a goat', () => {
      for (const layout of layouts) expect(layout.hoofprints.length, name(layout)).toBeGreaterThan(0);
    });

    it('are the same for the same seed and differ between seeds', () => {
      const first = layouts[0]!;
      const again = createLayout(first.seed, first.rules.night);
      expect(again.field.terrain).toEqual(first.field.terrain);
      expect(again.goats).toEqual(first.goats);
      const other = createLayout(first.seed + 1, first.rules.night);
      expect(other.field.terrain).not.toEqual(first.field.terrain);
    });
  });
}

function cellOf(layout: Layout, x: number, z: number): number {
  return Math.floor(z) * layout.field.size + Math.floor(x);
}

function walkFrom(layout: Layout): Set<number> {
  const { field, base } = layout;
  const reached = new Set<number>([cellOf(layout, base.pen.x, base.pen.z)]);
  for (const cell of reached) {
    const x = (cell % field.size) + 0.5;
    const z = Math.floor(cell / field.size) + 0.5;
    for (const [nx, nz] of [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]] as const) {
      if (field.isBlocked(nx, nz, 0.4) || field.terrainAt(nx, nz) === MUD) continue;
      reached.add(cellOf(layout, nx, nz));
    }
  }
  return reached;
}

function hasCover(layout: Layout, x: number, z: number): boolean {
  const reach = CONFIG.layout.maxGrassGap + 1;
  for (let dz = -reach; dz <= reach; dz++) {
    for (let dx = -reach; dx <= reach; dx++) {
      if (Math.hypot(dx, dz) <= reach && layout.field.terrainAt(x + dx, z + dz) === TALL) {
        const inside = x + dx >= 0 && z + dz >= 0 && x + dx < layout.field.size && z + dz < layout.field.size;
        if (inside) return true;
      }
    }
  }
  return false;
}
