// THE SHEPHERD MODEL
// All movements of the shepherd. The shape of the body is in a file of its own, and so are the
// places of the feet. The hips carry the weight from foot to foot, and everything above them hangs
// on springs, so it arrives a little late and swings on. The right hand holds the flashlight.

import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../sim/maths.ts';
import type { Player } from '../../sim/player.ts';
import type { Spot } from '../../sim/types.ts';
import type { SharedUniforms } from '../light/materials.ts';
import { Fall } from './fall.ts';
import type { Mauling } from './mauling.ts';
import { Rig, tilt } from './rig.ts';
import { ShepherdArms } from './shepherdArms.ts';
import {
  BONES,
  CHEST,
  HEAD,
  HEM,
  HIPS,
  SCALE,
  SPINE,
  shepherdGeometry,
  TORCH,
} from './shepherdBody.ts';
import { ShepherdLegs } from './shepherdLegs.ts';
import { ShepherdMotion, type Whereabouts } from './shepherdMotion.ts';
import { Spring } from './spring.ts';

// How far the upper body leans in a crouch, for keeping still and for sneaking, in radians.
const CROUCH_LEAN = [0.45, 0.62] as const;

// How much of the bend of the chest the hem of the shirt follows. The rest of it hangs down.
const HEM_FOLLOWS = 0.3;

// How much of the brightness is left without the flashlight, in the open and while hidden deep in
// the grass.
const IN_DARK = 0.42;
const HIDDEN = 0.1;

export class ShepherdModel {
  readonly rig: Rig;

  private readonly motion = new ShepherdMotion();
  private readonly legs: ShepherdLegs;
  private readonly arms: ShepherdArms;
  private readonly falling = new Fall();

  private readonly nod = new Spring(10, 0.5);
  private readonly gaze = new Spring(2.6, 0.8);
  private readonly hem = new Spring(10, 0.3);

  // The direction of the bone that was posed last, turned back.
  private readonly soFar = new THREE.Quaternion();

  // Used again for every picture.
  private readonly spot = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly angles = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(shared: SharedUniforms) {
    this.rig = new Rig(BONES, shepherdGeometry(), shared);
    this.rig.uniforms.uRim.value = 0.1;
    this.rig.uniforms.uHaze.value = 0.35;
    this.rig.root.scale.setScalar(SCALE);

    this.legs = new ShepherdLegs(this.rig, this.motion);
    this.arms = new ShepherdArms(this.rig, this.motion);
  }

  pose(player: Player, place: Whereabouts, time: number, dt: number): void {
    const { rig, motion } = this;

    motion.update(player, place, dt);
    rig.uniforms.uInDark.value = lerp(IN_DARK, HIDDEN, motion.hidden);
    rig.root.position.set(place.x, rig.lift, place.z);
    rig.root.rotation.y = place.facing;

    this.legs.pose(player, place, dt);
    const chestPitch = this.poseBody(time, dt);
    this.arms.pose(chestPitch, dt);
    rig.sync();
  }

  // The monster has caught them. The place is where they lie.
  fall(mauling: Mauling, place: Spot, time: number): void {
    this.falling.pose(this.rig, mauling, place, time);
  }

  // Puts everything back in its place for a new night.
  standUp(): void {
    this.falling.undo(this.rig);
    this.motion.forget();
    this.legs.forget();
    this.arms.forget();
    for (const spring of [this.nod, this.gaze, this.hem]) spring.rest();
  }

  // Lets the shepherd duck for a moment. The strength goes from 0 to 1.
  flinch(strength: number): void {
    this.motion.flinch(strength);
  }

  // How hard they breathe out right now, from 0 to 1.
  get puffs(): number {
    const { tired, breath } = this.motion;
    return smoothstep(0.35, 0.8, tired) * Math.max(0, Math.sin(breath + 0.6));
  }

  mouth(place: THREE.Vector3): THREE.Vector3 {
    return place.set(0, 0.05, 0.14).applyMatrix4(this.rig.bone(HEAD).matrixWorld);
  }

