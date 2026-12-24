// FINDING A GOAT BY EAR
// The bot reads positions instead of listening, so these tests check when a goat calls and that a
// person can hear it.

import { describe, expect, it } from 'vitest';
import {
  callLevel,
  insectLevel,
  loudnessOf,
  toStandard,
  windLevel,
} from '../../src/audio/loudness.ts';
import { CONFIG } from '../../src/config.ts';
import { createLayout } from '../../src/sim/layout/layout.ts';
import { distance } from '../../src/sim/maths.ts';
import type { GameEvent } from '../../src/sim/types.ts';
import { HEADING_SOUTH, kinds, parkMonster, run, scene } from '../scene.ts';

const ahead = 0;
const behind = Math.PI;
const { bleatRadius, bleatCooldown, bleatsPerNight, earshot } = CONFIG.goat;
const bleats = (events: GameEvent[]) => events.filter((event) => event.kind === 'bleat').length;

describe('a goat', () => {
  it('is quiet while the shepherd is far away', () => {
    const sim = scene({ goats: [{ x: 50, z: 50 + bleatRadius + 1 }] });
    parkMonster(sim);
    expect(bleats(run(sim, 90))).toBe(0);
  });

  it('bleats once when the shepherd comes near', () => {
    const sim = scene({ goats: [{ x: 50, z: 50 + bleatRadius + 1 }] });
    parkMonster(sim);

    const events = run(sim, 2, { moveZ: 1, aim: HEADING_SOUTH });
    expect(bleats(events)).toBe(1);
    expect(distance(sim.player.x, sim.player.z, sim.goats[0]!.x, sim.goats[0]!.z)).toBeLessThan(
      bleatRadius,
    );
  });

  it('pauses before it bleats again, and then stays quiet for the night', () => {
    const sim = scene({ goats: [{ x: 50, z: 65 }] });
    parkMonster(sim);

    expect(bleats(run(sim, bleatCooldown - 0.5))).toBe(1);
    expect(bleats(run(sim, 1))).toBe(1);
    expect(bleats(run(sim, bleatCooldown * 4))).toBe(bleatsPerNight - 2);
  });

  it('has its own bleats when there are others', () => {
    const sim = scene({
      night: 3,

      goats: [
        { x: 40, z: 60 },
        { x: 60, z: 60 },
      ],
    });

    parkMonster(sim);
    expect(bleats(run(sim, bleatCooldown * 4))).toBe(bleatsPerNight * 2);
  });

  it('does not use up a bleat when it is frightened', () => {
    const sim = scene({ goats: [{ x: 50, z: 65 }] });
    parkMonster(sim);
    sim.herds[0]!.awake = true;
    sim.herds[0]!.bar = 1;
    sim.herds[0]!.scare(sim, 50, 68);

    const events = run(sim, bleatCooldown * 2);
    expect(kinds(events)).toContain('bolt');
    expect(bleats(events)).toBe(bleatsPerNight);
  });

  it.each([1, 2, 3, 4, 5, 6, 7])(
    'is too far away to bleat right at the start of night %i',
    (night) => {
      for (let seed = 1; seed <= 12; seed++) {
        const { player, goats } = createLayout(seed, night);
        for (const goat of goats) {
          expect(distance(goat.x, goat.z, player.x, player.z), `seed ${seed}`).toBeGreaterThan(
            bleatRadius + 5,
          );
        }
      }
    },
  );
});

describe('a call', () => {
  it('is heard over the strongest wind when it comes, even with the back to it', () => {
    const level = callLevel('bleat', 0.7, bleatRadius, behind);
    expect(level).toBeGreaterThan(windLevel(1, 1) * 1.4);
    expect(level).toBeGreaterThan(insectLevel(0, 1) * 1.4);
  });

  it('gets quieter with distance and is gone at its reach', () => {
    const levels = [2, 10, 20, 30, 40, 44].map((away) => callLevel('bleat', 0.7, away, ahead));
    for (let i = 1; i < levels.length; i++) expect(levels[i]!).toBeLessThan(levels[i - 1]!);
    expect(callLevel('bleat', 0.7, earshot, ahead)).toBe(0);
  });

  it('is clearly louder when the shepherd turns towards it', () => {
    expect(callLevel('bleat', 0.7, bleatRadius, ahead)).toBeGreaterThan(
      callLevel('bleat', 0.7, bleatRadius, behind) * 1.5,
    );
  });
});

describe('recordings', () => {
  it('are brought to the same loudness', () => {
    const quiet = Float32Array.from({ length: 20000 }, (_, i) => Math.sin(i * 0.2) * 0.02);
    const loud = Float32Array.from({ length: 5000 }, (_, i) => Math.sin(i * 0.1) * 0.9);
    expect(loudnessOf(toStandard(quiet))).toBeCloseTo(loudnessOf(toStandard(loud)), 4);
  });
});
