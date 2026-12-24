// RIGS
// A rig is a small skeleton of stiff bones and one mesh whose corners each follow a bone. Animation
// code turns the bones, then sync copies their places to the shader.

import * as THREE from 'three';
import { approach } from '../../sim/maths.ts';
import { type BodyUniforms, createBodyMaterial, type SharedUniforms } from '../light/materials.ts';

export interface BoneSpec {
  parent: number;
  at: readonly [number, number, number];
}

// Used again for every limb, so nothing has to be thrown away in the middle of a night.
const scratch = {
  way: new THREE.Vector3(),
  out: new THREE.Vector3(),
  along: new THREE.Vector3(),
  side: new THREE.Vector3(),
  back: new THREE.Vector3(),
  basis: new THREE.Matrix4(),
};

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

    specs.forEach(({ parent }, i) => {
      const holder = parent < 0 ? this.root : this.bones[parent]!;
      holder.add(this.bones[i]!);
    });

    const material = createBodyMaterial(shared, geometry.hasAttribute('blend'));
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

  // Bends an arm or a leg so that its end gets to a target, which is measured from the joint in the
  // space of the parent. The limb points down when it is not turned. The pole is the direction the
  // elbow or knee points to. An elbow folds the lower part forward, and a knee folds it back.
  reach(
    upper: number,
    lower: number,
    target: THREE.Vector3,
    pole: THREE.Vector3,
    lowerLength: number,
    folds: 'elbow' | 'knee' = 'elbow',
  ): void {
    const first = this.bone(upper);
    const second = this.bone(lower);
    const upperLength = second.position.length();
    const { way, out, along, side, back, basis } = scratch;

    const gap = Math.min(
      Math.max(target.length(), Math.abs(upperLength - lowerLength) + 0.01),
      upperLength + lowerLength - 0.001,
    );

    way.copy(target).normalize();
    out.copy(pole).addScaledVector(way, -pole.dot(way)).normalize();

    const cosUpper = (upperLength ** 2 + gap ** 2 - lowerLength ** 2) / (2 * upperLength * gap);
    along
      .copy(way)
      .multiplyScalar(cosUpper)
      .addScaledVector(out, Math.sqrt(Math.max(0, 1 - cosUpper ** 2)));

    // The lower part folds away from the pole.
    back.copy(out).addScaledVector(along, -out.dot(along)).normalize();
    if (folds === 'elbow') back.negate();
    along.negate();
    side.crossVectors(along, back);
    first.quaternion.setFromRotationMatrix(basis.makeBasis(side, along, back));

    const cosInner =
      (upperLength ** 2 + lowerLength ** 2 - gap ** 2) / (2 * upperLength * lowerLength);
    const fold = Math.PI - Math.acos(Math.min(1, Math.max(-1, cosInner)));

    second.rotation.set(folds === 'elbow' ? -fold : fold, 0, 0);
  }

  // Raises the feet to the height of the ramp or the floor. It takes a moment, so a step up from
  // the side does not look like a jump.
  standOn(floor: number, dt: number): void {
    this.lift = approach(this.lift, floor, dt * 3);
  }

  // Visible goes from 0 to 1.
  show(visible: number): void {
    this.mesh.visible = visible > 0.02;
    this.uniforms.uFade.value = visible;
  }

  sync(): void {
    this.root.updateMatrixWorld(true);
    const slots = this.uniforms.uBones.value;
    for (let i = 0; i < this.bones.length; i++) slots[i]!.copy(this.bones[i]!.matrixWorld);
  }

  // The shape stays, because it can be used again.
  dispose(): void {
    (this.mesh.material as THREE.Material).dispose();
  }
}

const TURN_FIRST = new THREE.Euler(0, 0, 0, 'XYZ');

// Turns first and leans after that, so a body always leans the way it looks, wherever its hips
// point.
export function tilt(result: THREE.Quaternion, pitch: number, yaw: number, roll: number): void {
  result.setFromEuler(TURN_FIRST.set(pitch, yaw, roll));
}
