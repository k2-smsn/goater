// THE STARE, THE CHASE AND THE CATCH
// A monster that has been lit or has seen the shepherd stands up and stares, growls, and then runs
// after their light.

import { describe, expect, it } from 'vitest';
import { callLevel, insectLevel, windLevel } from '../../src/audio/loudness.ts';
import { CONFIG } from '../../src/config.ts';
import { TALL } from '../../src/sim/field.ts';
import { angleDelta, distance, headingOf } from '../../src/sim/maths.ts';
import type { Simulation } from '../../src/sim/simulation.ts';
import type { GameEvent, Input } from '../../src/sim/types.ts';
import { nextHint } from '../../src/ui/hints.ts';
import { HEADING_EAST, HEADING_SOUTH, run, type SceneOptions, scene } from '../scene.ts';

const { monster } = CONFIG;

// Close enough to be seen without the flashlight, and too far for the monster to notice somebody
// behind it.
const BEHIND = CONFIG.vision.darkRange - 1;
const LIGHT = { toggleLight: true, aim: HEADING_SOUTH };
const growls = (events: GameEvent[]) => events.filter((event) => event.kind === 'growl').length;
const gapOf = (sim: Simulation) =>
  distance(sim.monster.x, sim.monster.z, sim.player.x, sim.player.z);

// The shepherd stands in the dark and looks at the back of the monster, which has not noticed them.
function behindIt(options: SceneOptions = {}, gap = BEHIND): Simulation {
  const sim = scene({
    player: { x: 50, z: 50 },
    monster: { x: 50, z: 50 + gap },
    goats: [{ x: 10, z: 20 }],
    ...options,
  });

  Object.assign(sim.monster, { targetX: 50, targetZ: 50 + gap + 20, heading: HEADING_SOUTH });
  return sim;
}

function until(
  sim: Simulation,
  done: () => boolean,
  seconds: number,
  input: Partial<Input> = {},
): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < seconds * 10 && !done() && sim.status === 'playing'; i++) {
    events.push(...run(sim, 0.1, input));
  }

  return events;
}

// The shepherd has just lit the monster, and it has begun to run.
function hunted(gap = 9, options: SceneOptions = {}): Simulation {
  const sim = behindIt(options, gap);
  run(sim, 0.1, LIGHT);
  until(sim, () => sim.monster.state === 'chase' && sim.monster.growl <= 0, 4);

  expect(sim.monster.state).toBe('chase');
  return sim;
}

describe('a monster that is seen first', () => {
  it('goes on as if nothing had happened', () => {
    const sim = behindIt();
    const events = run(sim, 2);

    expect(growls(events)).toBe(0);
    expect(sim.monster.state).toBe('wander');
    expect(sim.monster.hunts).toBe(false);
    expect(gapOf(sim)).toBeGreaterThan(BEHIND + 5);
  });

  it('is explained by a hint', () => {
    const sim = behindIt();
    run(sim, 0.2);
    expect(nextHint(sim, [])?.id).toBe('unnoticed');
  });
});

