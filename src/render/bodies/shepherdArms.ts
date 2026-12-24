// THE ARMS OF THE SHEPHERD
// The right hand holds the flashlight, and the left one swings, pushes the grass aside and rests on
// a knee.

import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../sim/maths.ts';
import type { Rig } from './rig.ts';
import {
  ARM_L,
  ARM_R,
  CHEST,
  FORE_L,
  FORE_R,
  FOREARM,
  HAND_L,
  HIPS,
  SHIN_L,
  SPINE,
} from './shepherdBody.ts';
import type { ShepherdMotion } from './shepherdMotion.ts';
import { Spring } from './spring.ts';

// The flashlight points a little down and inwards, at the place where the light and the eyes meet,
// in radians.
const POINTS_DOWN = 0.04;
const POINTS_IN = 0.03;

export class ShepherdArms {
  private readonly rig: Rig;
  private readonly motion: ShepherdMotion;

  private readonly armL = new Spring(12, 0.42);
  private readonly armR = new Spring(12, 0.42);
  private readonly foreL = new Spring(13, 0.42);
  private readonly foreR = new Spring(13, 0.42);
  private readonly handL = new Spring(17, 0.35);
  private readonly splay = new Spring(9, 0.4);

  // Used again for every picture.
  private readonly spot = new THREE.Vector3();
  private readonly pole = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly held = new THREE.Quaternion();
  private readonly swung = [new THREE.Quaternion(), new THREE.Quaternion()] as const;
  private readonly intoChest = new THREE.Matrix4();
  private readonly angles = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(rig: Rig, motion: ShepherdMotion) {
    this.rig = rig;
    this.motion = motion;
  }

  // Forgets the last pose, for a new night.
  forget(): void {
    const { armL, armR, foreL, foreR, handL, splay } = this;
    for (const spring of [armL, armR, foreL, foreR, handL, splay]) spring.rest();
  }

  // The arms hang down from the shoulders, whatever the back does. The upper arm swings first, then
  // the lower arm and then the hand.
  // The chest leans forward by so many radians.
  pose(chestPitch: number, dt: number): void {
    const { rig, motion } = this;
    const { swings, moving, fast, push, turning, aimed, yaw, crouch: c } = motion;
    const duck = motion.fright ** 2;
    const hands = motion.sneaks;

    // Each arm swings against the leg on its side. Starting leaves the arms behind, and stopping
    // lets them swing on.
    const swing =
      Math.cos((swings + 0.14) * Math.PI) * lerp(0.26, 0.72, fast) * moving * motion.ahead;
    const sneak = Math.sin(motion.phase) * 0.42 * motion.stride;
    const trail = clamp(push * 0.03, -0.45, 0.45) + moving * fast * 0.14;
    const bent = 0.3 + moving * lerp(0.12, 1.35, fast ** 1.6);

    const left = this.armL.follow(
      lerp(0.05 + swing + trail - turning * 0.03, 0.12 + sneak - lerp(0.4, 0.05, hands), c),
      dt,
    );

    const foreL = this.foreL.follow(
      lerp(
        -bent + Math.min(0, left) * 0.55,
        -0.25 + Math.min(0, sneak) * 0.6 - lerp(0.45, 1.05, hands),
        c,
      ),
      dt,
    );

    const splay = this.splay.follow(0.09 + Math.abs(turning) * 0.022 + fast * moving * 0.1, dt);
    rig.turn(
      ARM_L,
      left - chestPitch - duck * 0.7,
      Math.min(0, left) * 0.7 * fast,
      splay + duck * 0.2,
    );

    rig.turn(FORE_L, clamp(foreL, -2.3, -0.04) - duck * 1.3, 0, 0);

    // The arm that holds the flashlight. It is held close to the body, and gives a little with
    // every step. The lower arm makes up for everything the body does, so the flashlight always
    // points along its light.
    const free = lerp(
      0.05 - swing * 0.9 + trail + turning * 0.03,
      0.15 - sneak * 0.9 - lerp(0.3, 0.02, hands),
      c,
    );

    const holds = lerp(-0.44 - swing * 0.13 + push * 0.006, -0.52 - lerp(0.35, 0.15, hands), c);
    const right = this.armR.follow(lerp(free, holds, aimed), dt, lerp(12, 17, aimed));

    const foreR = this.foreR.follow(
      lerp(-bent + Math.min(0, right) * 0.5, -0.25 - lerp(0.75, 1, hands), c),
      dt,
    );

    rig.turn(ARM_R, right - chestPitch, 0, -lerp(splay, 0.14, Math.max(aimed, c)));
    rig.turn(FORE_R, clamp(foreR, -2.3, -0.04), 0, 0);
    this.held.identity();

    for (const bone of [HIPS, SPINE, CHEST, ARM_R]) this.held.multiply(rig.bone(bone).quaternion);
    this.turn.setFromEuler(this.angles.set(POINTS_DOWN - Math.PI / 2, POINTS_IN, 0));
    rig.bone(FORE_R).quaternion.slerp(this.turn.premultiply(this.held.invert()), aimed);

    // The free arm also pushes the grass aside, and rests on a knee.
    const sweep = Math.sin(motion.phase * 0.5) * 0.12;

    this.reachWith(
      motion.inGrass * (1 - smoothstep(0.6, 0.9, fast)) * (1 - c * 0.6),
      this.spot.set(0.14 + sweep, -0.06, 0.43),
      this.pole.set(0.7, -0.7, -0.4),
    );

    const onKnee = c * (1 - motion.sneaks) * (1 - duck) * (1 - smoothstep(0.5, 1, Math.abs(yaw)));
    this.restOnKnee(onKnee);

    const loose = clamp(this.handL.follow(-0.16 - this.foreL.speed * 0.05, dt), -0.75, 0.6);
    rig.turn(HAND_L, loose * (1 - onKnee), 0, 0);
  }

  // Keeping still in a crouch, the free hand lies on the knee that is up.
  private restOnKnee(share: number): void {
    if (share < 0.01) return;

    const { rig, spot } = this;
    rig.root.updateMatrixWorld(true);
    spot.set(-0.01, 0.085, 0.045).applyMatrix4(rig.bone(SHIN_L).matrixWorld);
    spot
      .applyMatrix4(this.intoChest.copy(rig.bone(CHEST).matrixWorld).invert())
      .sub(rig.bone(ARM_L).position);

    this.reachWith(share, spot, this.pole.set(1, 0.1, -0.5));
  }

  // Moves the free hand towards a place, measured from its shoulder, with the elbow pointing the
  // given way.
  private reachWith(share: number, place: THREE.Vector3, elbow: THREE.Vector3): void {
    if (share < 0.01) return;

    const upper = this.rig.bone(ARM_L);
    const lower = this.rig.bone(FORE_L);

    this.swung[0].copy(upper.quaternion);
    this.swung[1].copy(lower.quaternion);

    this.rig.reach(ARM_L, FORE_L, place, elbow, FOREARM);

    upper.quaternion.slerpQuaternions(this.swung[0], upper.quaternion.clone(), share);
    lower.quaternion.slerpQuaternions(this.swung[1], lower.quaternion.clone(), share);
  }
}
