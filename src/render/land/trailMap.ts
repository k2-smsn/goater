// THE TRAIL MAP
// A small texture that remembers where bodies have pushed the grass over. It covers a square around
// the shepherd and wraps round at its edges, so walking never has to move the stored values.

import * as THREE from 'three';
import { clamp } from '../../sim/maths.ts';

const CELLS = 96;
export const TRAIL_SIZE = 32;
const CELL = TRAIL_SIZE / CELLS;
const SPRING_BACK = 0.55;
const CLOSES = 2.2;

export class TrailMap {
  readonly texture: THREE.DataTexture;

  private readonly pushX = new Float32Array(CELLS * CELLS);
  private readonly pushZ = new Float32Array(CELLS * CELLS);
  private readonly bytes = new Uint8Array(CELLS * CELLS * 2).fill(128);
  private centreX = 0;
  private centreZ = 0;

  constructor() {
    this.texture = new THREE.DataTexture(
      this.bytes,
      CELLS,
      CELLS,
      THREE.RGFormat,
      THREE.UnsignedByteType,
    );

    this.texture.wrapS = this.texture.wrapT = THREE.RepeatWrapping;
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
  }

  clear(x: number, z: number): void {
    this.pushX.fill(0);
    this.pushZ.fill(0);
    this.centreX = Math.floor(x / CELL);
    this.centreZ = Math.floor(z / CELL);
  }

  // Rows and columns that come into the square from the far side are emptied first.
  follow(x: number, z: number): void {
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    const half = CELLS / 2;

    for (; this.centreX !== cx; this.centreX += Math.sign(cx - this.centreX)) {
      const column = wrap(this.centreX + (cx > this.centreX ? half : -half - 1));
      for (let i = 0; i < CELLS; i++) {
        this.pushX[i * CELLS + column] = this.pushZ[i * CELLS + column] = 0;
      }
    }

    for (; this.centreZ !== cz; this.centreZ += Math.sign(cz - this.centreZ)) {
      const row = wrap(this.centreZ + (cz > this.centreZ ? half : -half - 1)) * CELLS;
      this.pushX.fill(0, row, row + CELLS);
      this.pushZ.fill(0, row, row + CELLS);
    }
  }

  // Pushes the grass away from a body.
  push(x: number, z: number, radius: number, strength: number): void {
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    const reach = Math.ceil(radius / CELL);

    if (
      Math.abs(cx - this.centreX) + reach >= CELLS / 2 ||
      Math.abs(cz - this.centreZ) + reach >= CELLS / 2
    ) {
      return;
    }

    for (let dz = -reach; dz <= reach; dz++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const ox = (cx + dx + 0.5) * CELL - x;
        const oz = (cz + dz + 0.5) * CELL - z;
        const away = Math.hypot(ox, oz);
        if (away > radius) continue;

        const force = strength * (1 - (away / radius) ** 2);
        const i = wrap(cz + dz) * CELLS + wrap(cx + dx);
        if (this.pushX[i]! ** 2 + this.pushZ[i]! ** 2 > force * force) continue;

        this.pushX[i] = (ox / (away + 0.05)) * force;
        this.pushZ[i] = (oz / (away + 0.05)) * force;
      }
    }
  }

  // Lets the grass around a place stand up much sooner, so it closes over somebody who keeps still.
  close(x: number, z: number, radius: number, dt: number): void {
    const keep = Math.exp(-dt * CLOSES);
    const reach = Math.ceil(radius / CELL);
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);

    for (let dz = -reach; dz <= reach; dz++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const i = wrap(cz + dz) * CELLS + wrap(cx + dx);
        this.pushX[i]! *= keep;
        this.pushZ[i]! *= keep;
      }
    }
  }

  // The grass slowly stands up again.
  settle(dt: number): void {
    const keep = Math.exp(-dt * SPRING_BACK);
    for (let i = 0; i < this.pushX.length; i++) {
      this.pushX[i]! *= keep;
      this.pushZ[i]! *= keep;
      this.bytes[i * 2] = 128 + clamp(this.pushX[i]!, -1, 1) * 127;
      this.bytes[i * 2 + 1] = 128 + clamp(this.pushZ[i]!, -1, 1) * 127;
    }

    this.texture.needsUpdate = true;
  }
}

function wrap(cell: number): number {
  return ((cell % CELLS) + CELLS) % CELLS;
}
