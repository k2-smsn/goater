// WHAT THE MONSTER CAN SEE
// The flashlight shines through grass and over low rocks, but the eyes of the monster do not.

import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/config.ts';
import { TALL } from '../../src/sim/field.ts';
import {
  HEADING_EAST,
  HEADING_SOUTH,
  type Patch,
  run,
  type SceneOptions,
  scene,
} from '../scene.ts';

// The monster stands still 8 metres away and looks straight at the shepherd, who stands in the
// open.
function isSeen(lightOn: boolean, extra: SceneOptions): boolean {
  const sim = scene({ player: { x: 50, z: 50 }, monster: { x: 50, z: 58 }, ...extra });
  sim.player.facing = HEADING_EAST;
  sim.monster.heading = Math.PI;
  sim.monster.move = () => {};

  // The monster thinks once in this time. After that it stares, and goes by the light alone.
  run(sim, 0.1, { toggleLight: lightOn, aim: HEADING_EAST });

  return sim.monster.seesPlayer;
}

const strip = (radius: number): SceneOptions => ({
  patches: [{ x: 50, z: 54, radius, terrain: TALL }],
});

describe('the eyes of the monster', () => {
  it('see a shepherd across open ground', () => {
    expect(isSeen(false, {})).toBe(true);
    expect(isSeen(true, {})).toBe(true);
  });

  it('are blocked by a little grass, and by a little more when the flashlight is on', () => {
    expect(isSeen(false, strip(1))).toBe(true);
    expect(isSeen(false, strip(1.6))).toBe(false);
    expect(isSeen(true, strip(1))).toBe(true);
    expect(isSeen(true, strip(2))).toBe(false);
  });

  it('do not look over low rocks, although the light shines over them', () => {
    const rock: SceneOptions = {
      rocks: [{ x: 50, z: 54, r: 0.6, height: CONFIG.light.lowRock - 0.1 }],
    };

    expect(isSeen(false, rock)).toBe(false);
    expect(isSeen(true, rock)).toBe(false);

    const sim = scene({ player: { x: 50, z: 50 }, monster: { x: 50, z: 58 }, ...rock });
    sim.monster.move = () => {};
    run(sim, 0.2, { toggleLight: true, aim: HEADING_SOUTH });

    expect(sim.monster.light).toBe(1);
  });
});

describe('a mimic', () => {
  it('keeps still for longer when the light on it is weak', () => {
    const lasts = (radius: number) => {
      const patches: Patch[] = radius > 0 ? [{ x: 50, z: 46, radius, terrain: TALL }] : [];
      const sim = scene({
        night: 4,
        player: { x: 50, z: 40 },
        monster: { x: 50, z: 52 },
        goats: [{ x: 20, z: 90 }],
        patches,
      });

      Object.assign(sim.monster, { state: 'mimic', mimicLeft: 20 });
      run(sim, 0.1, { toggleLight: true, aim: HEADING_SOUTH });

      while (sim.monster.state === 'mimic' && sim.time < 15) run(sim, 0.1, { aim: HEADING_SOUTH });
      return sim.time;
    };

    expect(lasts(4)).toBeGreaterThan(lasts(0) * 1.5);
  });
});
