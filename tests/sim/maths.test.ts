import { describe, expect, it } from 'vitest';
import { angleDelta, approach, headingOf, smoothLine, turnTowards } from '../../src/sim/maths.ts';

describe('maths', () => {
  it('turns the short way round', () => {
    expect(angleDelta(0.2, 0.5)).toBeCloseTo(0.3);
    expect(angleDelta(-3, 3)).toBeCloseTo(6 - Math.PI * 2);
    expect(angleDelta(3, -3)).toBeCloseTo(Math.PI * 2 - 6);
    expect(angleDelta(0, Math.PI * 6 + 0.1)).toBeCloseTo(0.1);
  });

  it('turns and moves by no more than it may, and stops at the target', () => {
    expect(turnTowards(0, 1, 0.25)).toBeCloseTo(0.25);
    expect(turnTowards(0, -1, 0.25)).toBeCloseTo(-0.25);
    expect(turnTowards(0, 0.1, 0.25)).toBeCloseTo(0.1);
    expect(approach(2, 5, 1)).toBe(3);
    expect(approach(5, 2, 1)).toBe(4);
    expect(approach(2, 2.5, 1)).toBe(2.5);
  });

  it('measures headings from positive z towards positive x', () => {
    expect(headingOf(0, 1)).toBeCloseTo(0);
    expect(headingOf(1, 0)).toBeCloseTo(Math.PI / 2);
  });

  it('draws a smooth line through its numbers', () => {
    expect(smoothLine(4, 1, 3, 9, 0)).toBeCloseTo(1);
    expect(smoothLine(4, 1, 3, 9, 1)).toBeCloseTo(3);
    expect(smoothLine(1, 2, 3, 4, 0.3)).toBeCloseTo(2.3);

    // Two pieces of one line meet without a corner.
    const near = 1e-5;
    const before = (smoothLine(4, 1, 3, 9, 1) - smoothLine(4, 1, 3, 9, 1 - near)) / near;
    const after = (smoothLine(1, 3, 9, 2, near) - smoothLine(1, 3, 9, 2, 0)) / near;
    expect(after).toBeCloseTo(before, 2);
  });
});
