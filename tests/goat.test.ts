import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config.ts';
import { distance } from '../src/sim/maths.ts';
import type { Simulation } from '../src/sim/simulation.ts';
import { HEADING_SOUTH, kinds, parkMonster, run, scene } from './scene.ts';

function wake(sim: Simulation, index = 0): void {
  sim.herds[index]!.bar = 1;
  sim.herds[index]!.awake = true;
}

function homeDistance(sim: Simulation, index = 0): number {
  const goat = sim.goats[index]!;
  return distance(goat.x, goat.z, sim.layout.base.pen.x, sim.layout.base.pen.z);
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

  it('heads home while lit', () => {
    const sim = scene({ player: { x: 50, z: 68 }, goats: [{ x: 50, z: 60 }] });
    parkMonster(sim);
    wake(sim);
    const before = homeDistance(sim);
    run(sim, 5, { toggleLight: true, aim: Math.PI });
    expect(sim.herds[0]!.state).toBe('walking');
    expect(before - homeDistance(sim)).toBeGreaterThan(CONFIG.goat.fullSpeed * 3.5);
  });

  it('slows down, strays and freezes again without light', () => {
    const sim = scene({ player: { x: 90, z: 90 }, goats: [{ x: 50, z: 60 }] });
    const guided = scene({ player: { x: 50, z: 66 }, goats: [{ x: 50, z: 60 }] });
    for (const each of [sim, guided]) {
      parkMonster(each);
      wake(each);
    }
    run(guided, 4.5, { toggleLight: true, aim: Math.PI });
    const events = run(sim, 1);
    expect(sim.herds[0]!.state).toBe('lost');
    const early = sim.goats[0]!.speed;
    events.push(...run(sim, 3.5));
    expect(sim.goats[0]!.speed).toBeLessThan(early);
    expect(Math.abs(sim.goats[0]!.x - guided.goats[0]!.x)).toBeGreaterThan(0.5);
    expect(homeDistance(sim)).toBeGreaterThan(homeDistance(guided) + 1);
    events.push(...run(sim, 2.5));
    expect(sim.herds[0]!.state).toBe('frozen');
    expect(kinds(events)).toContain('freeze');
  });

  it('bolts from a close monster, but not out of earshot of its bell, and ends up lost', () => {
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
    expect(distance(sim.goats[0]!.x, sim.goats[0]!.z, 50, 60)).toBeLessThan(CONFIG.goat.bellEarshot);
  });

  it('does not bolt while frozen', () => {
    const sim = scene({ goats: [{ x: 50, z: 60 }] });
    parkMonster(sim);
    sim.herds[0]!.scare(sim, 50, 61);
    run(sim, 1);
    expect(sim.herds[0]!.state).toBe('frozen');
  });

  it('follows the whistle while lit and heads home again when it stops', () => {
    const sim = scene({ player: { x: 50, z: 66 }, goats: [{ x: 50, z: 58 }] });
    parkMonster(sim);
    wake(sim);
    run(sim, 2.5, { toggleLight: true, aim: Math.PI, whistle: true });
    expect(sim.herds[0]!.leading).toBe(true);
    expect(sim.goats[0]!.z).toBeGreaterThan(59);
    const turned = sim.goats[0]!.z;
    run(sim, 3, { aim: Math.PI });
    expect(sim.herds[0]!.leading).toBe(false);
    expect(sim.goats[0]!.z).toBeLessThan(turned);
  });

  it('wins the night when goat and player are both home', () => {
    const sim = scene({ player: { x: 50, z: 14 }, goats: [{ x: 54.6, z: 13.5 }] });
    parkMonster(sim);
    wake(sim);
    const events = run(sim, 5, { toggleLight: true, aim: Math.PI / 2 });
    expect(kinds(events)).toContain('goatHome');
    expect(sim.status).toBe('won');
  });

  it('stays awake in the light of the base, but is not woken by it', () => {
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
