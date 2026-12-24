// THE DETAIL TILE
// Repeats all over the field and holds what the ground looks like up close: soil, short grass,
// stones and dead leaves.

import type * as THREE from 'three';
import { clamp, lerp } from '../../sim/maths.ts';
import { Rng } from '../../sim/rng.ts';
import { createTile } from './pixelMap.ts';

export const TILE_METRES = 4;
const SIDE = 512;

// Red is the grain of the soil and green the mat of short grass, both around one half. Blue is
// stones and alpha dead leaves, which are 0 where none lie. The light on them is painted in, and
// comes from the same side as the moon.
export function createDetailTile(): THREE.DataTexture {
  const rng = new Rng(77);
  const soil = new Float32Array(SIDE * SIDE).fill(0.46);
  const turf = new Float32Array(SIDE * SIDE).fill(0.3);
  const stones = new Float32Array(SIDE * SIDE);
  const leaves = new Float32Array(SIDE * SIDE);

  // Every drawing wraps around the edges of the tile, so it repeats without a seam.
  const at = (x: number, y: number) =>
    (Math.round(y) & (SIDE - 1)) * SIDE + (Math.round(x) & (SIDE - 1));

  for (let i = 0; i < 9000; i++) blot(soil, at, rng);
  for (let i = 0; i < 130; i++) crack(soil, at, rng);
  for (let i = 0; i < 1500; i++) pebble(soil, at, rng, rng.range(1, 2.4), 0.55);
  for (let i = 0; i < 26000; i++) blade(turf, at, rng);
  for (let i = 0; i < 230; i++) pebble(stones, at, rng, rng.range(3, 9), 0.6);
  for (let i = 0; i < 330; i++) deadLeaf(leaves, at, rng);

  const data = new Uint8Array(SIDE * SIDE * 4);

  [soil, turf, stones, leaves].forEach((values, channel) => {
    for (let i = 0; i < values.length; i++) data[i * 4 + channel] = 255 * clamp(values[i]!, 0, 1);
  });

  const texture = createTile(data, SIDE);
  texture.anisotropy = 4;

  return texture;
}

type At = (x: number, y: number) => number;

// A soft patch of soil that is a little lighter or darker.
function blot(out: Float32Array, at: At, rng: Rng): void {
  const x = rng.range(0, SIDE);
  const y = rng.range(0, SIDE);
  const radius = rng.range(1, 6);
  const amount = rng.range(-0.1, 0.1);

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
function blade(out: Float32Array, at: At, rng: Rng): void {
  const x = rng.range(0, SIDE);
  const y = rng.range(0, SIDE);
  const way = rng.range(0, Math.PI * 2);
  const long = rng.range(5, 13);
  const tone = rng.range(0.35, 0.78);
  const bend = rng.range(-0.07, 0.07);

  for (let i = 0; i < long; i++) {
    const heading = way + bend * i;
    out[at(x + Math.cos(heading) * i, y + Math.sin(heading) * i)] = lerp(0.25, tone, i / long);
  }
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

      if (away >= 1) continue;

      const light = 1 - ((dx * 0.7 + dy * 0.62) / radius) * 0.65;
      out[at(x + dx, y + dy)] = clamp(own * light * (1 - away ** 4 * 0.45), 0.14, 1);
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