  // The direction the flashlight points in.
  aim(): number {
    this.spot.set(0, -1, 0).transformDirection(this.rig.bone(TORCH).matrixWorld);
    return Math.atan2(this.spot.x, this.spot.z);
  }

  // Where the light leaves the flashlight.
  lens(place: THREE.Vector3): THREE.Vector3 {
    return place.set(0, -0.52, 0).applyMatrix4(this.rig.bone(TORCH).matrixWorld);
  }

  // THE UPPER BODY

  // Poses the back, the head and the shirt, and returns how far the chest leans forward, in radians.
  private poseBody(time: number, dt: number): number {
    const { motion, legs } = this;
    const { swings, moving, fast, ahead, aimed, push, weight, crouch: c } = motion;
    const upright = 1 - c;
    const lean = legs.lean.value;
    const bend = c * lerp(CROUCH_LEAN[0], CROUCH_LEAN[1], motion.sneaks);
    const heave = this.heave();
    const duck = motion.fright ** 2;

    // Standing still for a while, they look around, and the shoulders come along a little later.
    const search =
      smoothstep(2.5, 4, motion.waited) *
      (1 - aimed) *
      (1 - duck) *
      Math.sin(time * 0.53) *
      Math.sin(time * 0.29) *
      0.9;

    this.gaze.follow(search * 0.4, dt);

    // The shoulders turn against the hips. With the light on they are held more still.
    const twist =
      Math.cos(swings * Math.PI) *
        lerp(0.17, 0.34, fast) *
        ahead *
        moving *
        upright *
        lerp(1, 0.45, aimed) +
      Math.sin(motion.phase) * 0.14 * motion.stride * (1 - aimed) * c;

    const roll = -Math.sin(swings * Math.PI) * 0.05 * moving * upright - weight.value * 0.06;
    const chestYaw = motion.lag.value + twist + this.gaze.value;
    const chestPitch = lean + bend + heave + duck * 0.2;

    this.soFar.copy(this.rig.bone(HIPS).quaternion).invert();

    // The shirt hangs from the waist and swings after the body.
    const hanging = this.hem.follow(clamp(push * 0.016, -0.2, 0.2) - motion.turning * 0.004, dt);

    this.face(
      HEM,
      (lean + bend) * HEM_FOLLOWS + hanging,
      lerp(legs.hipsYaw, chestYaw, 0.4),
      legs.hipsRoll * 0.6,
    );

    // The back bends in two places, so it is a curve.
    this.face(
      SPINE,
      lean * lerp(0.7, 1, c) + bend + heave * 0.3,
      lerp(legs.hipsYaw, chestYaw, 0.5),
      roll * 0.3,
    );

    this.soFar.copy(this.turn).invert();
    this.face(CHEST, chestPitch, chestYaw, roll);
    this.soFar.copy(this.turn).invert();

    // The face stays up and looks ahead, and nods a little with every step.
    const nod = Math.cos((swings - 0.3) * Math.PI * 2) * lerp(0.02, 0.045, fast) * moving * upright;

    const pitch =
      this.nod.follow(0.03 + lean * 0.35 + bend * 0.1 - push * 0.005, dt) +
      nod +
      heave * 0.4 +
      duck * 0.42;

    this.rig
      .bone(HEAD)
      .quaternion.setFromEuler(
        this.angles.set(pitch, search + chestYaw * 0.12, roll * 0.3 + weight.value * 0.035),
      )
      .premultiply(this.soFar);

    return chestPitch;
  }

  // Gives a bone a direction that is measured from the whole body. Its parent has the direction in
  // soFar, turned back.
  private face(bone: number, pitch: number, yaw: number, roll: number): void {
    const { turn, soFar } = this;
    tilt(turn, pitch, yaw, roll);
    this.rig.bone(bone).quaternion.copy(turn).premultiply(soFar);
  }

  // How far the chest moves with the breath. It gets deeper after a run.
  private heave(): number {
    const { breath, tired, fast } = this.motion;
    return Math.sin(breath) * lerp(0.018, 0.06, tired * (1 - fast));
  }
}
