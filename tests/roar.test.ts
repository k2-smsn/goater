// THE ROAR
// A roar means that the monster is after the shepherd. Once a night it also roars as a warning, when it is seen first.

import { describe, expect, it } from 'vitest';
import { callLevel, insectLevel, windLevel } from '../src/audio/loudness.ts';
import { CONFIG } from '../src/config.ts';
import { TALL } from '../src/sim/field.ts';
import { angleDelta, distance, headingOf } from '../src/sim/maths.ts';
import type { Simulation } from '../src/sim/simulation.ts';
import type { GameEvent, Input } from '../src/sim/types.ts';
import { nextHint } from '../src/ui/hints.ts';
import { HEADING_SOUTH, run, scene, type SceneOptions } from './scene.ts';

const { monster } = CONFIG;
const WARNING = monster.warnSeconds + monster.warnPauseSeconds;
// Close enough to be seen without the flashlight, and too far for the monster to notice somebody behind it.
const BEHIND = CONFIG.vision.darkRange - 1;
const roars = (events: GameEvent[]) => events.filter((event) => event.kind === 'roar').length;

// The shepherd stands in the dark and looks at the back of the monster, which has not noticed them.
function behindIt(options: SceneOptions = {}, gap = BEHIND): Simulation {
  const sim = scene({ player: { x: 50, z: 50 }, monster: { x: 50, z: 50 + gap }, goats: [{ x: 10, z: 20 }], ...options });
  Object.assign(sim.monster, { targetX: 50, targetZ: 50 + gap + 4, heading: HEADING_SOUTH });
  return sim;
}

// Turns the monster away and lets it forget the shepherd, as if it had wandered off for a while.
function meetAgain(sim: Simulation): void {
  Object.assign(sim.monster, { state: 'wander', x: 50, z: 50 + BEHIND, targetX: 50, targetZ: 55 + BEHIND, heading: HEADING_SOUTH, speed: 0 });
}

function until(sim: Simulation, done: () => boolean, seconds: number, input: Partial<Input> = {}): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < seconds * 10 && !done() && sim.status === 'playing'; i++) events.push(...run(sim, 0.1, input));
  return events;
}

describe('the warning', () => {
  it('only comes from as far as the shepherd can see without the flashlight', () => {
    expect(roars(run(behindIt({}, CONFIG.vision.darkRange + 0.5), 1))).toBe(0);
  });

  it('comes when the shepherd sees the monster first', () => {
    const sim = behindIt();
    const events = run(sim, 1);
    expect(roars(events)).toBe(1);
    expect(sim.monster.state).toBe('wander');
    expect(sim.monster.warns).toBe(true);
  });

  it('makes it stand still and turn to the shepherd', () => {
    const sim = behindIt();
    until(sim, () => sim.monster.warns, 1);
    run(sim, 0.4);
    const { x, z } = sim.monster;
    run(sim, 0.8);
    expect(distance(sim.monster.x, sim.monster.z, x, z)).toBeLessThan(0.05);
    expect(Math.abs(angleDelta(sim.monster.heading, headingOf(50 - x, 50 - z)))).toBeLessThan(0.05);
  });

  it('is not an attack: it does not chase during the roar and the pause after it', () => {
    const sim = behindIt();
    until(sim, () => sim.monster.warns, 1);
    const events = until(sim, () => sim.monster.state === 'chase', WARNING - 0.3);
    expect(sim.monster.state).not.toBe('chase');
    expect(roars(events)).toBe(0);
  });

  it('is followed by a chase when the shepherd stays in sight', () => {
    const sim = behindIt();
    until(sim, () => sim.monster.warns, 1);
    run(sim, monster.warnSeconds);
    const events = until(sim, () => sim.monster.state === 'chase', 4);
    expect(sim.monster.state).toBe('chase');
    expect(roars(events)).toBe(1);
  });

  it('comes only once a night', () => {
    const sim = behindIt();
    expect(roars(run(sim, 1))).toBe(1);
    run(sim, WARNING, { moveZ: -1, run: true });
    meetAgain(sim);
    Object.assign(sim.player, { x: 50, z: 50 });
    const events = until(sim, () => sim.monster.state === 'chase', 1.2);
    expect(roars(events)).toBe(0);
  });

  it('does not come after a chase that the shepherd has seen', () => {
    const sim = behindIt();
    sim.monster.heading = Math.PI;
    until(sim, () => sim.monster.state === 'chase', 1);
    run(sim, 0.6);
    meetAgain(sim);
    expect(roars(until(sim, () => sim.monster.state === 'chase', 1.2))).toBe(0);
  });

  it('never comes from a mimic', () => {
    const sim = behindIt({ night: 4 });
    Object.assign(sim.monster, { state: 'mimic', mimicLeft: 20 });
    expect(roars(run(sim, 5))).toBe(0);
    expect(sim.monster.state).toBe('mimic');
  });

  it('never comes through a rock or deep grass', () => {
    const rock = behindIt({ rocks: [{ x: 50, z: 53, r: 1.2 }] });
    expect(roars(until(rock, () => rock.monster.z > 50 + CONFIG.vision.darkRange, 1.5))).toBe(0);
    const grass = behindIt({ patches: [{ x: 50, z: 56, radius: 5, terrain: TALL }] });
    expect(roars(run(grass, 1.5))).toBe(0);
  });

  it('leaves a hidden shepherd alone', () => {
    const sim = behindIt({ patches: [{ x: 50, z: 50, radius: 2, terrain: TALL }] }, CONFIG.vision.darkRange * CONFIG.vision.crouchFactor - 0.5);
    expect(roars(run(sim, 2, { crouch: true }))).toBe(0);
  });

  it('says that it is not a goat', () => {
    const sim = behindIt();
    until(sim, () => sim.monster.warns, 1);
    expect(nextHint(sim, [])?.id).toBe('warned');
  });
});

