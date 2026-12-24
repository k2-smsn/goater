import { describe, expect, it } from 'vitest';
import { batteryLight, Flicker } from '../src/render/flicker.ts';
import type { MonsterState } from '../src/sim/monster.ts';
import type { Simulation } from '../src/sim/simulation.ts';
import { scene } from './scene.ts';

const FRAME = 1 / 60;

// The flashlight shines on the monster, which stands this many metres from the shepherd.
function aimedAt({ night = 1, away = 6, state = 'wander' as MonsterState } = {}): Simulation {
  const sim = scene({ night, player: { x: 50, z: 50 }, monster: { x: 50 + away, z: 50 } });
  sim.player.lightOn = true;
  Object.assign(sim.monster, { state, light: 1 });
  return sim;
}

// The light in every frame. Before each one, the scene can be changed.
function watch(sim: Simulation, seconds: number, { gentle = false, flicker = new Flicker(), change = (_: number) => {} } = {}): number[] {
  const light: number[] = [];
  for (let i = 0; i < seconds / FRAME; i++) {
    change(i * FRAME);
    light.push(flicker.update(sim, i * FRAME, FRAME, gentle));
  }
  return light;
}

// When the light fails each time, in seconds. Between two times it has to come back to at least a third.
function failures(light: number[]): number[] {
  const starts: number[] = [];
  let on = true;
  light.forEach((now, i) => {
    if (on && now < 0.2) starts.push(i * FRAME);
    on = now < 0.2 ? false : now > 0.33 ? true : on;
  });
  return starts;
}

function mostInOneSecond(starts: number[]): number {
  return Math.max(0, ...starts.map((from) => starts.filter((at) => at >= from && at < from + 1).length));
}

const secondsDark = (light: number[]) => light.filter((now) => now < 0.1).length * FRAME;

describe('the flicker of the flashlight', () => {
  it.each(['wander', 'investigate', 'chase', 'search'] as const)('comes as soon as the light is on the monster, in %s', (state) => {
    const light = watch(aimedAt({ state }), 10);
    expect(light[0]).toBeLessThan(0.05);
    expect(secondsDark(light.slice(0, 30))).toBeGreaterThan(0.2);
    expect(failures(light).length).toBeGreaterThan(12);
  });

  it('does not come with the roar or in a chase when the light points somewhere else', () => {
    for (const state of ['chase', 'investigate', 'search'] as const) {
      const sim = aimedAt({ state });
      Object.assign(sim.monster, { light: 0, roar: 1.3 });
      expect(watch(sim, 10).every((light) => light === 1)).toBe(true);
    }
  });

  it('does not give away a monster that pretends to be a goat', () => {
    expect(watch(aimedAt({ state: 'mimic' }), 10).every((light) => light === 1)).toBe(true);
  });

  it('leaves the shepherd in the dark for a good part of the time, but never for long', () => {
    for (const away of [2, 6, 12]) {
      const light = watch(aimedAt({ away }), 120);
      expect(secondsDark(light) / 120).toBeGreaterThan(0.25);
      expect(light.filter((now) => now > 0.5).length / light.length).toBeGreaterThan(0.35);
      let length = 0;
      for (const now of light) {
        length = now < 0.5 ? length + 1 : 0;
        expect(length * FRAME).toBeLessThan(0.45);
      }
    }
  });

  it('comes back with a different strength', () => {
    const light = watch(aimedAt(), 30);
    const strengths = new Set(light.filter((now, i) => now > 0.5 && now === light[i - 1]).map((now) => now.toFixed(3)));
    expect(strengths.size).toBeGreaterThan(15);
  });

  it('fails more often when the monster is close', () => {
    const count = (away: number) => failures(watch(aimedAt({ away }), 300)).length;
    expect(count(3)).toBeGreaterThan(count(12) * 1.1);
  });

  it('never fails more than three times in a second, however close the monster is', () => {
    for (const away of [1, 4, 12]) expect(mostInOneSecond(failures(watch(aimedAt({ away }), 600)))).toBeLessThanOrEqual(3);
  });

  it('keeps to that when the light sweeps over the monster all the time, and with an empty battery', () => {
    const sim = aimedAt({ night: 5, away: 3 });
    for (const speed of [2.3, 9, 25]) {
      const light = watch(sim, 200, { change: (time) => (sim.monster.light = Math.sin(time * speed) > 0 ? 1 : 0) });
      expect(failures(light).length).toBeGreaterThan(50);
      expect(mostInOneSecond(failures(light))).toBeLessThanOrEqual(3);
    }
    sim.monster.light = 1;
    sim.player.battery = 0.02;
    const weak = watch(sim, 300);
    // The battery is so low that the light is always dim, so a failure is measured from there.
    const steady = Math.max(...weak);
    expect(mostInOneSecond(failures(weak.map((light) => light / steady)))).toBeLessThanOrEqual(3);
  });

  it('is steady again a moment after the light has left the monster, and fails at once when it comes back', () => {
    const sim = aimedAt();
    const flicker = new Flicker();
    watch(sim, 5, { flicker });
    sim.monster.light = 0;
    const after = watch(sim, 3, { flicker });
    expect(after.slice(Math.ceil(0.7 / FRAME)).every((light) => light === 1)).toBe(true);
    sim.monster.light = 1;
    expect(secondsDark(watch(sim, 0.5, { flicker }))).toBeGreaterThan(0.2);
  });

  it('is off while the flashlight is off, and during the mauling', () => {
    const dark = aimedAt();
    dark.player.lightOn = false;
    expect(watch(dark, 2).every((light) => light === 1)).toBe(true);
    const over = aimedAt({ state: 'chase' });
    over.status = 'caught';
    expect(watch(over, 2).every((light) => light === 1)).toBe(true);
  });

  it('tells how far the light has failed, without the battery', () => {
    const sim = aimedAt({ night: 5 });
    sim.player.battery = 0.02;
    const flicker = new Flicker();
    watch(sim, 0.1, { flicker });
    expect(flicker.out).toBeGreaterThan(0.95);
    sim.monster.light = 0;
    watch(sim, 2, { flicker });
    expect(flicker.out).toBe(0);
  });

  it('only sinks slowly with reduced motion', () => {
    const light = watch(aimedAt({ away: 3 }), 30, { gentle: true });
    for (let i = 1; i < light.length; i++) expect(Math.abs(light[i]! - light[i - 1]!)).toBeLessThan(0.03);
    expect(Math.min(...light)).toBeLessThan(0.7);
    expect(Math.min(...light)).toBeGreaterThan(0.5);
  });

  it('leaves the waver of a weak battery as it is when the light is not on the monster', () => {
    const sim = aimedAt({ night: 5 });
    sim.monster.light = 0;
    sim.player.battery = 0.05;
    watch(sim, 5).forEach((light, i) => expect(light).toBeCloseTo(batteryLight(0.05, i * FRAME), 6));
  });
});
