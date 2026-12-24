import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/config.ts';
import { angleDelta, distance } from '../../src/sim/maths.ts';
import { HEADING_SOUTH, kinds, parkMonster, run, scene } from '../scene.ts';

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

    const events = run(sim, CONFIG.goat.fillSeconds + 0.4, {
      toggleLight: true,
      aim: HEADING_SOUTH + 0.2,
    });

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

  it('is made when the light brings two awake goats together', () => {
    const sim = scene({
      night: 3,
      player: { x: 50, z: 60 },
      goats: [
        { x: 48.6, z: 63.5 },
        { x: 52, z: 70.5 },
      ],
    });

    parkMonster(sim);
    for (const herd of sim.herds) Object.assign(herd, { awake: true, bar: 1 });
    run(sim, 0.1, { toggleLight: true, aim: HEADING_SOUTH });

    expect(sim.herds).toHaveLength(2);
    const events = run(sim, 5);

    expect(kinds(events).filter((kind) => kind === 'join')).toHaveLength(1);
    expect(sim.herds).toHaveLength(1);
    expect(sim.goats.every((goat) => goat.lit)).toBe(true);
  });

  it('can be gathered by leading an awake goat to a frozen one', () => {
    const sim = scene({
      night: 3,
      player: { x: 50, z: 50 },
      goats: [
        { x: 50, z: 53 },
        { x: 50, z: 72 },
      ],
    });

    parkMonster(sim);
    Object.assign(sim.herds[0]!, { awake: true, bar: 1 });
    run(sim, 0.1, { toggleLight: true, aim: HEADING_SOUTH });

    for (let i = 0; i < 200 && sim.herds.length > 1; i++) {
      if (sim.player.z < 64) sim.player.z += 0.14;
      run(sim, 0.1);
    }

    expect(sim.herds).toHaveLength(1);
    expect(sim.herds[0]!.state).toBe('walking');
  });

  it('is not made with a frozen goat that no light has woken', () => {
    const sim = pair(3);
    Object.assign(sim.herds[0]!, { awake: true, bar: 1 });
    run(sim, 2);

    expect(sim.herds).toHaveLength(2);
    expect(sim.herds[1]!.state).toBe('frozen');
  });

  it('stands around the middle of the light, and nobody is pushed out of it', () => {
    const goats = [
      { x: 50, z: 63 },
      { x: 50.4, z: 68 },
      { x: 49.4, z: 69 },
    ];

    const sim = scene({ night: 7, player: { x: 50, z: 60 }, goats });
    parkMonster(sim);

    for (const herd of sim.herds) Object.assign(herd, { awake: true, bar: 1 });
    run(sim, 6, { toggleLight: true, aim: HEADING_SOUTH });

    expect(sim.herds).toHaveLength(1);
    expect(sim.goats.every((goat) => goat.lit)).toBe(true);

    const centre = (of: 'x' | 'z') =>
      sim.goats.reduce((sum, goat) => sum + goat[of], 0) / sim.goats.length;

    expect(distance(centre('x'), centre('z'), sim.lightMiddle!.x, sim.lightMiddle!.z)).toBeLessThan(
      0.3,
    );

    const before = sim.goats.map(({ x, z }) => ({ x, z }));
    run(sim, 3);
    for (const [i, goat] of sim.goats.entries()) {
      expect(distance(goat.x, goat.z, before[i]!.x, before[i]!.z)).toBeLessThan(0.3);
    }

    // A goat that is held back by the others would walk on the spot.
    for (const goat of sim.goats) expect(goat.speed).toBeLessThan(0.2);

    for (const goat of sim.goats) {
      for (const other of sim.goats) {
        if (goat !== other) expect(distance(goat.x, goat.z, other.x, other.z)).toBeGreaterThan(0.9);
      }
    }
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
