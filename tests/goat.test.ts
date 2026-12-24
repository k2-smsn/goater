import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config.ts';
import { distance } from '../src/sim/maths.ts';
import type { Simulation } from '../src/sim/simulation.ts';
import { HEADING_SOUTH, kinds, parkMonster, run, scene } from './scene.ts';

function wake(sim: Simulation, index = 0): void {
  sim.herds[index]!.bar = 1;
  sim.herds[index]!.awake = true;
}

// How far a goat is from the middle of the light, 6 metres ahead of the player unless something is in the way.
function fromMiddle(sim: Simulation): number {
  const goat = sim.goats[0]!;
  return distance(goat.x, goat.z, sim.lightMiddle!.x, sim.lightMiddle!.z);
}

describe('a goat', () => {
  it('stands frozen without light', () => {
    const sim = scene({ goats: [{ x: 50, z: 70 }] });
    parkMonster(sim);
    run(sim, 10);
    expect(sim.herds[0]!.state).toBe('frozen');
    expect(sim.goats[0]).toMatchObject({ x: 50, z: 70 });
  });

  it('needs a full bar to start walking', () => {
    const sim = scene({ goats: [{ x: 50, z: 60 }] });
    parkMonster(sim);
    run(sim, 2, { toggleLight: true, aim: HEADING_SOUTH });
    run(sim, 1, { toggleLight: true, aim: HEADING_SOUTH });
    expect(sim.herds[0]!.awake).toBe(false);
    expect(sim.goats[0]!.z).toBe(60);
  });

  it.each([
    ['from near the player', { x: 51, z: 62 }],
    ['from the end of the light', { x: 49, z: 71 }],
  ])('walks onto the middle of the light %s and waits there', (_, goat) => {
    const sim = scene({ player: { x: 50, z: 60 }, goats: [goat] });
    parkMonster(sim);
    wake(sim);
    run(sim, 6, { toggleLight: true, aim: HEADING_SOUTH });
    expect(sim.herds[0]!.state).toBe('walking');
    expect(fromMiddle(sim)).toBeLessThan(0.25);
    const { x, z } = sim.goats[0]!;
    run(sim, 3);
    expect(distance(sim.goats[0]!.x, sim.goats[0]!.z, x, z)).toBeLessThan(0.3);
  });

  it('turns, catches up and then stays over the middle of a light that moves on', () => {
    const sim = scene({ player: { x: 50, z: 40 }, goats: [{ x: 50, z: 46 }] });
    parkMonster(sim);
    wake(sim);
    run(sim, 1, { toggleLight: true, aim: HEADING_SOUTH });
    for (let i = 0; i < 600; i++) {
      sim.player.z += 1.2 / 60;
      run(sim, 1 / 60);
      if (i > 240) expect(fromMiddle(sim)).toBeLessThan(0.5);
    }
  });

  it('goes where the player leads it, also away from home', () => {
    for (const aim of [HEADING_SOUTH, Math.PI, Math.PI / 2, -Math.PI / 2]) {
      const sim = scene({ player: { x: 50, z: 60 }, goats: [{ x: 50 + Math.sin(aim) * 3, z: 60 + Math.cos(aim) * 3 }] });
      parkMonster(sim);
      wake(sim);
      run(sim, 0.5, { toggleLight: true, aim });
      for (let i = 0; i < 80; i++) {
        sim.player.x += Math.sin(aim) * 0.15;
        sim.player.z += Math.cos(aim) * 0.15;
        run(sim, 0.1);
      }
      const { x, z } = sim.goats[0]!;
      expect((x - 50) * Math.sin(aim) + (z - 60) * Math.cos(aim)).toBeGreaterThan(14);
    }
  });

  it('comes after a light that has swung away from it', () => {
    const sim = scene({ player: { x: 50, z: 60 }, goats: [{ x: 50, z: 65 }] });
    parkMonster(sim);
    wake(sim);
    run(sim, 1, { toggleLight: true, aim: Math.PI / 2 });
    expect(sim.goats[0]!.lit).toBe(false);
    run(sim, 5, { aim: Math.PI / 2 });
    expect(sim.goats[0]!.lit).toBe(true);
    expect(sim.herds[0]!.state).toBe('walking');
  });

  it('goes round a rock on its way to the light, and stays in front of one that stops the light', () => {
    const round = scene({ player: { x: 44, z: 60 }, goats: [{ x: 50, z: 66 }], rocks: [{ x: 50, z: 63, r: 1.2 }] });
    const front = scene({ player: { x: 50, z: 60 }, goats: [{ x: 50, z: 62 }], rocks: [{ x: 50, z: 66, r: 1.5 }] });
    for (const sim of [round, front]) {
      parkMonster(sim);
      wake(sim);
    }
    run(round, 6, { toggleLight: true, aim: Math.PI / 2 });
    expect(fromMiddle(round)).toBeLessThan(0.3);
    run(front, 6, { toggleLight: true, aim: HEADING_SOUTH });
    expect(front.goats[0]!.lit).toBe(true);
    expect(front.goats[0]!.z).toBeLessThan(64.5);
  });

  it('stops when the light goes out, and freezes again', () => {
    const sim = scene({ player: { x: 50, z: 66 }, goats: [{ x: 50, z: 64.5 }] });
    parkMonster(sim);
    wake(sim);
    run(sim, 1.5, { toggleLight: true, aim: Math.PI });
    expect(sim.goats[0]!.speed).toBeGreaterThan(1);
    const events = run(sim, 1, { toggleLight: true });
    expect(sim.herds[0]!.state).toBe('lost');
    expect(sim.goats[0]!.speed).toBe(0);
    const { x, z } = sim.goats[0]!;
    events.push(...run(sim, CONFIG.goat.drainSeconds));
    expect(sim.goats[0]).toMatchObject({ x, z });
    expect(sim.herds[0]!.state).toBe('frozen');
    expect(kinds(events)).toContain('freeze');
  });

  it('bolts from a close monster, but not far, and ends up lost', () => {
    const sim = scene({ player: { x: 90, z: 20 }, goats: [{ x: 50, z: 60 }] });
    parkMonster(sim);
    wake(sim);
    sim.herds[0]!.scare(sim, 50, 64);
    run(sim, 1);
    expect(sim.herds[0]!.state).toBe('bolting');
    expect(sim.goats[0]!.speed).toBeGreaterThan(CONFIG.goat.fullSpeed * 2);
    let sawLost = false;
    for (let i = 0; i < 40; i++) {
      run(sim, 0.1);
      sawLost ||= sim.herds[0]!.state === 'lost';
    }
    expect(sawLost).toBe(true);
    expect(distance(sim.goats[0]!.x, sim.goats[0]!.z, 50, 60)).toBeLessThan(24);
  });

  it('does not bolt while frozen', () => {
    const sim = scene({ goats: [{ x: 50, z: 60 }] });
    parkMonster(sim);
    sim.herds[0]!.scare(sim, 50, 61);
    run(sim, 1);
    expect(sim.herds[0]!.state).toBe('frozen');
  });

  it('comes to the whistle while lit and goes back to the light when it stops', () => {
    const sim = scene({ player: { x: 50, z: 66 }, goats: [{ x: 50, z: 60 }] });
    parkMonster(sim);
    wake(sim);
    run(sim, 3, { toggleLight: true, aim: Math.PI, whistle: true });
    expect(sim.herds[0]!.leading).toBe(true);
    expect(sim.goats[0]!.z).toBeGreaterThan(62);
    run(sim, 4, { aim: Math.PI });
    expect(sim.herds[0]!.leading).toBe(false);
    expect(fromMiddle(sim)).toBeLessThan(0.3);
  });

  it('wins the night when goat and player are both home', () => {
    const sim = scene({ player: { x: 50, z: 14 }, goats: [{ x: 54.6, z: 13.5 }] });
    parkMonster(sim);
    wake(sim);
    const events = run(sim, 5, { toggleLight: true, aim: Math.PI / 2 });
    expect(kinds(events)).toContain('goatHome');
    expect(sim.status).toBe('won');
  });

  it('walks into the barn by itself in the light of the base, but is not woken by it', () => {
    const near = { x: 50, z: 11 + CONFIG.base.goatLight - 1 };
    const awake = scene({ player: { x: 90, z: 90 }, goats: [near] });
    parkMonster(awake);
    wake(awake);
    run(awake, 20);
    expect(awake.herds[0]!.state).toBe('home');
    const frozen = scene({ player: { x: 90, z: 90 }, goats: [near] });
    parkMonster(frozen);
    run(frozen, 10);
    expect(frozen.herds[0]!.state).toBe('frozen');
  });

  it('does not win while the player is still out', () => {
    const sim = scene({ player: { x: 50, z: 40 }, goats: [{ x: 54.6, z: 13.5 }] });
    parkMonster(sim);
    wake(sim);
    run(sim, 5);
    expect(sim.herds[0]!.state).toBe('home');
    expect(sim.status).toBe('playing');
  });
});
