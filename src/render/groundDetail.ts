// WHAT LIES ON THE GROUND
// Two textures. The wear map covers the whole field and says where the soil is bare, where dead leaves and stones lie,
// and where water stands in the mud. The detail tile repeats all over the field and holds what those look like up close.

import * as THREE from 'three';
import { MUD, type Field } from '../sim/field.ts';
import type { Base } from '../sim/layout.ts';
import { clamp, lerp, smoothstep } from '../sim/maths.ts';
import { Rng } from '../sim/rng.ts';
import type { NoiseTiles } from './terrainMap.ts';

// WEAR
const PER_METRE = 2;
// Paths start at the foot of the ramp, this far from the wall of the barn.
const RAMP = 2.6;
const PATH_WIDTH = 0.75;
// The paths have faded out this far from the barn, and the worn ground around it ends sooner.
const PATHS_END = 26;
const WORN_AROUND = 1.8;

// Red is bare soil, green is dead leaves, blue is stones and alpha is standing water.
export function createWearMap(field: Field, base: Base, noise: NoiseTiles): THREE.DataTexture {
  const side = field.size * PER_METRE;
  const data = new Uint8Array(side * side * 4);
  const paths = pathsFrom(base);
  for (let pz = 0; pz < side; pz++) {
    for (let px = 0; px < side; px++) {
      const x = (px + 0.5) / PER_METRE;
      const z = (pz + 0.5) / PER_METRE;
      const i = (pz * side + px) * 4;
      const patches = smoothstep(0.62, 0.8, noise.at(x * 0.037, z * 0.037, 1)) * 0.75;
      data[i] = 255 * Math.max(patches, onPath(paths, base, x, z, noise));
      data[i + 1] = 255 * smoothstep(0.7, 0.95, noise.at(x * 0.05, z * 0.05, 0)) * 0.6;
      data[i + 2] = 255 * smoothstep(0.66, 0.85, noise.at(x * 0.041 + 0.3, z * 0.041, 2)) * 0.8;
      data[i + 3] = 255 * inMud(field, x, z) * smoothstep(0.42, 0.62, noise.at(x * 0.11, z * 0.11, 0));
    }
  }
  for (const o of field.obstacles) {
    if (o.kind === 'tree') {
      spread(data, side, 0, o.x, o.z, o.r + 0.3, o.r + 1.4, 0.8);
      spread(data, side, 1, o.x, o.z, 1.6 * o.scale, 3.6 * o.scale, 1);
    }
    if (o.kind === 'rock') {
      spread(data, side, 0, o.x, o.z, o.r, o.r + 0.6, 0.6);
      spread(data, side, 2, o.x, o.z, o.r + 0.3, o.r + 1.5, 1);
    }
  }
  const texture = new THREE.DataTexture(data, side, side, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

type Spot = readonly [number, number];

// Feet and hooves have worn one path from the ramp into the field, which soon splits.
function pathsFrom({ pen }: Base): Spot[][] {
  const x = pen.x;
  const z = pen.z + pen.halfDepth + RAMP;
  const fork: Spot = [x + 1.2, z + 5];
  return [
    [[x, z - 1.5], [x + 0.2, z + 2], fork],
    [fork, [x + 4.5, z + 9], [x + 11, z + 12], [x + 17, z + 17]],
    [fork, [x - 1.5, z + 10], [x - 6, z + 15], [x - 9, z + 22]],
  ];
}

function onPath(paths: Spot[][], { pen }: Base, x: number, z: number, noise: NoiseTiles): number {
  const start = Math.hypot(x - pen.x, z - pen.z - pen.halfDepth);
  const outside = Math.max(Math.abs(x - pen.x) - pen.halfWidth, Math.abs(z - pen.z) - pen.halfDepth);
  // Most of the field has no path, and looking for one there takes the longest.
  if (start >= PATHS_END && outside >= WORN_AROUND) return 0;
  const wx = x + (noise.at(x * 0.05, z * 0.05, 0) - 0.5) * 3;
  const wz = z + (noise.at(x * 0.05, z * 0.05, 1) - 0.5) * 3;
  let gap = Infinity;
  for (const path of paths) {
    for (let i = 0; i + 1 < path.length; i++) gap = Math.min(gap, toLine(wx, wz, path[i]!, path[i + 1]!));
  }
  const path = (1 - smoothstep(PATH_WIDTH * 0.5, PATH_WIDTH * 1.5, gap)) * (1 - smoothstep(8, PATHS_END, start));
  // The ground around the barn is worn as well.
  return Math.max(path, (1 - smoothstep(0.2, WORN_AROUND, outside)) * 0.8);
}

function toLine(x: number, z: number, a: Spot, b: Spot): number {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}

// How deep inside a patch of mud a place is, from 0 to 1.
function inMud(field: Field, x: number, z: number): number {
  let count = 0;
  for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    if (x + dx > 0 && z + dz > 0 && x + dx < field.size && z + dz < field.size && field.terrainAt(x + dx, z + dz) === MUD) count++;
  }
  return count === 5 ? 1 : 0;
}

function spread(data: Uint8Array, side: number, channel: number, x: number, z: number, full: number, reach: number, amount: number): void {
  for (let pz = Math.max(0, Math.floor((z - reach) * PER_METRE)); pz < Math.min(side, (z + reach) * PER_METRE); pz++) {
    for (let px = Math.max(0, Math.floor((x - reach) * PER_METRE)); px < Math.min(side, (x + reach) * PER_METRE); px++) {
      const i = (pz * side + px) * 4 + channel;
      const away = Math.hypot((px + 0.5) / PER_METRE - x, (pz + 0.5) / PER_METRE - z);
      data[i] = Math.max(data[i]!, 255 * amount * (1 - smoothstep(full, reach, away)));
    }
  }
}

// DETAIL
export const TILE_METRES = 4;
const SIDE = 512;

// Red is the grain of the soil and green the mat of short grass, both around one half. Blue is stones and alpha dead
// leaves, which are 0 where none lie. The light on them is painted in, and comes from the same side as the moon.
export function createDetailTile(): THREE.DataTexture {
  const rng = new Rng(77);
  const tile = [new Float32Array(SIDE * SIDE), new Float32Array(SIDE * SIDE), new Float32Array(SIDE * SIDE), new Float32Array(SIDE * SIDE)] as const;
  const [soil, turf, stones, leaves] = tile;
  soil.fill(0.46);
  turf.fill(0.3);
  // Every drawing wraps around the edges of the tile, so it repeats without a seam.
  const at = (x: number, y: number) => (Math.round(y) & (SIDE - 1)) * SIDE + (Math.round(x) & (SIDE - 1));
  for (let i = 0; i < 9000; i++) blot(soil, at, rng.range(0, SIDE), rng.range(0, SIDE), rng.range(1, 6), rng.range(-0.1, 0.1));
  for (let i = 0; i < 130; i++) crack(soil, at, rng);
  for (let i = 0; i < 1500; i++) pebble(soil, at, rng, rng.range(1, 2.4), 0.55);
  for (let i = 0; i < 26000; i++) stroke(turf, at, rng);
  for (let i = 0; i < 230; i++) pebble(stones, at, rng, rng.range(3, 9), 0.6);
  for (let i = 0; i < 330; i++) deadLeaf(leaves, at, rng);
  const data = new Uint8Array(SIDE * SIDE * 4);
  tile.forEach((values, channel) => {
    for (let i = 0; i < values.length; i++) data[i * 4 + channel] = 255 * clamp(values[i]!, 0, 1);
  });
  const texture = new THREE.DataTexture(data, SIDE, SIDE, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

type At = (x: number, y: number) => number;

function blot(out: Float32Array, at: At, x: number, y: number, radius: number, amount: number): void {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const away = Math.hypot(dx, dy) / radius;
      if (away < 1) out[at(x + dx, y + dy)]! += amount * (1 - away * away);
    }
  }
}

function crack(out: Float32Array, at: At, rng: Rng): void {
  let x = rng.range(0, SIDE);
  let y = rng.range(0, SIDE);
  let way = rng.range(0, Math.PI * 2);
  for (let i = 0; i < rng.range(20, 60); i++) {
    out[at(x, y)] = 0.2;
    out[at(x + 1, y + 1)]! += 0.05;
    way += rng.range(-0.5, 0.5);
    x += Math.cos(way);
    y += Math.sin(way);
  }
}

// One blade that lies in the mat, dark at its root and lighter at its tip.
function stroke(out: Float32Array, at: At, rng: Rng): void {
  const x = rng.range(0, SIDE);
  const y = rng.range(0, SIDE);
  const way = rng.range(0, Math.PI * 2);
  const long = rng.range(5, 13);
  const tone = rng.range(0.35, 0.78);
  const bend = rng.range(-0.07, 0.07);
  for (let i = 0; i < long; i++) out[at(x + Math.cos(way + bend * i) * i, y + Math.sin(way + bend * i) * i)] = lerp(0.25, tone, i / long);
}

function pebble(out: Float32Array, at: At, rng: Rng, radius: number, tone: number): void {
  const x = rng.range(0, SIDE);
  const y = rng.range(0, SIDE);
  const turn = rng.range(0, Math.PI);
  const flat = rng.range(0.6, 1);
  const own = tone * rng.range(0.7, 1.2);
  const corner = rng.range(2, 5);
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  for (let dy = -radius - 2; dy <= radius + 2; dy++) {
    for (let dx = -radius - 2; dx <= radius + 2; dx++) {
      const u = (dx * cos + dy * sin) / radius;
      const v = (dy * cos - dx * sin) / (radius * flat);
      const away = Math.hypot(u, v) * (1 + 0.1 * Math.sin(Math.atan2(v, u) * corner + turn * 9));
      if (away < 1) out[at(x + dx, y + dy)] = clamp(own * (1 - ((dx * 0.7 + dy * 0.62) / radius) * 0.65) * (1 - away ** 4 * 0.45), 0.14, 1);
    }
  }
}

function deadLeaf(out: Float32Array, at: At, rng: Rng): void {
  const x = rng.range(0, SIDE);
  const y = rng.range(0, SIDE);
  const turn = rng.range(0, Math.PI * 2);
  const long = rng.range(6, 12);
  const wide = long * rng.range(0.26, 0.42);
  const tone = rng.range(0.4, 0.95);
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  for (let dy = -long; dy <= long; dy++) {
    for (let dx = -long; dx <= long; dx++) {
      const u = (dx * cos + dy * sin) / long;
      const v = (dy * cos - dx * sin) / wide;
      const edge = (1 - u * u) ** 0.8;
      if (Math.abs(u) >= 1 || Math.abs(v) > edge) continue;
      // The two halves of a leaf face different ways, with the rib between them.
      const half = Math.abs(v) < 0.12 ? 0.75 : v > 0 ? 1 : 0.72;
      out[at(x + dx, y + dy)] = clamp(tone * half, 0.14, 1);
    }
  }
}
