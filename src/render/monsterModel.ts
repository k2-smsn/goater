// THE MONSTER MODEL
// A small human figure on all fours with the horns of a goat. From a distance only the horns and back show. Up
// close the elbows bend the wrong way out and the hands are hands.

import { clamp, lerp } from '../sim/maths.ts';
import { bobHeight, type Monster } from '../sim/monster.ts';
import { hornCurve } from './goatModel.ts';
import type { SharedUniforms } from './materials.ts';
import { Rig, type BoneSpec } from './rig.ts';
import { curve, limb, lump, merge, type Rgb } from './shapes.ts';

const PELVIS = 0;
const CHEST = 1;
const HEAD = 2;
const ARM_L = 3;
const FORE_L = 4;
const ARM_R = 5;
const FORE_R = 6;
const THIGH_L = 7;
const SHIN_L = 8;
const THIGH_R = 9;
const SHIN_R = 10;

const BONES: BoneSpec[] = [
  { parent: -1, at: [0, 0.5, -0.3] },
  { parent: PELVIS, at: [0, 0.05, 0.22] },
  { parent: CHEST, at: [0, 0.1, 0.42] },
  { parent: CHEST, at: [0.2, 0.04, 0.32] },
  { parent: ARM_L, at: [0.2, -0.2, 0.05] },
  { parent: CHEST, at: [-0.2, 0.04, 0.32] },
  { parent: ARM_R, at: [-0.2, -0.2, 0.05] },
  { parent: PELVIS, at: [0.13, 0, 0] },
  { parent: THIGH_L, at: [0.12, 0.06, 0.32] },
  { parent: PELVIS, at: [-0.13, 0, 0] },
  { parent: THIGH_R, at: [-0.12, 0.06, 0.32] },
];

const SKIN: Rgb = [0.05, 0.045, 0.048];
const PALE: Rgb = [0.09, 0.08, 0.08];
const HORN: Rgb = [0.27, 0.23, 0.17];
// A little larger than life, so its horns and back can be read from the camera above.
const SCALE = 1.32;

function createGeometry() {
  const parts = [
    lump([0.3, 0.24, 0.32], [0, 0, 0], SKIN, PELVIS, 1, 0.08, 2),
    limb([0, 0.02, 0], [0, 0.06, 0.26], 0.11, 0.1, SKIN, PELVIS, 6),
    limb([0, 0, 0], [0, 0.05, 0.3], 0.11, 0.17, SKIN, CHEST, 6),
    lump([0.5, 0.27, 0.4], [0, 0.05, 0.28], SKIN, CHEST, 1, 0.08, 4),
    limb([0, 0.06, 0.36], [0, 0.1, 0.46], 0.075, 0.06, SKIN, CHEST, 6),
    lump([0.2, 0.25, 0.23], [0, 0.03, 0.07], SKIN, HEAD, 1, 0.04, 6),
    limb([0, -0.02, 0.12], [0, -0.09, 0.2], 0.075, 0.045, PALE, HEAD, 6),
    ...curve(hornCurve(1), 0.05, 0.016, HORN, HEAD),
    ...curve(hornCurve(-1), 0.05, 0.016, HORN, HEAD),
  ];
  // A row of knuckles along the spine catches the moonlight from above.
  for (let i = 0; i < 6; i++) parts.push(lump([0.06, 0.07, 0.05], [0, 0.13 + i * 0.008, i * 0.06], PALE, CHEST, 0));
  for (const [side, arm, fore, thigh, shin] of [
    [1, ARM_L, FORE_L, THIGH_L, SHIN_L],
    [-1, ARM_R, FORE_R, THIGH_R, SHIN_R],
  ] as const) {
    parts.push(limb([0, 0, 0], [side * 0.2, -0.2, 0.05], 0.072, 0.055, SKIN, arm));
    parts.push(limb([0, 0, 0], [side * -0.08, -0.34, 0.08], 0.055, 0.04, SKIN, fore));
    parts.push(lump([0.1, 0.04, 0.14], [side * -0.08, -0.36, 0.13], PALE, fore, 0));
    for (const finger of [-1, 0, 1]) {
      const x = side * -0.08 + finger * 0.035;
      parts.push(limb([x, -0.36, 0.17], [x + finger * 0.012, -0.375, 0.27], 0.012, 0.007, PALE, fore, 3));
    }
    parts.push(limb([0, 0, 0], [side * 0.12, 0.06, 0.32], 0.1, 0.068, SKIN, thigh));
    parts.push(limb([0, 0, 0], [side * -0.03, -0.44, -0.24], 0.062, 0.042, SKIN, shin));
    parts.push(limb([side * -0.03, -0.45, -0.26], [side * -0.03, -0.49, -0.06], 0.035, 0.03, PALE, shin, 4));
  }
  return merge(parts);
}

export class MonsterModel {
  readonly rig: Rig;
  // The height of the highest point, which decides whether it shows above the grass.
  rise = 0;

