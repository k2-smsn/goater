// MAPS IN PIXELS
// A pixel map is a picture of the whole field seen from above, with four values from 0 to 255 for
// every pixel. The ground and the grass read such pictures in their shaders.

import * as THREE from 'three';
import type { Spot } from '../../sim/types.ts';

// Gets the number of the first value of a pixel, and the middle of that pixel in metres.
type Visit = (i: number, x: number, z: number) => void;

export class PixelMap {
  readonly data: Uint8Array<ArrayBuffer>;

  private readonly side: number;
  private readonly perMetre: number;

  // The size of the field is in metres.
  constructor(size: number, perMetre: number) {
    this.side = size * perMetre;
    this.perMetre = perMetre;
    this.data = new Uint8Array(this.side * this.side * 4);
  }

  everywhere(visit: Visit): void {
    this.visit(0, this.side - 1, 0, this.side - 1, visit);
  }

  // Goes over all pixels that are no further from a place than this, along x and along z.
  around({ x, z }: Spot, reachX: number, reachZ: number, visit: Visit): void {
    const { side, perMetre } = this;

    this.visit(
      Math.max(0, Math.floor((x - reachX) * perMetre)),
      Math.min(side - 1, Math.ceil((x + reachX) * perMetre)),
      Math.max(0, Math.floor((z - reachZ) * perMetre)),
      Math.min(side - 1, Math.ceil((z + reachZ) * perMetre)),
      visit,
    );
  }

  private visit(left: number, right: number, top: number, bottom: number, visit: Visit): void {
    const { side, perMetre } = this;
    for (let pz = top; pz <= bottom; pz++) {
      for (let px = left; px <= right; px++) {
        visit((pz * side + px) * 4, (px + 0.5) / perMetre, (pz + 0.5) / perMetre);
      }
    }
  }

  createTexture(): THREE.DataTexture {
    const texture = createTexture(this.data, this.side);
    texture.minFilter = texture.magFilter = THREE.LinearFilter;

    return texture;
  }
}

// A picture that repeats without an end. Smaller copies of it keep fine patterns from shimmering,
// and are much faster to read.
export function createTile(data: Uint8Array<ArrayBuffer>, side: number): THREE.DataTexture {
  const texture = createTexture(data, side);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;

  return texture;
}

function createTexture(data: Uint8Array<ArrayBuffer>, side: number): THREE.DataTexture {
  const texture = new THREE.DataTexture(data, side, side, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.needsUpdate = true;

  return texture;
}
