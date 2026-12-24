// THE TERRAIN MAP
// One texture for the whole field. Red is how tall the grass is, green is mud, blue is moonlight
// that reaches the ground past trees and rocks, and alpha is a slow variation in colour. The ground
// and the grass both read it.

import type * as THREE from 'three';
import { type Field, MUD, type Obstacle, TALL, type Terrain } from '../../sim/field.ts';
import type { Base } from '../../sim/layout/base.ts';
import { clamp, smoothstep } from '../../sim/maths.ts';
import type { Spot } from '../../sim/types.ts';
import type { NoiseTiles } from './noiseTiles.ts';
import { PixelMap } from './pixelMap.ts';

const PER_METRE = 3;

// Around every patch of tall grass, the grass gets lower and thinner instead of stopping at a line.
// This is how much of it the map shows out there. It hides nobody.
const FRINGE = 0.3;

// Shadows fall away from the moon, in the direction the shader has it.
export const SHADOW_X = 0.75;
export const SHADOW_Z = 0.66;

// SHADE THAT NEVER MOVES
// How much of the light each kind of shade takes, from 0 to 1. Shade from different things adds up.
const UNDER_CROWN = 0.4;
const CROWN_SHADOW = 0.45;
const AT_FOOT = 0.5;

// The bamboo and the trees behind the wall keep the moon out on the two sides it comes from. The
// other two sides only lose some of the sky. The reach is in metres and changes along the wall.
const MOON_SIDE = { amount: 0.58, reach: 6.5 };
const FAR_SIDE = { amount: 0.4, reach: 2.6 };

export function createTerrainMap(field: Field, base: Base, noise: NoiseTiles): THREE.DataTexture {
  const map = new PixelMap(field.size, PER_METRE);
  const { data } = map;
  const tall = cellsOf(field, TALL);
  const mud = cellsOf(field, MUD);
  const around = widened(tall, field.size);

  map.everywhere((i, x, z) => {
    // A little wobble hides the square cells behind the patches.
    const wx = x + (noise.at(x * 0.31, z * 0.31, 0) - 0.5) * 1.1;
    const wz = z + (noise.at(x * 0.31, z * 0.31, 1) - 0.5) * 1.1;
    const fringe = FRINGE * smoothstep(0.02, 0.5, sampleCells(around, field.size, wx, wz));
    const grass = smoothstep(0.28, 0.62, sampleCells(tall, field.size, wx, wz));

    data[i] = 255 * Math.max(fringe, grass);
    data[i + 1] = 255 * smoothstep(0.25, 0.7, sampleCells(mud, field.size, wx, wz));
    data[i + 2] = 255;
    data[i + 3] = 255 * noise.at(x * 0.045, z * 0.045, 2);
  });

  const obstacles = field.obstacles.filter(({ kind }) => kind !== 'post');
  for (const obstacle of obstacles) {
    castMoonShadow(map, obstacle);
    clearGrass(map, obstacle);
  }

  shadeAlongWalls(map, field.size, noise);
  for (const obstacle of obstacles) shadeAround(map, obstacle, noise);
  castBarnShadow(map, base);

  return map.createTexture();
}

// 1 where the field has this terrain, and 0 everywhere else.
function cellsOf(field: Field, terrain: Terrain): Float32Array {
  return Float32Array.from(field.terrain, (cell) => (cell === terrain ? 1 : 0));
}

// The average of every cell and its eight neighbours.
function widened(cells: Float32Array, size: number): Float32Array {
  return cells.map((_, i) => {
    const x = i % size;
    const z = Math.floor(i / size);
    let sum = 0;

    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        sum += cells[clamp(z + dz, 0, size - 1) * size + clamp(x + dx, 0, size - 1)]!;
      }
    }

    return sum / 9;
  });
}

function sampleCells(cells: Float32Array, size: number, x: number, z: number): number {
  const cx = clamp(x - 0.5, 0, size - 1.001);
  const cz = clamp(z - 0.5, 0, size - 1.001);
  const ix = Math.floor(cx);
  const iz = Math.floor(cz);
  const fx = cx - ix;
  const fz = cz - iz;
  const i = iz * size + ix;
  const top = cells[i]! * (1 - fx) + cells[i + 1]! * fx;
  const bottom = cells[i + size]! * (1 - fx) + cells[i + size + 1]! * fx;

  return top * (1 - fz) + bottom * fz;
}

function castMoonShadow(map: PixelMap, o: Obstacle): void {
  const length = shadowLength(o);
  const width = o.kind === 'tree' ? o.r * 0.9 : o.r;
  const steps = Math.max(1, Math.ceil(length * 1.5));

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const at = { x: o.x + SHADOW_X * length * t, z: o.z + SHADOW_Z * length * t };
    darken(map, at, width * (1 - t * 0.35) + 0.25, 0.62 * (1 - t * 0.45));
  }
}

