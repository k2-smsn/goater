import { describe, expect, it } from 'vitest';
import { TRAIL_SIZE, TrailMap } from '../../src/render/land/trailMap.ts';

const FRAME = 1 / 60;

// How far the grass beside a place is pushed over, from 0 to 1.
function pushedAt(trail: TrailMap, x: number, z: number): number {
  const { data, width } = trail.texture.image as { data: Uint8Array; width: number };
  const cell = (value: number) => Math.floor((value / TRAIL_SIZE) * width) % width;
  const i = (cell(z) * width + cell(x)) * 2;

  return Math.hypot(data[i]! - 128, data[i + 1]! - 128) / 127;
}

function pathThrough(x: number, z: number): TrailMap {
  const trail = new TrailMap();
  trail.clear(x, z);
  trail.push(x, z, 0.62, 1);
  trail.settle(0);

  return trail;
}

describe('grass that was pushed over', () => {
  it('closes over somebody who keeps still in it within two seconds', () => {
    const trail = pathThrough(20, 20);
    expect(pushedAt(trail, 20.3, 20)).toBeGreaterThan(0.4);

    for (let i = 0; i < 120; i++) {
      trail.close(20, 20, 1, FRAME);
      trail.settle(FRAME);
    }

    expect(pushedAt(trail, 20.3, 20)).toBeLessThan(0.03);
  });

  it('stays a path for longer when nobody hides there', () => {
    const trail = pathThrough(20, 20);
    for (let i = 0; i < 120; i++) trail.settle(FRAME);
    expect(pushedAt(trail, 20.3, 20)).toBeGreaterThan(0.1);
  });
});
