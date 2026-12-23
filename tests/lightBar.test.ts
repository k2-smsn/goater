import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config.ts';
import { TALL } from '../src/sim/field.ts';
import { HEADING_EAST, HEADING_SOUTH, kinds, parkMonster, run, scene } from './scene.ts';

const lit = { toggleLight: true, aim: HEADING_SOUTH };

function goatAhead(extra = {}) {
  const sim = scene({ player: { x: 50, z: 50 }, goats: [{ x: 50, z: 60 }], ...extra });
  parkMonster(sim);
  return sim;
}

describe('the light bar', () => {
  it('fills in about the configured time while the beam is on the goat', () => {
    const sim = goatAhead();
    run(sim, CONFIG.goat.fillSeconds - 0.3, lit);
    expect(sim.herds[0]!.state).toBe('waking');
    expect(sim.herds[0]!.bar).toBeGreaterThan(0.8);
    const events = run(sim, 0.6, { aim: HEADING_SOUTH });
    expect(kinds(events)).toContain('wake');
    expect(sim.herds[0]!.state).toBe('walking');
  });

  it('drains in about the configured time without light', () => {
    const sim = goatAhead();
    sim.herds[0]!.bar = 1;
    sim.herds[0]!.awake = true;
    run(sim, CONFIG.goat.drainSeconds / 2);
    expect(sim.herds[0]!.bar).toBeCloseTo(0.5, 1);
    run(sim, CONFIG.goat.drainSeconds / 2 + 0.2);
    expect(sim.herds[0]!.bar).toBe(0);
  });

  it('does not fill when the beam points elsewhere', () => {
    const sim = goatAhead();
    run(sim, 2, { toggleLight: true, aim: HEADING_EAST });
    // The player starts out facing the goat, so a moment of light while turning is allowed.
    expect(sim.herds[0]!.bar).toBeLessThan(0.1);
  });

  it('does not fill when the goat is out of range', () => {
    const sim = goatAhead({ goats: [{ x: 50, z: 50 + CONFIG.light.range + 2 }] });
    run(sim, 2, lit);
    expect(sim.herds[0]!.bar).toBe(0);
  });

  it('does not fill through a rock', () => {
    const sim = goatAhead({ rocks: [{ x: 50, z: 55, r: 1 }] });
    run(sim, 2, lit);
    expect(sim.herds[0]!.bar).toBe(0);
  });

  it('does not fill through deep tall grass, but does through a thin strip', () => {
    const deep = goatAhead({ patches: [{ x: 50, z: 55, radius: 3, terrain: TALL }] });
    run(deep, 2, lit);
    expect(deep.herds[0]!.bar).toBe(0);
    const thin = goatAhead({ patches: [{ x: 50, z: 55, radius: 1, terrain: TALL }] });
    run(thin, 2, lit);
    expect(thin.herds[0]!.bar).toBeGreaterThan(0.5);
  });
});
