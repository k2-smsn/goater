import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config.ts';
import { angleDelta, distance } from '../src/sim/maths.ts';
import { HEADING_SOUTH, kinds, parkMonster, run, scene } from './scene.ts';

function pair(gap: number) {
  const sim = scene({
    night: 3,
    player: { x: 50, z: 60 },
    goats: [
      { x: 50, z: 70 },
      { x: 50 + gap, z: 70 },
    ],
  });
  parkMonster(sim);
  return sim;
}

describe('a herd', () => {
  it('is made when a frozen goat is filled beside an awake one, and starts with a full bar', () => {
    const sim = pair(3);
    sim.herds[0]!.bar = 1;
    sim.herds[0]!.awake = true;
    const events = run(sim, CONFIG.goat.fillSeconds + 0.4, { toggleLight: true, aim: HEADING_SOUTH + 0.2 });
    expect(kinds(events)).toContain('join');
    expect(sim.herds).toHaveLength(1);
    expect(sim.herds[0]!.goats).toHaveLength(2);
    expect(sim.herds[0]!.bar).toBeGreaterThan(0.9);
  });

  it('is not made when the goats are too far apart', () => {
    const sim = pair(CONFIG.goat.joinRadius + 8);
    sim.herds[0]!.bar = 1;
    sim.herds[0]!.awake = true;
    run(sim, 1);
    sim.herds[1]!.bar = 0.99;
    sim.herds[1]!.checkLight = function () {
      Object.assign(this, { sinceLit: 0 });
    };
    run(sim, 0.5);
    expect(sim.herds[1]!.awake).toBe(true);
    expect(sim.herds).toHaveLength(2);
  });

  it('waits beside a frozen goat, then gives up waiting', () => {
    const sim = pair(3);
    const [awake] = sim.herds;
    awake!.awake = true;
    awake!.bar = 1;
    run(sim, 2);
    expect(awake!.waiting).toBe(true);
    expect(distance(sim.goats[0]!.x, sim.goats[0]!.z, 50, 70)).toBeLessThan(0.6);
    for (let i = 0; i < CONFIG.goat.waitSeconds * 2; i++) {
      awake!.bar = 1;
      run(sim, 0.5);
    }
    expect(awake!.waiting).toBe(false);
  });

  it('shares one bar: lighting any member fills it for all, and all freeze together', () => {
    const sim = pair(3);
    joinAll(sim);
    const herd = sim.herds[0]!;
    herd.bar = 0.4;
    // The beam is narrow enough here to reach only the first goat.
    sim.goats[1]!.x = 70;
    run(sim, 0.5, { toggleLight: true, aim: HEADING_SOUTH });
    expect(sim.goats[0]!.lit).toBe(true);
    expect(sim.goats[1]!.lit).toBe(false);
    expect(herd.bar).toBeGreaterThan(0.4);
    run(sim, CONFIG.goat.drainSeconds + 1, { toggleLight: true, aim: Math.PI });
    expect(herd.state).toBe('frozen');
    expect(sim.goats.every((goat) => goat.speed === 0 || !herd.awake)).toBe(true);
  });

  it('bolts in one direction and stays a herd', () => {
    const sim = pair(2);
    joinAll(sim);
    const herd = sim.herds[0]!;
    herd.scare(sim, 51, 73);
    run(sim, 1.5);
    expect(herd.state).toBe('bolting');
    const [a, b] = sim.goats;
    expect(Math.abs(angleDelta(a!.heading, b!.heading))).toBeLessThan(0.05);
    run(sim, 2);
    expect(sim.herds).toHaveLength(1);
    expect(herd.goats).toHaveLength(2);
  });
});

function joinAll(sim: ReturnType<typeof pair>): void {
  const [first, second] = sim.herds;
  first!.goats.push(...second!.goats);
  first!.awake = true;
  first!.bar = 1;
  sim.removeHerd(second!);
}
