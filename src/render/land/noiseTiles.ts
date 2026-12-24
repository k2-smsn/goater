// TILING NOISE
// Soft random values that repeat without a seam. The same tiles are used on the processor and in
// shaders.

import type * as THREE from 'three';
import { Rng } from '../../sim/rng.ts';
import { createTile } from './pixelMap.ts';

export class NoiseTiles {
  readonly size = 128;
  readonly values: Uint8Array<ArrayBuffer>;
  readonly texture: THREE.DataTexture;

  constructor(seed = 7) {
    const rng = new Rng(seed);
    const { size } = this;

    this.values = new Uint8Array(size * size * 4);
    for (let channel = 0; channel < 4; channel++) this.fillChannel(channel, rng);

    this.texture = createTile(this.values, size);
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
          sum[z * size + x]! +=
            weight * gridValue(grid, cells, (x / size) * cells, (z / size) * cells);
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

    for (let i = 0; i < sum.length; i++) {
      this.values[i * 4 + channel] = ((sum[i]! - min) / (max - min)) * 255;
    }
  }

  // Takes a place in tiles, so 1 is one full repeat.
  at(u: number, v: number, channel: number): number {
    const mask = this.size - 1;
    const x = u * this.size;
    const z = v * this.size;
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const value = (cx: number, cz: number) =>
      this.values[((cz & mask) * this.size + (cx & mask)) * 4 + channel]! / 255;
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
