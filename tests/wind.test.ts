import { describe, expect, it } from 'vitest';
import { gustAt } from '../src/wind.ts';

const STEP = 0.05;
const strengths = Array.from({ length: 12000 }, (_, i) => gustAt(i * STEP));

describe('the wind', () => {
  it('is still most of the time, but blows again and again', () => {
    const still = strengths.filter((strength) => strength < 0.1).length / strengths.length;
    expect(still).toBeGreaterThan(0.5);

    let longest = 0;
    let calm = 0;

    for (const strength of strengths) {
      calm = strength > 0.3 ? 0 : calm + STEP;
      longest = Math.max(longest, calm);
    }

    expect(longest).toBeLessThan(75);
  });

  it('rises and fades slowly, without a jump', () => {
    for (let i = 1; i < strengths.length; i++) {
      expect(strengths[i]!).toBeGreaterThanOrEqual(0);
      expect(strengths[i]!).toBeLessThanOrEqual(1);
      expect(Math.abs(strengths[i]! - strengths[i - 1]!)).toBeLessThan(0.05);
    }
  });

  it('is the same at the same time, so grass and sound agree', () => {
    expect(gustAt(123.4)).toBe(gustAt(123.4));
  });
});
