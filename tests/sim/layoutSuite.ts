// LAYOUT CHECKS ACROSS MANY SEEDS
// The seeds are shared out over several test files so they run side by side. Reachability is
// checked here with its own search, so a mistake in the generator's checks would still be found.

import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/config.ts';
import { MUD, TALL } from '../../src/sim/field.ts';
import { createLayout, type Layout } from '../../src/sim/layout/layout.ts';
import { checkLayout, mostGap } from '../../src/sim/layout/layoutChecks.ts';
import { pathGap, pathsFrom } from '../../src/sim/layout/paths.ts';
import { distance } from '../../src/sim/maths.ts';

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

    it('keep cover close everywhere outside the light of the lantern', () => {
      for (const layout of layouts) {
        const { field, base } = layout;
        const check = (x: number, z: number) => {
          const away = distance(x, z, base.x, base.z);
          if (away < CONFIG.monster.baseRadius + 1 || field.isBlocked(x, z, 0.4)) return;

          expect(hasCover(layout, x, z, mostGap(away) + 1), `${name(layout)} at ${x}, ${z}`).toBe(
            true,
          );
        };

        for (let z = 4; z < field.size - 4; z += 5) {
          for (let x = 4; x < field.size - 4; x += 5) check(x, z);
        }

        for (let z = 2; z < base.z + 20; z += 2) {
          for (let x = base.x - 20; x <= base.x + 20; x += 2) check(x, z);
        }
      }
    });

    it('keep the yard, the walls of the barn and the paths beside it free of tall grass', () => {
      for (const { field, base, seed } of layouts) {
        const { pen } = base;
        const paths = pathsFrom(base);
        for (let z = 0.5; z < base.z + 18; z++) {
          for (let x = base.x - 17.5; x < base.x + 18; x++) {
            const away = distance(x, z, base.x, base.z);
            const byWall =
              Math.abs(x - pen.x) < pen.halfWidth + 1 && Math.abs(z - pen.z) < pen.halfDepth + 1;
            const onPath = away < 18 && pathGap(paths, x, z) < 1;

            if (away < 8.5 || byWall || onPath) {
              expect(field.terrainAt(x, z), `seed ${seed} at ${x}, ${z}`).not.toBe(TALL);
            }
          }
        }
      }
    });

    it('leave no tuft beside the yard that is too small to hide in', () => {
      for (const { field, base, seed } of layouts) {
        const isTall = (x: number, z: number) => field.terrainAt(x, z) === TALL;
        for (let z = 1.5; z < base.z + 18; z++) {
          for (let x = base.x - 17.5; x < base.x + 18; x++) {
            if (!isTall(x, z) || distance(x, z, base.x, base.z) > 18) continue;
            const beside =
              isTall(x + 1, z) || isTall(x - 1, z) || isTall(x, z + 1) || isTall(x, z - 1);
            expect(beside, `seed ${seed} at ${x}, ${z}`).toBe(true);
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
          expect(away, name(layout)).toBeGreaterThanOrEqual(
            rules.night === 1 ? 40 : rules.size * 0.45,
          );
          if (rules.night === 1) expect(away, name(layout)).toBeLessThanOrEqual(50);

          for (const other of goats.slice(i + 1)) {
            expect(distance(goat.x, goat.z, other.x, other.z), name(layout)).toBeGreaterThanOrEqual(
              20,
            );
          }
        });

        expect(distance(monster.x, monster.z, player.x, player.z), name(layout)).toBeGreaterThan(
          rules.size * 0.49,
        );
      }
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
    for (const [nx, nz] of [
      [x + 1, z],
      [x - 1, z],
      [x, z + 1],
      [x, z - 1],
    ] as const) {
      if (field.isBlocked(nx, nz, 0.4) || field.terrainAt(nx, nz) === MUD) continue;
      reached.add(cellOf(layout, nx, nz));
    }
  }

  return reached;
}

function hasCover(layout: Layout, x: number, z: number, reach: number): boolean {
  const most = Math.ceil(reach);
  for (let dz = -most; dz <= most; dz++) {
    for (let dx = -most; dx <= most; dx++) {
      if (Math.hypot(dx, dz) <= reach && layout.field.terrainAt(x + dx, z + dz) === TALL) {
        const inside =
          x + dx >= 0 && z + dz >= 0 && x + dx < layout.field.size && z + dz < layout.field.size;
        if (inside) return true;
      }
    }
  }

  return false;
}
