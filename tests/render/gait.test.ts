import { describe, expect, it } from 'vitest';
import {
  ankleAhead,
  ankleUp,
  bootDepth,
  Gait,
  heelFor,
  legLength,
  type Swing,
} from '../../src/render/bodies/gait.ts';
import { SCALE, SHANK, SOLE, THIGH } from '../../src/render/bodies/shepherdBody.ts';

// The same steps as in the game.
const paceOf = (speed: number) => Math.min(1.6, Math.max(0.5, 0.42 + speed * 0.21));

function gaitOf(speed: number, runs: number): Gait {
  const gait = new Gait();
  gait.set(speed, paceOf(speed), runs);
  return gait;
}

const WALKS = [0.4, 1, 1.7, 2.5, 3].map((speed) => ['a walk', speed, 0] as const);
const RUNS = [3.1, 4.4, 5.4].map((speed) => ['a run', speed, 1] as const);

describe('the foot on the ground', () => {
  it('rolls from the heel to the ball without leaving the ground', () => {
    expect(ankleAhead(0)).toBe(0);
    expect(ankleUp(0)).toBeCloseTo(SOLE * SCALE);
    for (let pitch = -0.4; pitch < 1.2; pitch += 0.05) {
      // With the heel up, the toes are bent back, so they stay flat.
      expect(bootDepth(pitch, Math.max(0, pitch))).toBeCloseTo(ankleUp(pitch), 6);
      if (pitch > 0.05) expect(ankleUp(pitch)).toBeGreaterThan(ankleUp(0));
      if (pitch > 0.05) expect(ankleAhead(pitch)).toBeGreaterThan(0);
    }
  });

  it('lifts its heel just as far as the leg needs', () => {
    const length = legLength(0.05);
    for (const [ahead, aside, up] of [
      [0.45, 0, 0.92],
      [0.55, 0.08, 0.9],
      [0.6, 0, 0.88],
    ] as const) {
      const pitch = heelFor(ahead, aside, up, length);
      expect(pitch).toBeGreaterThan(0);

      expect(Math.hypot(ahead - ankleAhead(pitch), aside, up - ankleUp(pitch))).toBeCloseTo(
        length,
        6,
      );
    }
  });

  it('is as far from the hip as both parts of the leg are long, once the knee is straight', () => {
    expect(legLength(0)).toBeCloseTo((THIGH + SHANK) * SCALE);
    expect(legLength(1)).toBeLessThan(legLength(0.5));
  });
});

describe('the gait', () => {
  it.each([...WALKS, ...RUNS])('carries the hips smoothly in %s of %s m/s', (_, speed, runs) => {
    const gait = gaitOf(speed, runs);
    const heights = Array.from({ length: 401 }, (_, i) => gait.height(i / 400));

    for (const [i, height] of heights.slice(1).entries()) {
      expect(Math.abs(height - heights[i]!)).toBeLessThan(0.008);
    }

    expect(heights[400]).toBeCloseTo(heights[0]!, 6);
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.09);

    // The legs are nearly stretched, so somebody who walks is hardly lower than somebody who
    // stands.
    expect(Math.max(...heights)).toBeGreaterThan(0.91);
  });

  it('always has a foot on the ground in a walk, and flies between the steps of a run', () => {
    for (const [, speed, runs] of WALKS) expect(gaitOf(speed, runs).grounded).toBeGreaterThan(0.5);
    for (const [, speed, runs] of RUNS) expect(gaitOf(speed, runs).grounded).toBeLessThan(0.45);
  });

  it.each([...WALKS, ...RUNS])(
    'swings the foot from where it leaves the ground to where it lands in %s of %s m/s',
    (_, speed, runs) => {
      const gait = gaitOf(speed, runs);
      const swing: Swing = { ahead: 0, up: 0, pitch: 0 };
      const read = (part: number) => ({ ...gait.swing(part, swing) });
      const [leaves, lands] = [read(0), read(1)];

      expect(gait.hipHeight(gait.grounded) + leaves.up).toBeCloseTo(ankleUp(leaves.pitch), 6);
      expect(gait.hipHeight(0) + lands.up).toBeCloseTo(ankleUp(lands.pitch), 6);
      expect(leaves.pitch).toBeGreaterThan(0.2);
      expect(lands.pitch).toBeLessThan(0);

      // The body moves a whole round while the foot is on its way.
      expect(lands.ahead - leaves.ahead).toBeGreaterThan(gait.round * gait.grounded * 0.8);

      for (let part = 0; part <= 1; part += 0.05) {
        const { ahead, up } = read(part);
        expect(Math.hypot(ahead, up)).toBeLessThan(legLength(0) + 0.03);
      }
    },
  );
});