describe('the stare', () => {
  it('begins as soon as the flashlight is aimed at the monster, with red eyes', () => {
    const sim = behindIt();
    run(sim, 0.2, LIGHT);

    expect(sim.monster.state).toBe('stare');
    expect(sim.monster.hunts).toBe(true);
  });

  it('needs a light that points at it', () => {
    const sim = behindIt({}, 10);
    sim.player.facing = HEADING_EAST;
    run(sim, 0.3, { toggleLight: true, aim: HEADING_EAST });

    expect(sim.monster.state).toBe('wander');
  });

  it('also begins where the beam has ended, for as far as its white eyes can be seen', () => {
    const at = (gap: number) => {
      const sim = behindIt({}, gap);
      sim.monster.move = () => {};
      run(sim, 0.3, LIGHT);

      return sim.monster.state;
    };

    expect(at(monster.aimedAtWhite - 0.5)).toBe('stare');
    expect(at(monster.aimedAtWhite + 0.5)).toBe('wander');
  });

  it('does not begin behind a rock', () => {
    const sim = behindIt({ rocks: [{ x: 50, z: 55, r: 1.2 }] }, 9);
    sim.monster.move = () => {};
    run(sim, 0.3, LIGHT);

    expect(sim.monster.state).toBe('wander');
  });

  it('is silent, and the monster stands still and turns to the shepherd', () => {
    const sim = behindIt();
    run(sim, 0.1, LIGHT);
    run(sim, 0.5);

    const { x, z } = sim.monster;
    const events = run(sim, monster.stareSeconds - 0.8);

    expect(sim.monster.state).toBe('stare');
    expect(
      events.filter((event) => event.kind === 'growl' || event.kind === 'notice'),
    ).toHaveLength(0);
    expect(distance(sim.monster.x, sim.monster.z, x, z)).toBeLessThan(0.05);
    expect(Math.abs(angleDelta(sim.monster.heading, headingOf(50 - x, 50 - z)))).toBeLessThan(0.05);
  });

  it('is followed by one growl and a chase', () => {
    const sim = behindIt();
    const events = run(sim, monster.stareSeconds + 0.4, LIGHT);

    expect(growls(events)).toBe(1);
    expect(sim.monster.state).toBe('chase');

    const gap = gapOf(sim);
    run(sim, monster.growlSeconds + 0.3);

    expect(gapOf(sim)).toBeLessThan(gap - 1);
  });

  it('also begins when the monster sees somebody without a light', () => {
    const sim = behindIt({}, 7);
    sim.monster.heading = Math.PI;
    run(sim, 0.2);

    expect(sim.monster.state).toBe('stare');
  });

  it('is shorter soon after a chase', () => {
    const lasts = (sim: Simulation) => {
      const from = sim.time;
      until(sim, () => sim.monster.state === 'chase', 4);
      return sim.time - from;
    };

    const sim = behindIt();
    run(sim, 0.1, LIGHT);

    const first = lasts(sim);
    run(sim, 0.2);
    Object.assign(sim.monster, { state: 'wander', x: 50, z: 58 });
    run(sim, 0.1);

    expect(sim.monster.state).toBe('stare');
    expect(lasts(sim)).toBeLessThan(first * 0.75);
  });

  it('gives a running shepherd a head start', () => {
    const sim = behindIt();
    run(sim, 0.1, LIGHT);

    const before = gapOf(sim);
    run(sim, monster.stareSeconds + monster.growlSeconds, { moveZ: -1, run: true });

    expect(gapOf(sim) - before).toBeGreaterThan(6);
  });

  it('lasts as long as somebody at the base lights the monster up, and then it leaves them alone', () => {
    const sim = scene({ player: { x: 50, z: 19 }, monster: { x: 50, z: 26 } });
    sim.monster.move = () => {};

    const events = run(sim, 5, LIGHT);
    expect(sim.isPlayerSafe()).toBe(true);
    expect(sim.monster.state).toBe('stare');
    events.push(...run(sim, 0.3, LIGHT));

    expect(sim.monster.state).toBe('wander');
    expect(growls(events)).toBe(0);
  });

  it('comes with a hint about the light', () => {
    const sim = behindIt();
    run(sim, 0.2, LIGHT);
    expect(nextHint(sim, [])?.id).toBe('lose');
  });
});

