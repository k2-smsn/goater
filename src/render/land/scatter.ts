// MANY COPIES
// Draws many copies of one shape at once. Only the copies that can reach into the picture are sent
// to the graphics card.

import * as THREE from 'three';
import type { Obstacle } from '../../sim/field.ts';

// Things this far outside the picture may still reach into it, because they are wide or lean over.
// Before the picture, tall things reach into it from further away.
const SPARE = 3;
const SPARE_NEAR = 5;

export interface Place {
  x: number;
  z: number;
  turn: number;
  scale: THREE.Vector3;
}

// The ground the picture shows around its middle, in metres to each side, beyond it and before it.
export interface Shown {
  side: number;
  far: number;
  near: number;
}

export function placeOf(o: Obstacle): Place {
  return { x: o.x, z: o.z, turn: o.turn, scale: new THREE.Vector3(o.scale, o.scale, o.scale) };
}

export class Scatter {
  readonly mesh: THREE.InstancedMesh;

  private readonly places: Place[];
  private readonly matrices: THREE.Matrix4[];

  constructor(geometry: THREE.BufferGeometry, places: Place[], material: THREE.Material) {
    const up = new THREE.Vector3(0, 1, 0);
    this.places = places;

    this.matrices = places.map((place) => {
      const turn = new THREE.Quaternion().setFromAxisAngle(up, place.turn);
      return new THREE.Matrix4().compose(new THREE.Vector3(place.x, 0, place.z), turn, place.scale);
    });

    this.mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, places.length));
    this.mesh.frustumCulled = false;
  }

  // Picks the copies around the middle of the picture.
  choose(x: number, z: number, shown: Shown): void {
    let used = 0;
    this.places.forEach((place, i) => {
      if (Math.abs(place.x - x) > shown.side + SPARE) return;
      if (place.z < z - shown.far - SPARE || place.z > z + shown.near + SPARE_NEAR) return;
      this.mesh.setMatrixAt(used++, this.matrices[i]!);
    });

    this.mesh.count = used;
    this.mesh.visible = used > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  // Lets go of the places only. The shape and the material are used again the next night.
  dispose(): void {
    this.mesh.dispose();
  }
}

// Shares the places out over several variants of a shape, which take turns.
export function shareOut(
  shapes: readonly THREE.BufferGeometry[],
  places: Place[],
  material: THREE.Material,
): Scatter[] {
  return shapes.map(
    (shape, variant) =>
      new Scatter(
        shape,
        places.filter((_, i) => i % shapes.length === variant),
        material,
      ),
  );
}
