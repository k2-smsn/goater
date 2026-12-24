// THE WEAR MAP
// Covers the whole field and says where the soil is bare, where dead leaves and stones lie, and
// where water stands in the mud.

import type * as THREE from 'three';
import { type Field, MUD } from '../../sim/field.ts';
import type { Base } from '../../sim/layout/base.ts';
import { pathGap, pathsFrom } from '../../sim/layout/paths.ts';
import { smoothstep } from '../../sim/maths.ts';
import type { Spot } from '../../sim/types.ts';
import type { NoiseTiles } from './noiseTiles.ts';
import { PixelMap } from './pixelMap.ts';

const PER_METRE = 2;
const PATH_WIDTH = 0.75;

// The paths have faded out this far from the barn, and the worn ground around it ends sooner.
const PATHS_END = 26;
const WORN_AROUND = 1.8;

// What each of the four values of a pixel stands for.
const SOIL = 0;
const LEAVES = 1;
const STONES = 2;
const WATER = 3;

export function createWearMap(field: Field, base: Base, noise: NoiseTiles): THREE.DataTexture {
  const map = new PixelMap(field.size, PER_METRE);
  const { data } = map;
  const paths = pathsFrom(base);

  map.everywhere((i, x, z) => {
    const patches = smoothstep(0.62, 0.8, noise.at(x * 0.037, z * 0.037, 1)) * 0.75;
    const pools = smoothstep(0.42, 0.62, noise.at(x * 0.11, z * 0.11, 0));

    data[i + SOIL] = 255 * Math.max(patches, onPath(paths, base, x, z, noise));
    data[i + LEAVES] = 255 * smoothstep(0.7, 0.95, noise.at(x * 0.05, z * 0.05, 0)) * 0.6;
    data[i + STONES] = 255 * smoothstep(0.66, 0.85, noise.at(x * 0.041 + 0.3, z * 0.041, 2)) * 0.8;
    data[i + WATER] = 255 * inMud(field, x, z) * pools;
  });

  for (const o of field.obstacles) {
    if (o.kind === 'tree') {
      spread(map, SOIL, o, { full: o.r + 0.3, reach: o.r + 1.4, amount: 0.8 });
      spread(map, LEAVES, o, { full: 1.6 * o.scale, reach: 3.6 * o.scale, amount: 1 });
    }

    if (o.kind === 'rock') {
      spread(map, SOIL, o, { full: o.r, reach: o.r + 0.6, amount: 0.6 });
      spread(map, STONES, o, { full: o.r + 0.3, reach: o.r + 1.5, amount: 1 });
    }
  }

  return map.createTexture();
}

function onPath(paths: Spot[][], { pen }: Base, x: number, z: number, noise: NoiseTiles): number {
  const start = Math.hypot(x - pen.x, z - pen.z - pen.halfDepth);
  const outside = Math.max(
    Math.abs(x - pen.x) - pen.halfWidth,
    Math.abs(z - pen.z) - pen.halfDepth,
  );

  // Most of the field has no path, and looking for one there takes the longest.
  if (start >= PATHS_END && outside >= WORN_AROUND) return 0;

  const wx = x + (noise.at(x * 0.05, z * 0.05, 0) - 0.5) * 3;
  const wz = z + (noise.at(x * 0.05, z * 0.05, 1) - 0.5) * 3;
  const gap = pathGap(paths, wx, wz);
  const path =
    (1 - smoothstep(PATH_WIDTH * 0.5, PATH_WIDTH * 1.5, gap)) *
    (1 - smoothstep(8, PATHS_END, start));

  // The ground around the barn is worn as well.
  return Math.max(path, (1 - smoothstep(0.2, WORN_AROUND, outside)) * 0.8);
}

// How deep inside a patch of mud a place is, from 0 to 1.
function inMud(field: Field, x: number, z: number): number {
  const { size } = field;
  const inside = [
    [0, 0],
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ].every(([dx, dz]) => {
    const [atX, atZ] = [x + dx!, z + dz!];
    if (atX <= 0 || atZ <= 0 || atX >= size || atZ >= size) return false;
    return field.terrainAt(atX, atZ) === MUD;
  });

  return inside ? 1 : 0;
}

// Something that lies around a place. There is the whole amount of it up to one distance, and
// nothing any more from the reach on.
interface Heap {
  full: number;
  reach: number;
  amount: number;
}

function spread(map: PixelMap, kind: number, at: Spot, { full, reach, amount }: Heap): void {
  map.around(at, reach, reach, (i, x, z) => {
    const lies = 255 * amount * (1 - smoothstep(full, reach, Math.hypot(x - at.x, z - at.z)));
    map.data[i + kind] = Math.max(map.data[i + kind]!, lies);
  });
}
