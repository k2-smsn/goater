import { describe, expect, it } from 'vitest';
import { pixelRatio } from '../../src/render/quality.ts';

describe('pixels per point', () => {
  it('keeps to the limit on a full size screen', () => {
    expect(pixelRatio(0.8, 1920, 1080, 1)).toBeCloseTo(0.8);
    expect(pixelRatio(1, 1920, 1080, 2)).toBeCloseTo(1);
  });

  it('is sharper on a phone, up to a limit', () => {
    expect(pixelRatio(0.8, 844, 390, 3)).toBe(1.5);
  });

  it('never goes beyond what the screen can show', () => {
    expect(pixelRatio(2, 800, 600, 1)).toBe(1);
  });

  it('does not grow on a very large screen', () => {
    expect(pixelRatio(1, 3840, 2160, 1)).toBe(1);
  });
});
