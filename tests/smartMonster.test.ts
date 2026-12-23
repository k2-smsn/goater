import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config.ts';
import { MUD, TALL } from '../src/sim/field.ts';
import { distance } from '../src/sim/maths.ts';
import { Simulation } from '../src/sim/simulation.ts';
import { idleInput } from '../src/sim/types.ts';
import { BOOT } from '../src/sim/tracks.ts';
import { HEADING_SOUTH, kinds, run, scene } from './scene.ts';

function mimicAt(gap: number) {
  const sim = scene({ night: 4, player: { x: 50, z: 40 }, monster: { x: 50, z: 40 + gap }, goats: [{ x: 20, z: 90 }] });
  Object.assign(sim.monster, { state: 'mimic', mimicLeft: 20 });
  return sim;
}

describe('mimicry', () => {
  it('stands still like a goat and ignores noise', () => {
    const sim = mimicAt(14);
    run(sim, 3, { moveX: 0.6, run: true });
    expect(sim.monster.state).toBe('mimic');
    expect(sim.monster.z).toBe(54);
  });

  it('breaks when it is lit for too long, but not at once', () => {
    const sim = mimicAt(12);
    run(sim, 1, { toggleLight: true, aim: HEADING_SOUTH });
    expect(sim.monster.state).toBe('mimic');
    expect(sim.monster.lit).toBe(true);
    const events = run(sim, 1.2, { aim: HEADING_SOUTH });
    expect(kinds(events)).toContain('scream');
    expect(sim.monster.state).toBe('chase');
  });

  it('breaks when the player comes too close', () => {
    const sim = mimicAt(CONFIG.smart.mimicBreakRadius + 2);
    run(sim, 1.2, { moveZ: 1 });
    expect(sim.monster.state).toBe('chase');
  });

  it('ends by itself after a while', () => {
    const sim = mimicAt(20);
    run(sim, 21);
    expect(sim.monster.state).not.toBe('mimic');
  });

  it('is used on night 4 but never before', () => {
    const mimics = (night: number) => {
      let count = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const sim = new Simulation(seed, night);
        let was = '';
        while (sim.time < 120 && sim.status === 'playing') {
          sim.step(idleInput());
          sim.events.length = 0;
          if (sim.monster.state === 'mimic' && was !== 'mimic') count++;
          was = sim.monster.state;
        }
      }
      return count;
    };
    expect(mimics(3)).toBe(0);
    expect(mimics(4)).toBeGreaterThan(2);
  });
});

describe('the smarter monster', () => {
  it('follows boot prints in the mud', () => {
    const track = (night: number) => {
      const patches = [{ x: 50, z: 60, radius: 14, terrain: MUD }] as const;
      const sim = scene({ night, player: { x: 90, z: 20 }, monster: { x: 50, z: 72 }, goats: [{ x: 10, z: 60 }], patches: [...patches] });
      for (let i = 0; i < 20; i++) sim.tracks.add(BOOT, 50, 70 - i, Math.PI, 0.01 * (i + 1));
      run(sim, 0.2);
      return sim.monster.state;
    };
    expect(track(4)).toBe('investigate');
    expect(track(1)).toBe('wander');
  });

  it('checks tall grass more often than the basic monster when it searches', () => {
    const grassShare = (night: number) => {
      let tall = 0;
      let all = 0;
      for (let seed = 0; seed < 40; seed++) {
        const patches = [{ x: 44, z: 60, radius: 7, terrain: TALL }] as const;
        const sim = scene({ night, player: { x: 90, z: 20 }, monster: { x: 50, z: 60 }, patches: [...patches] });
        for (let i = 0; i < seed; i++) sim.rng.next();
        const monster = sim.monster as unknown as { startSearch(s: Simulation, x: number, z: number, effort: number): void };
        monster.startSearch(sim, 50, 60, 1);
        all++;
        if (sim.isTall(sim.monster.targetX, sim.monster.targetZ)) tall++;
        expect(distance(sim.monster.targetX, sim.monster.targetZ, 50, 60)).toBeLessThanOrEqual(CONFIG.smart.searchRadius + 0.1);
      }
      return tall / all;
    };
    expect(grassShare(4)).toBeGreaterThan(grassShare(1) + 0.2);
  });
});
