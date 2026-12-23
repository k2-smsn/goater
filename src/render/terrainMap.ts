// THE TERRAIN MAP
// One texture for the whole field. Red is how tall the grass is, green is mud, blue is moonlight that reaches the
// ground past trees and rocks, and alpha is a slow variation in colour. The ground and the grass both read it.

import * as THREE from 'three';
import { MUD, TALL, type Field, type Obstacle } from '../sim/field.ts';
import type { Base } from '../sim/layout.ts';
import { clamp, smoothstep } from '../sim/maths.ts';
import { Rng } from '../sim/rng.ts';

const DETAIL = 3;
// Around every patch of tall grass, the grass gets lower and thinner instead of stopping at a line. This is how much of it
// the map shows out there. It hides nobody.
const FRINGE = 0.3;
// Shadows fall away from the moon, in the direction the shader has it.
export const SHADOW_X = 0.75;
export const SHADOW_Z = 0.66;

// SHADE THAT NEVER MOVES
// How much of the light each kind of shade takes, from 0 to 1. Shade from different things adds up.
const UNDER_CROWN = 0.4;
const CROWN_SHADOW = 0.45;
const AT_FOOT = 0.5;
// The bamboo and the trees behind the wall keep the moon out on the two sides it comes from. The other two sides only
// lose some of the sky. The reach is in metres and changes along the wall.
const MOON_SIDE = { amount: 0.58, reach: 6.5 };
const FAR_SIDE = { amount: 0.4, reach: 2.6 };

export function createTerrainMap(field: Field, base: Base, noise: NoiseTiles): THREE.DataTexture {
  const side = field.size * DETAIL;
  const data = new Uint8Array(side * side * 4);
  const tall = blurredCells(field, TALL);
  const mud = blurredCells(field, MUD);
  const around = widened(tall, field.size);
  for (let pz = 0; pz < side; pz++) {
    for (let px = 0; px < side; px++) {
      const x = (px + 0.5) / DETAIL;
      const z = (pz + 0.5) / DETAIL;
      // A little wobble hides the square cells behind the patches.
      const wx = x + (noise.at(x * 0.31, z * 0.31, 0) - 0.5) * 1.1;
      const wz = z + (noise.at(x * 0.31, z * 0.31, 1) - 0.5) * 1.1;
      const i = (pz * side + px) * 4;
      const fringe = FRINGE * smoothstep(0.02, 0.5, sampleCells(around, field.size, wx, wz));
      data[i] = 255 * Math.max(fringe, smoothstep(0.28, 0.62, sampleCells(tall, field.size, wx, wz)));
      data[i + 1] = 255 * smoothstep(0.25, 0.7, sampleCells(mud, field.size, wx, wz));
      data[i + 2] = 255;
      data[i + 3] = 255 * noise.at(x * 0.045, z * 0.045, 2);
    }
  }
  for (const obstacle of field.obstacles) {
    if (obstacle.kind === 'post') continue;
    castMoonShadow(data, side, obstacle);
    clearGrass(data, side, obstacle);
  }
  shadeAlongWalls(data, side, noise);
  for (const obstacle of field.obstacles) {
    if (obstacle.kind !== 'post') shadeAround(data, side, obstacle, noise);
  }
  castBarnShadow(data, side, base);
  const texture = new THREE.DataTexture(data, side, side, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function blurredCells(field: Field, terrain: number): Float32Array {
  const { size } = field;
  const out = new Float32Array(size * size);
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) out[z * size + x] = field.terrain[z * size + x] === terrain ? 1 : 0;
  }
  return out;
}

