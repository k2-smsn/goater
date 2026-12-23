// THE SHEPHERD MODEL
// A figure in a cloak and a wide hat, which is the part that reads best from above. The right hand holds the
// flashlight and the left hand a crook.

import * as THREE from 'three';
import type { Player } from '../sim/player.ts';
import { clamp, lerp } from '../sim/maths.ts';
import type { SharedUniforms } from './materials.ts';
import { Rig, type BoneSpec } from './rig.ts';
import { box, curve, limb, lump, merge, type Rgb } from './shapes.ts';

const HIPS = 0;
const CHEST = 1;
const HEAD = 2;
const ARM_L = 3;
const FORE_L = 4;
const ARM_R = 5;
const FORE_R = 6;
const LEG_L = 7;
const SHIN_L = 8;
const LEG_R = 9;
const SHIN_R = 10;

const BONES: BoneSpec[] = [
  { parent: -1, at: [0, 0.86, 0] },
  { parent: HIPS, at: [0, 0.08, 0] },
  { parent: CHEST, at: [0, 0.58, 0.02] },
  { parent: CHEST, at: [0.24, 0.48, 0] },
  { parent: ARM_L, at: [0, -0.3, 0] },
  { parent: CHEST, at: [-0.24, 0.48, 0] },
  { parent: ARM_R, at: [0, -0.3, 0] },
  { parent: HIPS, at: [0.11, 0, 0] },
  { parent: LEG_L, at: [0, -0.43, 0] },
  { parent: HIPS, at: [-0.11, 0, 0] },
  { parent: LEG_R, at: [0, -0.43, 0] },
];

const CLOAK: Rgb = [0.3, 0.22, 0.15];
const CLOAK_DARK: Rgb = [0.2, 0.145, 0.1];
const SCARF: Rgb = [0.42, 0.13, 0.08];
const HAT: Rgb = [0.4, 0.31, 0.19];
const SKIN: Rgb = [0.5, 0.33, 0.23];
const TROUSER: Rgb = [0.13, 0.12, 0.12];
const BOOT: Rgb = [0.09, 0.07, 0.05];
const METAL: Rgb = [0.35, 0.36, 0.38];
const WOOD: Rgb = [0.33, 0.22, 0.12];

function createGeometry() {
  return merge([
    limb([0, -0.3, -0.02], [0, 0.22, -0.02], 0.36, 0.25, CLOAK_DARK, CHEST, 8),
    limb([0, 0.1, -0.02], [0, 0.56, 0], 0.29, 0.15, CLOAK, CHEST, 8),
    lump([0.56, 0.24, 0.34], [0, 0.46, -0.01], CLOAK, CHEST),
    lump([0.3, 0.13, 0.28], [0, 0.57, 0.02], SCARF, CHEST),
    limb([0.05, 0.56, -0.13], [0.08, 0.2, -0.24], 0.06, 0.04, SCARF, CHEST, 4),
    lump([0.21, 0.26, 0.23], [0, 0.13, 0.01], SKIN, HEAD),
    limb([0, 0.18, 0], [0, 0.2, 0], 0.35, 0.33, HAT, HEAD, 9),
    limb([0, 0.19, 0], [0, 0.34, -0.01], 0.17, 0.12, HAT, HEAD, 7),
    limb([0, 0.2, 0], [0, 0.23, 0], 0.18, 0.175, CLOAK_DARK, HEAD, 7),
    limb([0, 0.02, 0], [0, -0.32, 0], 0.085, 0.07, CLOAK, ARM_L),
    limb([0, 0, 0], [0, -0.27, 0], 0.07, 0.05, CLOAK, FORE_L),
    lump([0.09, 0.1, 0.09], [0, -0.3, 0], SKIN, FORE_L, 0),
    limb([0, 0.02, 0], [0, -0.32, 0], 0.085, 0.07, CLOAK, ARM_R),
    limb([0, 0, 0], [0, -0.27, 0], 0.07, 0.05, CLOAK, FORE_R),
    lump([0.09, 0.1, 0.09], [0, -0.3, 0], SKIN, FORE_R, 0),
    limb([0, -0.25, 0], [0, -0.46, 0], 0.03, 0.035, METAL, FORE_R, 6),
    limb([0, -0.46, 0], [0, -0.52, 0], 0.045, 0.055, METAL, FORE_R, 6),
    ...curve([[0, 0.55, 0.1], [0, -0.78, -0.02]], 0.02, 0.022, WOOD, FORE_L, 5),
    ...curve([[0, 0.55, 0.1], [0, 0.68, 0.16], [0, 0.7, 0.27], [0, 0.6, 0.31]], 0.022, 0.016, WOOD, FORE_L, 4),
    limb([0, 0.02, 0], [0, -0.43, 0], 0.1, 0.075, TROUSER, LEG_L),
    limb([0, 0, 0], [0, -0.38, 0], 0.07, 0.06, TROUSER, SHIN_L),
    box([0.12, 0.1, 0.27], [0, -0.38, 0.05], BOOT, SHIN_L),
    limb([0, 0.02, 0], [0, -0.43, 0], 0.1, 0.075, TROUSER, LEG_R),
    limb([0, 0, 0], [0, -0.38, 0], 0.07, 0.06, TROUSER, SHIN_R),
    box([0.12, 0.1, 0.27], [0, -0.38, 0.05], BOOT, SHIN_R),
  ]);
}

