import { describe, expect, it } from 'vitest';
import { PixelMap } from '../../src/render/land/pixelMap.ts';

// A field of 10 metres with two pixels for every metre.
const SIZE = 10;
const PER_METRE = 2;

describe('a pixel map', () => {
  it('visits every pixel once, at its middle', () => {
    const map = new PixelMap(SIZE, PER_METRE);
    const seen = new Set<number>();

    map.everywhere((i, x, z) => {
      seen.add(i);
      expect(i).toBe(
        (Math.floor(z * PER_METRE) * SIZE * PER_METRE + Math.floor(x * PER_METRE)) * 4,
      );
    });

    expect(seen.size).toBe((SIZE * PER_METRE) ** 2);
    expect(map.data.length).toBe(seen.size * 4);
  });

  it('visits all pixels around a place', () => {
    const map = new PixelMap(SIZE, PER_METRE);
    const near = new Set<number>();
    map.around({ x: 4, z: 6 }, 1, 2, (i) => near.add(i));

    map.everywhere((i, x, z) => {
      if (Math.abs(x - 4) <= 1 && Math.abs(z - 6) <= 2) expect(near.has(i)).toBe(true);
      if (Math.abs(x - 4) > 2 || Math.abs(z - 6) > 3) expect(near.has(i)).toBe(false);
    });
  });

  it('stays inside the field at its edges', () => {
    const map = new PixelMap(SIZE, PER_METRE);
    for (const place of [
      { x: 0, z: 0 },
      { x: SIZE, z: SIZE },
    ]) {
      map.around(place, 3, 3, (i, x, z) => {
        expect(i).toBeLessThan(map.data.length);
        expect(Math.min(x, z)).toBeGreaterThan(0);
        expect(Math.max(x, z)).toBeLessThan(SIZE);
      });
    }
  });
});