// The average of every cell and its eight neighbours.
function widened(cells: Float32Array, size: number): Float32Array {
  return cells.map((_, i) => {
    const x = i % size;
    const z = Math.floor(i / size);
    let sum = 0;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) sum += cells[clamp(z + dz, 0, size - 1) * size + clamp(x + dx, 0, size - 1)]!;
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

function castMoonShadow(data: Uint8Array, side: number, o: Obstacle): void {
  const length = shadowLength(o);
  const width = o.kind === 'tree' ? o.r * 0.9 : o.r;
  const steps = Math.max(1, Math.ceil(length * 1.5));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = o.x + SHADOW_X * length * t;
    const z = o.z + SHADOW_Z * length * t;
    darken(data, side, x, z, width * (1 - t * 0.35) + 0.25, 0.62 * (1 - t * 0.45));
  }
}

// It is darkest right at the foot of a rock or a trunk. Under a crown lies a wide shade with lighter spots, where the
// moon comes through the leaves, and the crown throws a second one beside it.
function shadeAround(data: Uint8Array, side: number, o: Obstacle, noise: NoiseTiles): void {
  if (o.kind === 'tree') {
    const away = 2.4 * o.scale;
    shade(data, side, o.x, o.z, 0.6 * o.scale, 2.7 * o.scale, UNDER_CROWN, noise);
    shade(data, side, o.x + SHADOW_X * away, o.z + SHADOW_Z * away, 1.2 * o.scale, 2.9 * o.scale, CROWN_SHADOW, noise);
  }
  shade(data, side, o.x, o.z, o.r * 0.9, o.r + 0.6, AT_FOOT);
}

function shadeAlongWalls(data: Uint8Array, side: number, noise: NoiseTiles): void {
  const size = side / DETAIL;
  const widest = MOON_SIDE.reach * 1.3;
  for (let pz = 0; pz < side; pz++) {
    for (let px = 0; px < side; px++) {
      const x = (px + 0.5) / DETAIL;
      const z = (pz + 0.5) / DETAIL;
      if (Math.min(x, z, size - x, size - z) > widest) continue;
      const uneven = 0.4 + 0.9 * noise.at(x * 0.05, z * 0.05, 1);
      const moonSide = MOON_SIDE.amount * (1 - smoothstep(0.3, MOON_SIDE.reach * uneven, Math.min(x, z)));
      const farSide = FAR_SIDE.amount * (1 - smoothstep(0.3, FAR_SIDE.reach * uneven, Math.min(size - x, size - z)));
      data[(pz * side + px) * 4 + 2]! *= 1 - Math.max(moonSide, farSide);
    }
  }
}

// Takes a share of the light that is there, so shades that overlap get darker together. Noise makes spots in it.
function shade(data: Uint8Array, side: number, x: number, z: number, full: number, reach: number, amount: number, noise?: NoiseTiles): void {
  const x0 = Math.max(0, Math.floor((x - reach) * DETAIL));
  const x1 = Math.min(side - 1, Math.ceil((x + reach) * DETAIL));
  const z0 = Math.max(0, Math.floor((z - reach) * DETAIL));
  const z1 = Math.min(side - 1, Math.ceil((z + reach) * DETAIL));
  for (let pz = z0; pz <= z1; pz++) {
    for (let px = x0; px <= x1; px++) {
      const atX = (px + 0.5) / DETAIL;
      const atZ = (pz + 0.5) / DETAIL;
      const spots = noise === undefined ? 1 : 0.35 + 0.65 * smoothstep(0.3, 0.6, noise.at(atX * 0.09, atZ * 0.09, 0));
      data[(pz * side + px) * 4 + 2]! *= 1 - amount * spots * (1 - smoothstep(full, reach, Math.hypot(atX - x, atZ - z)));
    }
  }
}

// No grass grows through rocks and tree trunks.
function clearGrass(data: Uint8Array, side: number, o: Obstacle): void {
  const reach = o.r * 0.95;
  for (let pz = Math.floor((o.z - reach) * DETAIL); pz <= (o.z + reach) * DETAIL; pz++) {
    for (let px = Math.floor((o.x - reach) * DETAIL); px <= (o.x + reach) * DETAIL; px++) {
      if (px < 0 || pz < 0 || px >= side || pz >= side) continue;
      if (Math.hypot((px + 0.5) / DETAIL - o.x, (pz + 0.5) / DETAIL - o.z) < reach) data[(pz * side + px) * 4] = 0;
    }
  }
}

function shadowLength(o: Obstacle): number {
  return o.kind === 'tree' ? 4.2 * o.scale : o.r * 0.9;
}

// Under the raised floor it is almost black, and the roof throws a wide shadow beside the barn.
function castBarnShadow(data: Uint8Array, side: number, { pen }: Base): void {
  darkenBox(data, side, pen.x, pen.z, pen.halfWidth, pen.halfDepth, 0.35, 0.88);
  const length = 2.2;
  darkenBox(data, side, pen.x + SHADOW_X * length, pen.z + SHADOW_Z * length, pen.halfWidth + 0.5, pen.halfDepth + 0.5, 0.45, 0.62);
}

function darkenBox(data: Uint8Array, side: number, x: number, z: number, halfWidth: number, halfDepth: number, soft: number, amount: number): void {
  for (let pz = Math.floor((z - halfDepth - soft) * DETAIL); pz <= (z + halfDepth + soft) * DETAIL; pz++) {
    for (let px = Math.floor((x - halfWidth - soft) * DETAIL); px <= (x + halfWidth + soft) * DETAIL; px++) {
      if (px < 0 || pz < 0 || px >= side || pz >= side) continue;
      const outside = Math.max(Math.abs((px + 0.5) / DETAIL - x) - halfWidth, Math.abs((pz + 0.5) / DETAIL - z) - halfDepth);
      const light = 255 * (1 - amount * (1 - smoothstep(-soft, soft, outside)));
      const i = (pz * side + px) * 4 + 2;
      if (light < data[i]!) data[i] = light;
    }
  }
}

function darken(data: Uint8Array, side: number, x: number, z: number, radius: number, amount: number): void {
  const reach = radius + 0.4;
  const x0 = Math.max(0, Math.floor((x - reach) * DETAIL));
  const x1 = Math.min(side - 1, Math.ceil((x + reach) * DETAIL));
  const z0 = Math.max(0, Math.floor((z - reach) * DETAIL));
  const z1 = Math.min(side - 1, Math.ceil((z + reach) * DETAIL));
  for (let pz = z0; pz <= z1; pz++) {
    for (let px = x0; px <= x1; px++) {
      const away = Math.hypot((px + 0.5) / DETAIL - x, (pz + 0.5) / DETAIL - z);
      const light = 255 * (1 - amount * (1 - smoothstep(radius * 0.5, reach, away)));
      const i = (pz * side + px) * 4 + 2;
      if (light < data[i]!) data[i] = light;
    }
  }
}

// TILING NOISE
// Soft random values that repeat without a seam. The same tiles are used on the processor and in shaders.
export class NoiseTiles {
  readonly size = 128;
  readonly values: Uint8Array<ArrayBuffer>;
  readonly texture: THREE.DataTexture;

  constructor(seed = 7) {
    const rng = new Rng(seed);
    const { size } = this;
    this.values = new Uint8Array(size * size * 4);
    for (let channel = 0; channel < 4; channel++) this.fillChannel(channel, rng);
    this.texture = new THREE.DataTexture(this.values, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.texture.wrapS = this.texture.wrapT = THREE.RepeatWrapping;
    this.texture.magFilter = THREE.LinearFilter;
    // Smaller copies of the texture keep fine noise from shimmering, and are much faster to read.
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.generateMipmaps = true;
    this.texture.needsUpdate = true;
  }

  private fillChannel(channel: number, rng: Rng): void {
    const { size } = this;
    const sum = new Float32Array(size * size);
    const octaves = channel === 3 ? [32, 64] : [6, 12, 24, 48];
    let weight = 1;
    for (const cells of octaves) {
      const grid = Float32Array.from({ length: cells * cells }, () => rng.next());
      for (let z = 0; z < size; z++) {
        for (let x = 0; x < size; x++) {
          sum[z * size + x]! += weight * gridValue(grid, cells, (x / size) * cells, (z / size) * cells);
        }
      }
      weight *= 0.5;
    }
    let min = Infinity;
    let max = -Infinity;
    for (const value of sum) {
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
    for (let i = 0; i < sum.length; i++) this.values[i * 4 + channel] = ((sum[i]! - min) / (max - min)) * 255;
  }

  // Takes a place in tiles, so 1 is one full repeat.
  at(u: number, v: number, channel: number): number {
    const mask = this.size - 1;
    const x = u * this.size;
    const z = v * this.size;
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const value = (cx: number, cz: number) => this.values[((cz & mask) * this.size + (cx & mask)) * 4 + channel]! / 255;
    const top = value(ix, iz) * (1 - (x - ix)) + value(ix + 1, iz) * (x - ix);
    const bottom = value(ix, iz + 1) * (1 - (x - ix)) + value(ix + 1, iz + 1) * (x - ix);
    return top * (1 - (z - iz)) + bottom * (z - iz);
  }
}

function gridValue(grid: Float32Array, cells: number, x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const value = (cx: number, cz: number) => grid[(cz % cells) * cells + (cx % cells)]!;
  const top = value(ix, iz) * (1 - sx) + value(ix + 1, iz) * sx;
  const bottom = value(ix, iz + 1) * (1 - sx) + value(ix + 1, iz + 1) * sx;
  return top * (1 - sz) + bottom * sz;
}
