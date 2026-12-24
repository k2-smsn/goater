import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/config.ts';
import { TALL } from '../../src/sim/field.ts';
import { HEADING_EAST, HEADING_SOUTH, kinds, parkMonster, run, scene } from '../scene.ts';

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

  it('does not fill through a large rock', () => {
    const sim = goatAhead({ rocks: [{ x: 50, z: 55, r: 1 }] });
    run(sim, 2, lit);
    expect(sim.herds[0]!.bar).toBe(0);
  });

  it('fills over a low rock as fast as in the open', () => {
    const open = goatAhead();
    const sim = goatAhead({
      rocks: [{ x: 50, z: 55, r: 0.6, height: CONFIG.light.lowRock - 0.1 }],
    });

    run(open, 2, lit);
    run(sim, 2, lit);

    expect(sim.herds[0]!.bar).toBeCloseTo(open.herds[0]!.bar, 5);
  });

  it('fills through tall grass, at full speed behind a little and slower the deeper it gets', () => {
    const barBehind = (radius: number) => {
      const sim = goatAhead({ patches: [{ x: 50, z: 55, radius, terrain: TALL }] });
      run(sim, 2, lit);
      return sim.herds[0]!.bar;
    };

    const [open, little, more, deep] = [0, 1.5, 3, 4].map(barBehind);
    expect(little).toBeCloseTo(open!, 5);
    expect(more).toBeLessThan(open! - 0.1);
    expect(deep).toBeLessThan(more! - 0.1);
    expect(deep).toBeGreaterThan(0.15);
  });

  it('does not fill when hardly any light is left', () => {
    const goats = [{ x: 50, z: 50 + CONFIG.light.range }];
    const open = goatAhead({ goats });
    const deep = goatAhead({ goats, patches: [{ x: 50, z: 56, radius: 7, terrain: TALL }] });

    run(open, 2, lit);
    run(deep, 2, lit);

    expect(open.herds[0]!.bar).toBeGreaterThan(0.5);
    expect(deep.herds[0]!.bar).toBe(0);
  });

  it('wakes a goat in weak light', () => {
    const sim = goatAhead({ patches: [{ x: 50, z: 55, radius: 3, terrain: TALL }] });
    expect(kinds(run(sim, CONFIG.goat.fillSeconds * 3, lit))).toContain('wake');
  });
});