  constructor(shared: SharedUniforms) {
    this.rig = new Rig(BONES, createGeometry(), shared);
    this.rig.uniforms.uRim.value = 1.15;
    this.rig.root.scale.setScalar(SCALE);
  }

  pose(monster: Monster, x: number, z: number, heading: number, alpha: number, time: number, dt: number): void {
    const { rig } = this;
    const chasing = monster.state === 'chase';
    const rearing = chasing && monster.scream > 0;
    const bob = bobHeight(lerp(monster.prevBobPhase, monster.bobPhase, alpha));
    const wanted = rearing ? 1.25 : chasing ? bob : monster.state === 'search' ? 0.12 : 0.34;
    this.rise = lerp(this.rise, wanted, 1 - Math.exp(-dt * (chasing ? 16 : 4)));
    const speed = clamp(monster.speed / 3, 0, 1.8);
    const phase = monster.walked * (chasing ? 2.6 : 4.2);
    rig.root.position.set(x, 0, z);
    rig.root.rotation.y = heading;
    if (monster.state === 'mimic' && monster.speed < 0.3) {
      this.poseMimic(time);
    } else {
      this.poseTorso(monster, time, phase, speed, rearing);
      this.poseLimbs(phase, speed, rearing, time);
    }
    rig.sync();
  }

  // Standing still it holds itself like a goat: level back, straight legs, head up. Only the proportions are wrong.
  private poseMimic(time: number): void {
    const { rig } = this;
    this.rise = 0.4;
    rig.bone(PELVIS).position.set(0, 0.7 + Math.sin(time * 1.6) * 0.006, -0.3);
    rig.turn(PELVIS, 0, 0, Math.sin(time * 0.7) * 0.01);
    rig.turn(CHEST, 0.18, 0, 0);
    rig.turn(HEAD, -0.34, Math.sin(time * 0.23) * Math.sin(time * 0.31) * 0.5, 0);
    for (const [arm, fore, thigh, shin, side] of [
      [ARM_L, FORE_L, THIGH_L, SHIN_L, 1],
      [ARM_R, FORE_R, THIGH_R, SHIN_R, -1],
    ] as const) {
      rig.turn(arm, -0.12, 0, side * -0.62);
      rig.turn(fore, 0, 0, side * 0.85);
      rig.turn(thigh, 0.95, side * -0.25, 0);
      rig.turn(shin, -1.3, 0, 0);
    }
  }

  private poseTorso(monster: Monster, time: number, phase: number, speed: number, rearing: boolean): void {
    const { rig } = this;
    const up = this.rise;
    const breath = Math.sin(time * (monster.state === 'chase' ? 7 : 2.1)) * 0.012;
    rig.bone(PELVIS).position.set(0, 0.36 + up * 0.3 + breath, -0.3);
    rig.turn(PELVIS, 0.12 - up * 0.42, Math.sin(phase) * 0.1 * speed, Math.sin(phase) * 0.07 * speed);
    rig.turn(CHEST, 0.06 - up * 0.34, -Math.sin(phase) * 0.12 * speed, 0);
    const scan = monster.state === 'search' ? Math.sin(time * 2.3) * 0.7 : Math.sin(time * 0.4) * 0.15;
    const shake = rearing ? Math.sin(time * 41) * 0.12 : 0;
    rig.turn(HEAD, up * 0.62 - 0.05, scan * (monster.state === 'chase' ? 0 : 1) + shake, shake * 0.7);
  }

  // Opposite hand and foot move together, like a person crawling much too fast.
  private poseLimbs(phase: number, speed: number, rearing: boolean, time: number): void {
    const { rig } = this;
    const up = this.rise;
    const swing = Math.sin(phase) * 0.62 * Math.min(speed, 1.5);
    const liftL = Math.max(0, Math.cos(phase)) * 0.5 * Math.min(speed, 1);
    const liftR = Math.max(0, -Math.cos(phase)) * 0.5 * Math.min(speed, 1);
    const reach = rearing ? -1.15 + Math.sin(time * 23) * 0.1 : up * 0.52;
    rig.turn(ARM_L, -swing + reach, 0, 0.55 - up * 0.75);
    rig.turn(ARM_R, swing + reach, 0, -0.55 + up * 0.75);
    rig.turn(FORE_L, -liftL * 1.3 - (rearing ? 0.7 : 0), 0, -0.45 + up * 0.5);
    rig.turn(FORE_R, -liftR * 1.3 - (rearing ? 0.7 : 0), 0, 0.45 - up * 0.5);
    rig.turn(THIGH_L, swing * 0.8 + 0.1 + up * 0.75, 0.3 * (1 - up * 0.6), 0);
    rig.turn(THIGH_R, -swing * 0.8 + 0.1 + up * 0.75, -0.3 * (1 - up * 0.6), 0);
    rig.turn(SHIN_L, liftR * 0.8 - up * 0.35, 0, 0);
    rig.turn(SHIN_R, liftL * 0.8 - up * 0.35, 0, 0);
  }
}