export class ShepherdModel {
  readonly rig: Rig;
  private crouch = 0;
  private stride = 0;
  private lean = 0;
  private aimed = 0;

  constructor(shared: SharedUniforms) {
    this.rig = new Rig(BONES, createGeometry(), shared);
    this.rig.uniforms.uRim.value = 0.4;
    this.rig.root.scale.setScalar(1.08);
  }

  pose(player: Player, x: number, z: number, facing: number, time: number, dt: number): void {
    const { rig } = this;
    const ease = 1 - Math.exp(-dt * 11);
    const speed = player.speed;
    this.crouch = lerp(this.crouch, player.crouching ? 1 : 0, ease);
    this.stride = lerp(this.stride, clamp(speed / 3, 0, 1.45), ease);
    this.lean = lerp(this.lean, player.gait === 'run' ? 0.28 : 0.06, ease);
    this.aimed = lerp(this.aimed, player.lightOn ? 1 : 0, ease);
    const phase = player.walked * (player.gait === 'run' ? 2.5 : 3.4);
    const swing = Math.sin(phase) * 0.55 * this.stride;
    const lift = Math.abs(Math.cos(phase)) * 0.05 * this.stride;
    const breath = Math.sin(time * 1.9) * 0.015;
    const c = this.crouch;

    rig.root.position.set(x, rig.lift, z);
    rig.root.rotation.y = facing;
    rig.bone(HIPS).position.set(0, 0.86 - c * 0.42 + lift, -c * 0.12);
    // The legs follow the way of walking, while the upper body keeps facing the light.
    const legs = speed > 0.3 ? Math.atan2(player.vx, player.vz) - facing : 0;
    const back = Math.cos(legs) < 0;
    rig.turn(HIPS, 0, clamp(wrap(back ? legs + Math.PI : legs), -0.9, 0.9), 0);
    const step = back ? -swing : swing;
    rig.turn(CHEST, this.lean + c * 0.75 + breath, -rig.bone(HIPS).rotation.y, Math.sin(phase) * 0.03 * this.stride);
    rig.turn(HEAD, -this.lean * 0.6 - c * 0.6, 0, 0);
    rig.turn(LEG_L, -step - c * 1.45, 0, 0);
    rig.turn(SHIN_L, Math.max(0, step) * 0.9 + c * 1.9, 0, 0);
    rig.turn(LEG_R, step - c * 1.1, 0, 0);
    rig.turn(SHIN_R, Math.max(0, -step) * 0.9 + c * 2.0, 0, 0);
    rig.turn(ARM_L, -0.25 + step * 0.35 - c * 0.7, 0, 0.18);
    rig.turn(FORE_L, -0.35, 0, 0);
    const raised = player.whistling ? 1 : 0;
    rig.turn(ARM_R, lerp(0.1 - step * 0.35 - c * 0.6, -0.62 - c * 0.55, this.aimed), 0, -0.14);
    // The forearm makes up for the lean of the body, so the flashlight always points where its light goes.
    rig.turn(FORE_R, lerp(-0.3, -0.72 - c * 0.2 - this.lean, this.aimed), 0, 0);
    if (raised) rig.turn(ARM_L, -1.1, 0, -0.5);
    if (raised) rig.turn(FORE_L, -1.9, 0, 0);
    rig.sync();
  }

  // Where the light leaves the flashlight.
  lens(place: THREE.Vector3): THREE.Vector3 {
    return place.set(0, -0.52, 0).applyMatrix4(this.rig.bone(FORE_R).matrixWorld);
  }
}

function wrap(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}
