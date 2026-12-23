// FINDING A GOAT BY EAR
// The bot reads positions instead of listening, so these tests check that a person can hear where to go.

import { describe, expect, it } from 'vitest';
import { callLevel, insectLevel, loudnessOf, toStandard, windLevel } from '../src/audio/loudness.ts';
import { CONFIG } from '../src/config.ts';
import { distance } from '../src/sim/maths.ts';
import { Simulation } from '../src/sim/simulation.ts';
import type { GameEvent } from '../src/sim/types.ts';
import { HEADING_SOUTH, parkMonster, run, scene } from './scene.ts';

const ahead = 0;
const behind = Math.PI;
const bleats = (events: GameEvent[]) => events.filter((event) => event.kind === 'bleat');

describe('the first goat', () => {
  it('is heard over the strongest wind from the start of night 1, even with the back to it', () => {
    for (let seed = 1; seed <= 120; seed++) {
      const sim = new Simulation(seed, 1);
      parkMonster(sim);
      const [first] = bleats(run(sim, CONFIG.goat.firstBleatMax + 0.1));
      expect(first, `seed ${seed}`).toBeDefined();
      const away = distance(first!.x, first!.z, sim.player.x, sim.player.z);
      const level = callLevel('bleat', first!.amount, away, behind);
      expect(level, `seed ${seed} at ${away.toFixed(0)} m`).toBeGreaterThan(windLevel(1, 1) * 1.4);
      expect(level, `seed ${seed} at ${away.toFixed(0)} m`).toBeGreaterThan(insectLevel(0, 1) * 1.4);
    }
  });
});

describe('a call', () => {
  it('gets quieter with distance and is gone at its reach', () => {
    const levels = [2, 10, 20, 40, 60, 74].map((away) => callLevel('bleat', 0.7, away, ahead));
    for (let i = 1; i < levels.length; i++) expect(levels[i]!).toBeLessThan(levels[i - 1]!);
    expect(callLevel('bleat', 0.7, CONFIG.goat.earshot, ahead)).toBe(0);
  });

  it('is clearly louder when the shepherd turns towards it', () => {
    expect(callLevel('bleat', 0.7, 40, ahead)).toBeGreaterThan(callLevel('bleat', 0.7, 40, behind) * 1.5);
  });

  it('is a bleat from far away, and a bell too when close', () => {
    expect(callLevel('bleat', 0.7, 50, ahead)).toBeGreaterThan(windLevel(0, 0) * 2);
    expect(callLevel('bell', 0.25, 50, ahead)).toBe(0);
    expect(callLevel('bell', 0.25, 10, ahead)).toBeGreaterThan(windLevel(0, 0) * 1.5);
  });

  it('comes more often when nobody finds the goat, and calms down in the light', () => {
    const sim = scene({ goats: [{ x: 50, z: 62 }] });
    parkMonster(sim);
    const early = bleats(run(sim, 40)).length;
    run(sim, CONFIG.goat.restlessFull - 40);
    const late = bleats(run(sim, 40)).length;
    expect(late).toBeGreaterThan(early * 1.5);
    run(sim, 1, { toggleLight: true, aim: HEADING_SOUTH });
    expect(sim.searchTime).toBe(0);
  });
});

describe('recordings', () => {
  it('are brought to the same loudness', () => {
    const quiet = Float32Array.from({ length: 20000 }, (_, i) => Math.sin(i * 0.2) * 0.02);
    const loud = Float32Array.from({ length: 5000 }, (_, i) => Math.sin(i * 0.1) * 0.9);
    expect(loudnessOf(toStandard(quiet))).toBeCloseTo(loudnessOf(toStandard(loud)), 4);
  });
});
