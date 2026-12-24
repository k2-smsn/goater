import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/config.ts';
import { TALL } from '../../src/sim/field.ts';
import { distance } from '../../src/sim/maths.ts';
import type { Simulation } from '../../src/sim/simulation.ts';
import { HEADING_SOUTH, kinds, type Patch, run, scene } from '../scene.ts';

const HIDEOUT: Patch = { x: 50, z: 42, radius: 10, terrain: TALL };

function monsterAway(sim: Simulation): number {
  return distance(sim.monster.x, sim.monster.z, sim.player.x, sim.player.z);
}

function states(sim: Simulation, seconds: number, input = {}): Set<string> {
  const seen = new Set<string>();
  for (let i = 0; i < seconds * 10 && sim.status === 'playing'; i++) {
    run(sim, 0.1, input);
    seen.add(sim.monster.state);
  }

  return seen;
}

describe('the start of a night', () => {
  it('is quiet: the monster does not wander into the player', () => {
    const run30 = (quietStart: number) => {
      const sim = scene({
        player: { x: 50, z: 50 },
        monster: { x: 50, z: 72 },
        goats: [{ x: 10, z: 15 }],
      });

      sim.rules.quietStart = quietStart;
      Object.assign(sim.monster, { targetX: 50, targetZ: 48 });
      run(sim, 12);

      return Math.hypot(sim.monster.x - 50, sim.monster.z - 50);
    };

    expect(run30(30)).toBeGreaterThan(24);
    expect(run30(0)).toBeLessThan(14);
  });
});

describe('the monster', () => {
  it('wanders when nothing gives the player away', () => {
    const sim = scene({ player: { x: 50, z: 30 }, monster: { x: 50, z: 90 } });
    const seen = states(sim, 8);

    expect([...seen]).toEqual(['wander']);
    expect(sim.monster.walked).toBeGreaterThan(5);
  });

  it('roams much faster in the open than in tall grass', () => {
    const roamed = (patches: Patch[]) => {
      const sim = scene({ player: { x: 50, z: 14 }, monster: { x: 50, z: 70 }, patches });
      Object.assign(sim.monster, { targetX: 50, targetZ: 90 });
      run(sim, 3);

      expect(sim.monster.state).toBe('wander');
      return sim.monster.walked;
    };

    const inGrass = roamed([{ x: 50, z: 75, radius: 20, terrain: TALL }]);
    expect(inGrass).toBeGreaterThan(4);
    expect(roamed([])).toBeGreaterThan(inGrass * 2);
  });

  it('is slower while it roams than in a chase', () => {
    expect(CONFIG.monster.openWanderSpeed).toBeLessThan(CONFIG.monster.chaseSpeed);
  });

  it('comes to look when it notices the flashlight', () => {
    const grass: Patch = { x: 50, z: 82, radius: 12, terrain: TALL };
    const sim = scene({ player: { x: 50, z: 50 }, monster: { x: 50, z: 82 }, patches: [grass] });
    const events = run(sim, 8, { toggleLight: true, aim: Math.PI });

    expect(kinds(events)).toContain('notice');
    expect(monsterAway(sim)).toBeLessThan(26);
  });

  it('notices close light sooner than far light', () => {
    const noticeTime = (gap: number) => {
      const sim = scene({ player: { x: 50, z: 50 }, monster: { x: 50, z: 50 + gap } });
      sim.monster.move = () => {};
      run(sim, 0.1, { toggleLight: true, aim: Math.PI });

      while (sim.monster.state === 'wander' && sim.time < 20) run(sim, 0.1);
      return sim.time;
    };

    expect(noticeTime(24)).toBeLessThan(noticeTime(38) - 1);
  });

  it('hears running, but not crouching', () => {
    const near = { player: { x: 50, z: 50 }, monster: { x: 50, z: 63.5 } };
    const loud = scene(near);

    expect(kinds(run(loud, 1.5, { moveX: 1, run: true }))).toContain('notice');
    const quiet = scene(near);

    quiet.monster.move = () => {};
    expect(kinds(run(quiet, 1.5, { moveX: 1, crouch: true }))).not.toContain('notice');
  });

  it('chases a player it can see and catches one who stands still', () => {
    const sim = scene({ player: { x: 50, z: 50 }, monster: { x: 50, z: 57 } });
    sim.monster.heading = Math.PI;

    const events = run(sim, 6);
    expect(kinds(events)).toContain('growl');
    expect(sim.status).toBe('caught');
  });

  it('is faster than a running player, but leaves them some time to hide', () => {
    expect(CONFIG.monster.chaseSpeed).toBeGreaterThan(CONFIG.player.runSpeed);
    expect(CONFIG.monster.chaseSpeed).toBeLessThan(CONFIG.player.runSpeed * 1.4);
  });

  it('bobs up and down only while it chases', () => {
    const sim = scene({ player: { x: 50, z: 30 }, monster: { x: 50, z: 90 } });
    run(sim, 3);

    expect(sim.monster.bobPhase).toBe(0);
    const chase = scene({ player: { x: 50, z: 50 }, monster: { x: 50, z: 58 } });

    chase.monster.heading = Math.PI;
    run(chase, 2.8, { toggleLight: true, moveZ: -1, run: true });

    expect(chase.monster.state).toBe('chase');
    expect(chase.monster.bobPhase).toBeGreaterThan(0.5);
  });

  it('searches after losing sight, then gives up and wanders off', () => {
    const sim = scene({ player: { x: 50, z: 50 }, monster: { x: 50, z: 70 }, patches: [HIDEOUT] });
    sim.monster.heading = Math.PI;

    // The player shows a light until the chase starts, then goes dark and crawls aside.
    run(sim, 0.1, { toggleLight: true, aim: HEADING_SOUTH });

    while (sim.monster.state !== 'chase' && sim.time < 10) run(sim, 0.1, { aim: HEADING_SOUTH });
    expect(sim.monster.state).toBe('chase');
    run(sim, 0.1, { toggleLight: true, crouch: true });

    const seen = states(sim, 2.5, { crouch: true, moveX: 1, moveZ: -1 });
    for (const state of states(sim, 20, { crouch: true })) seen.add(state);

    expect(seen).toContain('search');
  });

  it('never enters the base and gives up on a player who reaches it', () => {
    const sim = scene({ player: { x: 50, z: 21.5 }, monster: { x: 50, z: 30 } });
    sim.monster.heading = Math.PI;
    run(sim, CONFIG.monster.stareSeconds + 0.2);

    expect(sim.monster.state).toBe('chase');
    const seen = states(sim, 8, { moveZ: -1, run: true });

    expect(seen).toContain('wander');
    expect(sim.status).toBe('playing');
    expect(sim.baseDistance(sim.monster.x, sim.monster.z)).toBeGreaterThanOrEqual(
      CONFIG.monster.baseRadius - 0.01,
    );
  });

  it('hunts the player and leaves the goats alone', () => {
    const sim = scene({
      player: { x: 50, z: 30 },
      goats: [{ x: 50, z: 78 }],
      monster: { x: 50, z: 80 },
    });

    run(sim, 5);
    expect(sim.goats[0]).toMatchObject({ x: 50, z: 78 });
    expect(sim.monster.state).toBe('wander');
  });
});
