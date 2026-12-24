// THE SIGHT MAP
// Hands the sight fan to the graphics card. Shaders look up a direction and a distance in it to
// know how much of the flashlight gets there, and whether the eyes do.

import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import type { Field } from '../../sim/field.ts';
import { RAYS, ROWS, SightFan } from './sightFan.ts';

export class SightMap {
  readonly texture: THREE.DataTexture;

  private readonly fan = new SightFan();

  constructor() {
    this.texture = new THREE.DataTexture(
      this.fan.cells,
      RAYS,
      ROWS,
      THREE.RGBAFormat,
      THREE.UnsignedByteType,
    );

    this.texture.wrapS = THREE.RepeatWrapping;
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
  }

  update(
    field: Field,
    x: number,
    z: number,
    heading: number,
    halfAngle: number,
    range: number,
  ): void {
    this.fan.trace(field, x, z, heading, halfAngle, range, CONFIG.vision.nearRadius + 0.5);
  }

  addShadow(x: number, z: number, eyeX: number, eyeZ: number, radius: number): void {
    this.fan.addAnimal(x - eyeX, z - eyeZ, radius);
  }

  // Has to be called after the last shadow and before the picture is drawn.
  finish(): void {
    this.fan.finish();
    this.texture.needsUpdate = true;
  }
}