describe('a chase', () => {
  const chase = () => {
    const sim = behindIt();
    sim.monster.heading = Math.PI;
    const events = until(sim, () => sim.monster.state === 'chase', 1);
    return { sim, events };
  };

  it('starts with a roar, and the monster stands still for it', () => {
    const { sim, events } = chase();
    expect(events.filter((event) => event.kind === 'roar')).toHaveLength(1);
    const { x, z } = sim.monster;
    run(sim, monster.roarSeconds - 0.3);
    expect(distance(sim.monster.x, sim.monster.z, x, z)).toBeLessThan(0.8);
    run(sim, 1);
    expect(distance(sim.monster.x, sim.monster.z, x, z)).toBeGreaterThan(2);
  });

  it('starts with a shorter roar when the last one was a moment ago', () => {
    const { sim, events } = chase();
    expect(events.find((event) => event.kind === 'roar')!.amount).toBe(1);
    meetAgain(sim);
    sim.monster.heading = Math.PI;
    const again = until(sim, () => sim.monster.state === 'chase', 1);
    expect(again.find((event) => event.kind === 'roar')!.amount).toBeLessThan(1);
    expect(sim.monster.roar).toBeLessThan(monster.roarSeconds);
  });

  it('gives a running shepherd a head start', () => {
    const { sim } = chase();
    const before = distance(sim.monster.x, sim.monster.z, sim.player.x, sim.player.z);
    run(sim, monster.roarSeconds, { moveZ: -1, run: true });
    const after = distance(sim.monster.x, sim.monster.z, sim.player.x, sim.player.z);
    expect(after - before).toBeGreaterThan(5);
  });
});

describe('the sound of the roar', () => {
  it('is heard over the wind and the insects from the other end of the largest field', () => {
    const level = callLevel('roar', 1, CONFIG.nights.maxSize * Math.SQRT2, Math.PI);
    expect(level).toBeGreaterThan(windLevel(1, 1) * 1.3);
    expect(level).toBeGreaterThan(insectLevel(0, 1) * 1.3);
  });

  it('is louder than the growl, which only means that it comes to look', () => {
    for (const away of [5, 20, 50]) expect(callLevel('roar', 1, away, 0)).toBeGreaterThan(callLevel('growl', 1, away, 0) * 2);
  });
});
