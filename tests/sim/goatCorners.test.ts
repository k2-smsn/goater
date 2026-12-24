import { expect, it } from 'vitest';
import { CONFIG } from '../../src/config.ts';
import { createLayout, type Layout } from '../../src/sim/layout/layout.ts';
import { Simulation } from '../../src/sim/simulation.ts';
import { idleInput, type Spot } from '../../src/sim/types.ts';
import { parkMonster } from '../scene.ts';

// Follows the way home from one point like a goat would, pushed aside by everything solid.
function getsHome(layout: Layout, from: Spot): boolean {
  const { field, home, base } = layout;
  const body = { x: from.x, z: from.z };
  const way = { x: 0, z: 0 };

  for (let i = 0; i < 3000; i++) {
    field.resolve(body, CONFIG.goat.radius);
    if (
      Math.abs(body.x - base.pen.x) < base.pen.halfWidth - 0.3 &&
      Math.abs(body.z - base.pen.z) < base.pen.halfDepth - 0.3
    ) {
      return true;
    }

    if (!home.direction(body.x, body.z, way)) return false;

    body.x += way.x * 0.16;
    body.z += way.z * 0.16;
  }

  return false;
}

// Places touching each obstacle on eight sides, wherever a goat can be pushed or can run to.
function placesBesideObstacles(layout: Layout): Spot[] {
  const places: Spot[] = [];
  for (const obstacle of layout.field.obstacles) {
    for (let i = 0; i < 8; i++) {
      const gap = obstacle.r + CONFIG.goat.radius + 0.02;
      const x = obstacle.x + Math.sin((i / 8) * Math.PI * 2) * gap;
      const z = obstacle.z + Math.cos((i / 8) * Math.PI * 2) * gap;
      if (x < 2 || z < 2 || x > layout.field.size - 2 || z > layout.field.size - 2) continue;

      if (!layout.field.isBlocked(x, z, CONFIG.goat.radius)) places.push({ x, z });
    }
  }

  return places;
}

it.each([1, 2, 3, 4, 5, 6, 7, 8])(
  'finds the way home from beside every rock, tree and fence of seed %i',
  (seed) => {
    const layout = createLayout(seed, seed);
    const stuck = placesBesideObstacles(layout).filter((place) => !getsHome(layout, place));
    expect(stuck).toEqual([]);
  },
);

it('walks round the pen from behind it', () => {
  const sim = new Simulation(2, 6);
  parkMonster(sim);

  const { pen } = sim.layout.base;
  const goat = sim.goats[0]!;

  goat.x = goat.prevX = pen.x + pen.halfWidth - 0.3;
  goat.z = goat.prevZ = pen.z - pen.halfDepth - 0.62;
  sim.herds[0]!.awake = true;

  while (sim.time < 60 && !goat.home) {
    sim.herds[0]!.bar = 1;
    sim.step(idleInput());
    sim.events.length = 0;
  }

  expect(goat.home).toBe(true);
});
