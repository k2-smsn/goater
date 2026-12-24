// PATCHES
// Chooses the cells of soft, uneven patches that cover a given share of the field.

import type { Field } from '../field.ts';
import type { Rng } from '../rng.ts';

// Every cell is given a smooth random value. The highest ones become the patches. The scale is about
// how many metres one patch is wide.
export function growPatches(
  field: Field,
  scale: number,
  share: number,
  rng: Rng,
  visit: (x: number, z: number, cell: number) => void,
): void {
  const values = patchValues(field, scale, rng);
  const level = levelForShare(values, share);

  forEachCell(field, (x, z, cell) => {
    if (values[cell]! > level) visit(x, z, cell);
  });
}

// Goes over the middle of every cell.
export function forEachCell(
  field: Field,
  visit: (x: number, z: number, cell: number) => void,
): void {
  for (let z = 0; z < field.size; z++) {
    for (let x = 0; x < field.size; x++) visit(x + 0.5, z + 0.5, z * field.size + x);
  }
}

function patchValues(field: Field, scale: number, rng: Rng): Float32Array {
  const broad = new PatchNoise(rng);
  const fine = new PatchNoise(rng);
  const values = new Float32Array(field.size * field.size);

  for (let z = 0; z < field.size; z++) {
    for (let x = 0; x < field.size; x++) {
      const detail = fine.at((x / scale) * 2.7, (z / scale) * 2.7);
      values[z * field.size + x] = broad.at(x / scale, z / scale) * 0.72 + detail * 0.28;
    }
  }

  return values;
}

// The value that the given share of all cells lies above, so every seed gets about the same amount
// of cover.
function levelForShare(values: Float32Array, share: number): number {
  const sorted = values.slice().sort();
  return sorted[Math.floor(sorted.length * (1 - share))]!;
}

class PatchNoise {
  private readonly values: Float32Array;
  private readonly side = 64;

  constructor(rng: Rng) {
    this.values = Float32Array.from({ length: this.side * this.side }, () => rng.next());
  }

  at(x: number, z: number): number {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = smooth(x - ix);
    const fz = smooth(z - iz);
    const top = this.value(ix, iz) * (1 - fx) + this.value(ix + 1, iz) * fx;
    const bottom = this.value(ix, iz + 1) * (1 - fx) + this.value(ix + 1, iz + 1) * fx;

    return top * (1 - fz) + bottom * fz;
  }

  private value(ix: number, iz: number): number {
    const mask = this.side - 1;
    return this.values[(iz & mask) * this.side + (ix & mask)]!;
  }
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}
