// THE SIGHT MAP
// A one pixel high texture that holds how far can be seen in every direction around the shepherd. Shaders compare
// it with the distance of a point to know whether grass, a rock or an animal is in the way.

import * as THREE from 'three';
import { CONFIG } from '../config.ts';
import { castSightFan, type Field } from '../sim/field.ts';

export const SIGHT_RAYS = 512;
const TURN = Math.PI * 2;

export class SightMap {
  readonly texture: THREE.DataTexture;
  private readonly reach = new Float32Array(SIGHT_RAYS);

  constructor() {
    this.texture = new THREE.DataTexture(this.reach, SIGHT_RAYS, 1, THREE.RedFormat, THREE.FloatType);
    this.texture.minFilter = THREE.NearestFilter;
    this.texture.magFilter = THREE.NearestFilter;
  }

  update(field: Field, x: number, z: number, heading: number, halfAngle: number, range: number): void {
    const near = CONFIG.vision.nearRadius + 0.5;
    castSightFan(field, x, z, CONFIG.light.grassDepth, range, near, heading, halfAngle, this.reach, 1);
    this.texture.needsUpdate = true;
  }

  // Lets an animal throw a shadow in the beam. Its height decides how far the shadow stretches.
  addShadow(x: number, z: number, eyeX: number, eyeZ: number, radius: number): void {
    const dx = x - eyeX;
    const dz = z - eyeZ;
    const away = Math.hypot(dx, dz);
    if (away < radius + 0.6) return;
    const centre = Math.atan2(dx, dz);
    const spread = Math.asin(Math.min(1, radius / away));
    const first = Math.ceil(((centre - spread) / TURN) * SIGHT_RAYS);
    const last = Math.floor(((centre + spread) / TURN) * SIGHT_RAYS);
    for (let i = first; i <= last; i++) {
      const slot = ((i % SIGHT_RAYS) + SIGHT_RAYS) % SIGHT_RAYS;
      this.reach[slot] = Math.min(this.reach[slot]!, away + radius * 0.5);
    }
  }
}
