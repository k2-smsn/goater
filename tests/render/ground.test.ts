import { describe, expect, it } from 'vitest';
import { createDetailTile } from '../../src/render/land/detailTile.ts';
import { NoiseTiles } from '../../src/render/land/noiseTiles.ts';
import { createWearMap } from '../../src/render/land/wearMap.ts';
import { MUD } from '../../src/sim/field.ts';
import { createLayout } from '../../src/sim/layout/layout.ts';

const { field, base } = createLayout(4, 1);
const map = createWearMap(field, base, new NoiseTiles());
const { data, width } = map.image as unknown as { data: Uint8Array; width: number };
const perMetre = width / field.size;
const SOIL = 0;
const LEAVES = 1;
const STONES = 2;
const WATER = 3;

// How much of something lies at a place, from 0 to 1.
function lies(what: number, x: number, z: number): number {
  return data[(Math.floor(z * perMetre) * width + Math.floor(x * perMetre)) * 4 + what]! / 255;
}

function share(what: number): number {
  let sum = 0;
  for (let i = what; i < data.length; i += 4) sum += data[i]! / 255;
  return sum / (data.length / 4);
}

describe('what lies on the ground', () => {
  it('is worn in front of the ramp and grown over in most of the field', () => {
    const { pen } = base;
    expect(lies(SOIL, pen.x, pen.z + pen.halfDepth + 3.5)).toBeGreaterThan(0.8);
    expect(share(SOIL)).toBeLessThan(0.3);
  });

  it('has dead leaves under every tree and stones beside every rock', () => {
    for (const o of field.obstacles) {
      if (o.x < 3 || o.z < 3 || o.x > field.size - 3 || o.z > field.size - 3) continue;
      if (o.kind === 'tree') expect(lies(LEAVES, o.x + o.scale, o.z)).toBeGreaterThan(0.8);
      if (o.kind === 'rock') expect(lies(STONES, o.x + o.r + 0.2, o.z)).toBeGreaterThan(0.6);
    }

    expect(share(LEAVES)).toBeLessThan(0.35);
  });

  it('has water only inside patches of mud', () => {
    let pools = 0;
    for (let z = 0.5; z < field.size; z++) {
      for (let x = 0.5; x < field.size; x++) {
        if (lies(WATER, x, z) < 0.1) continue;
        pools++;
        expect(field.terrainAt(x, z)).toBe(MUD);
      }
    }

    expect(pools).toBeGreaterThan(0);
  });

  it('repeats without a seam', () => {
    const tile = createDetailTile().image as unknown as { data: Uint8Array; width: number };
    const row = (a: number, b: number, channel: number) => {
      let sum = 0;
      for (let y = 0; y < tile.width; y++) {
        sum += Math.abs(
          tile.data[(y * tile.width + a) * 4 + channel]! -
            tile.data[(y * tile.width + b) * 4 + channel]!,
        );
      }

      return sum / tile.width;
    };

    for (let channel = 0; channel < 4; channel++) {
      expect(row(0, tile.width - 1, channel)).toBeLessThan(row(100, 101, channel) * 2 + 2);
    }
  });
});