describe('a chase', () => {
  it('follows the light wherever it goes, also through deep grass', () => {
    const sim = hunted(11, { patches: [{ x: 50, z: 50, radius: 6, terrain: TALL }] });
    until(sim, () => false, 12, { moveX: 1, run: true });
    expect(sim.status).toBe('caught');
  });

  it('is lost by turning the light off and going another way', () => {
    const sim = hunted();
    run(sim, 0.8, { moveZ: -1, run: true });

    const { x, z } = sim.player;
    run(sim, 0.1, { toggleLight: true, moveX: 1, run: true });
    until(sim, () => sim.monster.state !== 'chase', 6, { moveX: 1, run: true });

    expect(sim.monster.state).toBe('search');
    expect(distance(sim.monster.x, sim.monster.z, x, z)).toBeLessThan(monster.searchRadius);
    until(sim, () => sim.monster.state === 'wander', 15, { moveX: 1 });

    expect(sim.status).toBe('playing');
    expect(sim.monster.state).toBe('wander');
  });

  it('is not lost any more when the monster is right behind', () => {
    const sim = hunted();
    until(sim, () => gapOf(sim) < monster.sightChase - 0.5, 5);
    run(sim, 0.1, { toggleLight: true, moveX: 1, run: true });
    until(sim, () => sim.monster.state !== 'chase', 5, { moveX: 1, run: true });

    expect(sim.status).toBe('caught');
  });

  it('ends at the place where the light went out, and the search begins around it', () => {
    const sim = hunted();
    run(sim, 0.1, { toggleLight: true });

    const { x, z } = sim.player;
    Object.assign(sim.player, { x: 20, z: 80 });

    let nearest = 99;
    until(
      sim,
      () => {
        nearest = Math.min(nearest, distance(sim.monster.x, sim.monster.z, x, z));
        return sim.monster.state !== 'chase';
      },
      6,
    );

    expect(sim.monster.state).toBe('search');
    expect(nearest).toBeLessThan(2);

    for (let i = 0; i < 60; i++) {
      run(sim, 0.1);
      if (sim.monster.state !== 'search') break;

      expect(distance(sim.monster.targetX, sim.monster.targetZ, x, z)).toBeLessThan(
        monster.searchRadius + 1,
      );
    }
  });

  it('is not led by noise', () => {
    const sim = hunted();
    run(sim, 0.1, { toggleLight: true });

    const { targetX, targetZ } = sim.monster;
    Object.assign(sim.player, { x: 62, z: 50 });
    sim.makeNoise(62, 50, 24);
    run(sim, 0.3);

    expect(sim.monster).toMatchObject({ state: 'chase', targetX, targetZ });
  });
});

describe('the catch', () => {
  // The monster stands this far south of the shepherd and does not move from there.
  const beside = (gap: number, heading: number, changes = {}, options: SceneOptions = {}) => {
    const sim = behindIt(options, gap);
    Object.assign(sim.monster, { heading, targetX: 50, targetZ: 50 + gap, ...changes });
    return sim;
  };

  const GRASS: SceneOptions = { patches: [{ x: 50, z: 50, radius: 4, terrain: TALL }] };

  it('comes at once when the monster notices somebody within a metre, without a stare or a growl', () => {
    const sim = beside(monster.catchRadius - 0.05, Math.PI);
    const events = run(sim, 0.1);

    expect(sim.status).toBe('caught');
    expect(growls(events)).toBe(0);
  });

  it('comes when somebody walks into a monster that stares at them', () => {
    const sim = behindIt({}, 4);
    run(sim, 0.1, LIGHT);
    run(sim, monster.stareSeconds - 0.2, { moveZ: 1, run: true });

    expect(sim.status).toBe('caught');
  });

  it('comes in a chase, also for somebody who hides', () => {
    const sim = beside(
      0.9,
      Math.PI,
      { state: 'chase', lastSeenX: 50, lastSeenZ: 50, targetZ: 50 },
      GRASS,
    );

    run(sim, 0.1, { crouch: true });
    expect(sim.status).toBe('caught');
  });

  it('does not come behind its back, before it has turned around', () => {
    const sim = beside(0.9, HEADING_SOUTH);
    sim.monster.move = () => {};
    run(sim, 0.3);

    expect(sim.monster.state).toBe('stare');
    expect(sim.status).toBe('playing');
    sim.monster.heading = Math.PI;
    run(sim, 0.1);

    expect(sim.status).toBe('caught');
  });

  it.each(['wander', 'investigate', 'search'] as const)(
    'spares somebody who hides in %s, but only until they are noticed',
    (state) => {
      const sim = beside(0.9, Math.PI, { state, searchLeft: 9, lookLeft: 9 }, GRASS);
      sim.monster.move = () => {};
      run(sim, 0.8, { crouch: true });

      expect(sim.player.hidden).toBe(true);
      expect(sim.status).toBe('playing');
      run(sim, 2, { crouch: true });

      expect(sim.status).toBe('caught');
    },
  );
});

describe('the growl', () => {
  it('is clearly heard over the wind and the insects from wherever a chase can begin', () => {
    const level = callLevel('attack', 1, monster.sightLit, Math.PI);
    expect(level).toBeGreaterThan(windLevel(1, 1) * 3);
    expect(level).toBeGreaterThan(insectLevel(0, 1) * 3);
  });

  it('is much louder at the start of a chase than when the monster only comes to look', () => {
    for (const away of [5, 20, 50]) {
      expect(callLevel('attack', 1, away, 0)).toBeGreaterThan(callLevel('growl', 1, away, 0) * 2);
    }
  });
});
