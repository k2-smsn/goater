import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config.ts';
import { TALL } from '../src/sim/field.ts';
import { kinds, run, scene, type Patch } from './scene.ts';

const GRASS: Patch = { x: 50, z: 50, radius: 6, terrain: TALL };

// The monster stands still and looks straight at the player from a few metres away.
function stare(gap: number, patches: Patch[] = [GRASS]) {
  const sim = scene({ player: { x: 50, z: 50 }, monster: { x: 50, z: 50 + gap }, patches });
  sim.monster.heading = Math.PI;
  sim.monster.move = () => {};
  return sim;
}

describe('hiding', () => {
  it('works when crouched in tall grass with the light off', () => {
    const sim = stare(3);
    run(sim, 3, { crouch: true });
    expect(sim.player.hidden).toBe(true);
    expect(sim.monster.state).toBe('wander');
  });

  it('needs crouching, tall grass and darkness', () => {
    const standing = stare(3);
    run(standing, 0.3);
    expect(standing.player.hidden).toBe(false);
    const open = stare(3, []);
    run(open, 0.5, { crouch: true });
    expect(open.player.hidden).toBe(false);
    expect(open.monster.state).toBe('chase');
    const lit = stare(3);
    run(lit, 0.5, { crouch: true, toggleLight: true });
    expect(lit.player.hidden).toBe(false);
    expect(lit.monster.state).toBe('chase');
  });

  it('fails when the monster touches the player', () => {
    const sim = stare(CONFIG.monster.touchRadius - 0.1);
    expect(kinds(run(sim, 0.3, { crouch: true }))).toContain('scream');
  });

  it('fails slowly when the monster lingers beside the player, and faster when they move', () => {
    const foundAfter = (moving: boolean) => {
      const sim = stare(1.1);
      let side = 1;
      while (sim.monster.state === 'wander' && sim.time < 12) {
        run(sim, 0.1, { crouch: true, moveX: moving ? side * 0.3 : 0 });
        side = -side;
      }
      return sim.time;
    };
    const still = foundAfter(false);
    expect(still).toBeGreaterThan(1);
    expect(still).toBeLessThan(12);
    expect(foundAfter(true)).toBeLessThan(still * 0.6);
  });

  it('gives a found player a last moment to run', () => {
    const sim = stare(CONFIG.monster.touchRadius - 0.1);
    run(sim, 0.3, { crouch: true });
    expect(sim.monster.scream).toBeGreaterThan(0.8);
    expect(sim.status).toBe('playing');
  });
});
