import { describe, expect, it } from 'vitest';
import { batteryLight, Flicker } from '../src/render/flicker.ts';
import type { MonsterState } from '../src/sim/monster.ts';
import type { Simulation } from '../src/sim/simulation.ts';
import { scene } from './scene.ts';

const FRAME = 1 / 60;

// The monster stands this many metres from the shepherd.
function attackOn(night: number, away = 6, state: MonsterState = 'chase'): Simulation {
  const sim = scene({ night, player: { x: 50, z: 50 }, monster: { x: 50 + away, z: 50 } });
  sim.monster.state = state;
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

// When each dip starts, in seconds. Anything that takes a tenth of the light counts.
function dips(light: number[]): number[] {
  return light.flatMap((now, i) => (now < 0.9 && (light[i - 1] ?? 1) >= 0.9 ? [i * FRAME] : []));
}

function mostInOneSecond(starts: number[]): number {
  return Math.max(0, ...starts.map((from) => starts.filter((at) => at >= from && at < from + 1).length));
}

const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

describe('the flicker of the flashlight', () => {
  it.each([1, 4, 5])('comes with a chase on night %s', (night) => {
    const light = watch(attackOn(night), 20);
    expect(dips(light).length).toBeGreaterThan(8);
    expect(dips(light)[0]).toBeLessThan(0.2);
    expect(Math.min(...light)).toBeLessThan(0.3);
  });

  it.each([3, 12, 25])('almost puts the light out with the roar, from %s metres away', (away) => {
    const light = watch(attackOn(1, away), 0.5);
    expect(light.filter((now) => now < 0.1).length * FRAME).toBeGreaterThan(0.2);
  });

  it('almost puts it out again when another attack begins', () => {
    const sim = attackOn(1, 20);
    const flicker = new Flicker();
    watch(sim, 4, { flicker });
    sim.monster.state = 'search';
    watch(sim, 3, { flicker });
    sim.monster.state = 'chase';
    expect(watch(sim, 0.5, { flicker }).filter((now) => now < 0.1).length * FRAME).toBeGreaterThan(0.2);
  });

  it('has dips that are long and deep enough to be noticed from far away', () => {
    const light = watch(attackOn(1, 20), 60);
    expect(light.filter((now) => now < 0.4).length / light.length).toBeGreaterThan(0.1);
  });

  it.each(['wander', 'investigate', 'search', 'mimic'] as const)('does not come in %s', (state) => {
    expect(watch(attackOn(1, 6, state), 20).every((light) => light === 1)).toBe(true);
  });

  it('does not come with the roar on first sight', () => {
    const sim = attackOn(1, 6, 'wander');
    Object.assign(sim.monster, { roar: 1.5, warning: 3 });
    expect(sim.monster.warns).toBe(true);
    expect(watch(sim, 1.5).every((light) => light === 1)).toBe(true);
  });

  it('never dips more than three times in a second, however close the monster is', () => {
    for (const away of [1, 4, 12, 30]) expect(mostInOneSecond(dips(watch(attackOn(1, away), 600)))).toBeLessThanOrEqual(3);
  });

  it('keeps to that when chases begin and end all the time, and with an empty battery', () => {
    const sim = attackOn(5, 3);
    const jumpy = watch(sim, 300, { change: (time) => (sim.monster.state = Math.sin(time * 2.3) > 0 ? 'chase' : 'search') });
    expect(dips(jumpy).length).toBeGreaterThan(50);
    expect(mostInOneSecond(dips(jumpy))).toBeLessThanOrEqual(3);
    sim.monster.state = 'chase';
    sim.player.battery = 0.02;
    const weak = watch(sim, 300).slice(60);
    // The battery is so low that the light is always dim, so a dip is measured from there.
    const steady = Math.max(...weak);
    expect(mostInOneSecond(dips(weak.map((light) => light / steady)))).toBeLessThanOrEqual(3);
  });

  it('has light in between, and never stays dark', () => {
    const light = watch(attackOn(1), 120);
    expect(light.filter((now) => now > 0.99).length / light.length).toBeGreaterThan(0.5);
    let length = 0;
    for (const now of light) {
      length = now < 0.9 ? length + 1 : 0;
      expect(length * FRAME).toBeLessThan(0.36);
    }
  });

  it('gets stronger as the monster gets closer', () => {
    const lost = [24, 14, 5].map((away) => 1 - average(watch(attackOn(1, away), 300)));
    expect(lost[1]).toBeGreaterThan(lost[0]! * 1.1);
    expect(lost[2]).toBeGreaterThan(lost[1]! * 1.1);
  });

  it('is calm again a second after the monster has given up', () => {
    const sim = attackOn(1);
    const flicker = new Flicker();
    watch(sim, 5, { flicker });
    sim.monster.state = 'search';
    const after = watch(sim, 5, { flicker });
    expect(after.slice(Math.ceil(1 / FRAME)).every((light) => light === 1)).toBe(true);
  });

  it('only sinks slowly with reduced motion', () => {
    const light = watch(attackOn(1, 3), 30, { gentle: true });
    for (let i = 1; i < light.length; i++) expect(Math.abs(light[i]! - light[i - 1]!)).toBeLessThan(0.01);
    expect(Math.min(...light)).toBeLessThan(0.8);
    expect(Math.min(...light)).toBeGreaterThan(0.6);
  });

  it('leaves the waver of a weak battery as it is outside a chase', () => {
    const sim = attackOn(5, 6, 'wander');
    sim.player.battery = 0.05;
    watch(sim, 5).forEach((light, i) => expect(light).toBeCloseTo(batteryLight(0.05, i * FRAME), 6));
  });
});