// It is darkest right at the foot of a rock or a trunk. Under a crown lies a wide shade with
// lighter spots, where the moon comes through the leaves, and the crown throws a second one beside
// it.
function shadeAround(map: PixelMap, o: Obstacle, noise: NoiseTiles): void {
  if (o.kind === 'tree') {
    const away = 2.4 * o.scale;
    const beside = { x: o.x + SHADOW_X * away, z: o.z + SHADOW_Z * away };
    const under = { full: 0.6 * o.scale, reach: 2.7 * o.scale, amount: UNDER_CROWN };
    const shadow = { full: 1.2 * o.scale, reach: 2.9 * o.scale, amount: CROWN_SHADOW };

    shade(map, o, under, noise);
    shade(map, beside, shadow, noise);
  }

  shade(map, o, { full: o.r * 0.9, reach: o.r + 0.6, amount: AT_FOOT });
}

function shadeAlongWalls(map: PixelMap, size: number, noise: NoiseTiles): void {
  const widest = MOON_SIDE.reach * 1.3;
  map.everywhere((i, x, z) => {
    if (Math.min(x, z, size - x, size - z) > widest) return;

    const uneven = 0.4 + 0.9 * noise.at(x * 0.05, z * 0.05, 1);
    const taken = (side: { amount: number; reach: number }, away: number) =>
      side.amount * (1 - smoothstep(0.3, side.reach * uneven, away));
    const moonSide = taken(MOON_SIDE, Math.min(x, z));
    const farSide = taken(FAR_SIDE, Math.min(size - x, size - z));

    map.data[i + 2]! *= 1 - Math.max(moonSide, farSide);
  });
}

// A round shade. It takes the whole amount of light up to one distance from its middle, and nothing
// any more from the reach on.
interface Shade {
  full: number;
  reach: number;
  amount: number;
}

// Takes a share of the light that is there, so shades that overlap get darker together. Noise makes
// spots in it.
function shade(map: PixelMap, at: Spot, { full, reach, amount }: Shade, noise?: NoiseTiles): void {
  map.around(at, reach, reach, (i, x, z) => {
    const spots = noise ? 0.35 + 0.65 * smoothstep(0.3, 0.6, noise.at(x * 0.09, z * 0.09, 0)) : 1;
    const away = Math.hypot(x - at.x, z - at.z);
    map.data[i + 2]! *= 1 - amount * spots * (1 - smoothstep(full, reach, away));
  });
}

// No grass grows through rocks and tree trunks.
function clearGrass(map: PixelMap, o: Obstacle): void {
  const reach = o.r * 0.95;
  map.around(o, reach, reach, (i, x, z) => {
    if (Math.hypot(x - o.x, z - o.z) < reach) map.data[i] = 0;
  });
}

function shadowLength(o: Obstacle): number {
  return o.kind === 'tree' ? 4.2 * o.scale : o.r * 0.9;
}

// Under the raised floor it is almost black, and the roof throws a wide shadow beside the barn.
function castBarnShadow(map: PixelMap, { pen }: Base): void {
  const length = 2.2;
  const roof = {
    x: pen.x + SHADOW_X * length,
    z: pen.z + SHADOW_Z * length,
    halfWidth: pen.halfWidth + 0.5,
    halfDepth: pen.halfDepth + 0.5,
  };

  darkenBox(map, pen, 0.35, 0.88);
  darkenBox(map, roof, 0.45, 0.62);
}

interface Box extends Spot {
  halfWidth: number;
  halfDepth: number;
}

function darkenBox(map: PixelMap, box: Box, soft: number, amount: number): void {
  const { halfWidth, halfDepth } = box;
  map.around(box, halfWidth + soft, halfDepth + soft, (i, x, z) => {
    const outside = Math.max(Math.abs(x - box.x) - halfWidth, Math.abs(z - box.z) - halfDepth);
    keepDarker(map, i, 1 - amount * (1 - smoothstep(-soft, soft, outside)));
  });
}

function darken(map: PixelMap, at: Spot, radius: number, amount: number): void {
  const reach = radius + 0.4;
  map.around(at, reach, reach, (i, x, z) => {
    const away = Math.hypot(x - at.x, z - at.z);
    keepDarker(map, i, 1 - amount * (1 - smoothstep(radius * 0.5, reach, away)));
  });
}

// Shadows that overlap do not add up. The darkest one counts.
function keepDarker({ data }: PixelMap, i: number, light: number): void {
  if (255 * light < data[i + 2]!) data[i + 2] = 255 * light;
}
