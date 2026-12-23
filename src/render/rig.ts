// RIGS
// A rig is a small skeleton of stiff bones and one mesh whose corners each follow a bone. Animation code turns the
// bones, then sync copies their places to the shader.

import * as THREE from 'three';
import { createBodyMaterial, type BodyUniforms, type SharedUniforms } from './materials.ts';

export interface BoneSpec {
  parent: number;
  at: readonly [number, number, number];
}

export class Rig {
  readonly mesh: THREE.Mesh;
  readonly bones: THREE.Object3D[];
  readonly root: THREE.Object3D;
  readonly uniforms: BodyUniforms;
  // How far the ground under the feet is raised.
  lift = 0;

  constructor(specs: readonly BoneSpec[], geometry: THREE.BufferGeometry, shared: SharedUniforms) {
    this.root = new THREE.Object3D();
    this.bones = specs.map((spec) => {
      const bone = new THREE.Object3D();
      bone.position.set(...spec.at);
      return bone;
    });
    specs.forEach((spec, i) => (spec.parent < 0 ? this.root : this.bones[spec.parent]!).add(this.bones[i]!));
    const material = createBodyMaterial(shared);
    this.uniforms = material.uniforms;
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
  }

  bone(index: number): THREE.Object3D {
    return this.bones[index]!;
  }

  turn(index: number, x: number, y = 0, z = 0): void {
    this.bones[index]!.rotation.set(x, y, z);
  }

  sync(): void {
    this.root.updateMatrixWorld(true);
    const slots = this.uniforms.uBones.value;
    for (let i = 0; i < this.bones.length; i++) slots[i]!.copy(this.bones[i]!.matrixWorld);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
