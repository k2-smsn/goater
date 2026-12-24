import { describe, expect, it } from 'vitest';
import { NoiseTiles } from '../../src/render/land/noiseTiles.ts';
import { createTerrainMap } from '../../src/render/land/terrainMap.ts';
import { feetLight } from '../../src/render/light/nightShader.ts';
import { createLayout } from '../../src/sim/layout/layout.ts';

const { field, base } = createLayout(4, 1);
const map = createTerrainMap(field, base, new NoiseTiles());
const { data, width } = map.image as unknown as { data: Uint8Array; width: number };
const perMetre = width / field.size;

// How much of the light reaches the ground at a place, from 0 to 1.
function light(x: number, z: number): number {
  return data[(Math.floor(z * perMetre) * width + Math.floor(x * perMetre)) * 4 + 2]! / 255;
}

function average(places: number[][]): number {
  return places.reduce((sum, [x, z]) => sum + light(x!, z!), 0) / places.length;
}

const { pen } = base;
const inBarn = (x: number, z: number) =>
  Math.abs(x - pen.x) < pen.halfWidth + 1 && Math.abs(z - pen.z) < pen.halfDepth + 1;
const inside = (x: number, z: number) => x > 8 && z > 8 && x < field.size - 8 && z < field.size - 8;
const solid = field.obstacles.filter((o) => o.kind !== 'post');

describe('shade on the ground', () => {
  it('leaves most of the field in the moonlight', () => {
    let open = 0;
    let all = 0;

    for (let z = 0.5; z < field.size; z++) {
      for (let x = 0.5; x < field.size; x++) {
        all++;
        if (light(x, z) > 0.8) open++;
      }
    }

    expect(open / all).toBeGreaterThan(0.6);
  });

  it('is clearly there under every tree', () => {
    for (const tree of solid.filter((o) => o.kind === 'tree')) {
      const around = Array.from({ length: 12 }, (_, i) => [
        tree.x + Math.sin(i / 1.91) * tree.scale,
        tree.z + Math.cos(i / 1.91) * tree.scale,
      ]);

      const onField = around.filter(
        ([x, z]) => x! > 0 && z! > 0 && x! < field.size && z! < field.size,
      );
      expect(average(onField)).toBeLessThan(0.8);
    }
  });

  it('is darkest at the foot of rocks and trunks', () => {
    for (const o of solid.filter((o) => inside(o.x, o.z))) {
      expect(light(o.x, o.z)).toBeLessThan(0.4);
    }
  });

  it('is wide along the walls the moon comes over and narrow along the others', () => {
    const along = Array.from({ length: 60 }, (_, i) => 20 + i);
    const moonSide = average(along.map((z) => [2.5, z]));
    const farSide = average(along.map((z) => [field.size - 2.5, z]));

    expect(moonSide).toBeLessThan(0.8);
    expect(farSide).toBeGreaterThan(moonSide + 0.1);
    expect(average(along.map((z) => [field.size - 0.8, z]))).toBeLessThan(0.8);
  });

  it('is only almost black below the barn and right at things that stand there', () => {
    expect(light(pen.x, pen.z)).toBeLessThan(0.15);
    for (let z = 0.5; z < field.size; z += 0.5) {
      for (let x = 0.5; x < field.size; x += 0.5) {
        if (inBarn(x, z) || solid.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + 1)) continue;
        expect(light(x, z)).toBeGreaterThan(0.1);
      }
    }
  });
});

describe('the ground at the feet', () => {
  it('gets less moonlight beside the lantern than out on the field', () => {
    expect(feetLight(3)).toBeLessThan(feetLight(30));
    expect(feetLight(3)).toBeGreaterThan(0.1);
    expect(feetLight(30)).toBeLessThan(0.5);
  });
});
