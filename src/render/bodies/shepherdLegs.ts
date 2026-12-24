// THE LEGS OF THE SHEPHERD
// The hips are placed first, as high as the leg on the ground holds them. Then the feet follow, and
// the knees come last. All angles are measured from where the shepherd looks.

import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../sim/maths.ts';
import type { Player } from '../../sim/player.ts';
import type { Joint } from './foot.ts';
import type { Walker } from './footwork.ts';
import { ankleAhead, ankleUp, legLength } from './gait.ts';
import { type Rig, tilt } from './rig.ts';
import {
  FOOT_L,
  FOOT_R,
  HIP,
  HIPS,
  LEG_L,
  LEG_R,
  SCALE,
  SHANK,
  SHIN_L,
  SHIN_R,
  TOES_L,
  TOES_R,
} from './shepherdBody.ts';
import type { ShepherdMotion, Whereabouts } from './shepherdMotion.ts';
import { Spring } from './spring.ts';

// STANDING AND WALKING
// How far the knees bend while standing, in radians, first of the leg that carries the weight and
// then of the other one.
const STANDING_KNEES = [0.06, 0.3] as const;

// How high the hips stay while one foot is far from the other, and how far they sink at most when a
// leg does not reach the ground, in metres.
const LUNGE = 0.9;
const SINKS = 0.2;

// THE CROUCH
// Keeping still, the shepherd sits on the right heel with that knee near the ground, and the left
// knee is up. Sneaking, they get up on bent legs and take long, low steps. How high the hips are
// and how far they are behind the middle, for keeping still and for sneaking.
const CROUCH_HIPS = [0.24, 0.5] as const;
const SIT_BACK = [0.16, 0.14] as const;

// Where a foot would stand flat, how far its heel is up, in radians, and how far its knee points
// out.
const FLAT_FOOT = { x: 0.125, z: 0.105, tip: 0, out: 0.31 };
const HEEL_SEAT = { x: 0.1, z: -0.27, tip: 1, out: 0.3 };

// Metres between two steps, as they are heard, how far ahead of the middle the feet step, and the
// share of the time that a foot stays on the ground. The body goes this far to the side and down
// with every step.
const SNEAK_STEP = 0.7;
const SNEAK_AHEAD = 0.03;
const SNEAK_GROUNDED = 0.58;
const SNEAK_SWAY = 0.022;
const SNEAK_DIP = 0.02;

// From this much of a crouch on, its own steps move the feet.
const DOWN = 0.97;

// The bones of one leg. The left side is 1, and the right side is -1.
interface Leg {
  side: 1 | -1;
  thigh: number;
  shin: number;
  foot: number;
  toes: number;
}

const LEFT_LEG: Leg = { side: 1, thigh: LEG_L, shin: SHIN_L, foot: FOOT_L, toes: TOES_L };
const RIGHT_LEG: Leg = { side: -1, thigh: LEG_R, shin: SHIN_R, foot: FOOT_R, toes: TOES_R };

export class ShepherdLegs {
  // How far the hips turn away from the aim and tip to the side, and how far the body leans.
  hipsYaw = 0;
  hipsRoll = 0;
  readonly lean = new Spring(9, 0.45);

  private readonly rig: Rig;
  private readonly motion: ShepherdMotion;

  // How high the hips are while standing, which is null before the first pose, and how far they are
  // below their usual height because a leg would not reach the ground otherwise.
  private tall: number | null = null;
  private sunk = 0;

  // How much of the height of the hips comes from walking, and how high the walk has them.
  private strides = 0;
  private walked = 0;

  // Where both legs start.
  private readonly joints: readonly [Joint, Joint] = [
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 0, z: 0 },
  ];

  private readonly offsetX = new Spring(8, 0.7);
  private readonly offsetZ = new Spring(8, 0.7);

  // Used again for every picture.
  private readonly target = new THREE.Vector3();
  private readonly pole = new THREE.Vector3();
  private readonly ankle = new THREE.Vector3();
  private readonly low = new THREE.Vector3();
  private readonly sole = new THREE.Quaternion();
  private readonly turn = new THREE.Quaternion();
  private readonly soFar = new THREE.Quaternion();
  private readonly angles = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(rig: Rig, motion: ShepherdMotion) {
    this.rig = rig;
    this.motion = motion;
  }

  pose(player: Player, place: Whereabouts, dt: number): void {
    const { joints } = this;
    const { footwork, planted, crouch } = this.motion;
    const walker = this.walker(player, place);

    // Something else puts the feet down in a crouch.
    if (crouch < DOWN) footwork.begin(walker);
    else footwork.stands = planted;

    this.tiltHips(place, dt);
    this.placeJoints(place);

    const high = this.hipsHeight(place, dt);
    for (const joint of joints) joint.y += high;
    if (crouch < DOWN) footwork.update(walker, joints, dt);

    this.lowerHips(high / SCALE);
    this.soFar.copy(this.rig.bone(HIPS).quaternion).invert();
    this.poseLeg(LEFT_LEG, place);
    this.poseLeg(RIGHT_LEG, place);
  }

  // Forgets the last pose, for a new night.
  forget(): void {
    this.tall = null;
    this.sunk = 0;
    this.strides = 0;
    for (const spring of [this.lean, this.offsetX, this.offsetZ]) spring.rest();
  }

  // What the footwork has to know about the body.
  private walker(player: Player, { x, z, facing }: Whereabouts): Walker {
    const { motion } = this;
    return {
      x,
      z,
      facing,
      heading: motion.planted,
      vx: motion.goesX,
      vz: motion.goesZ,
      backwards: motion.backs,
      paces: motion.beat,
      slips: motion.slips,
      paceLength: motion.pace,
      runs: motion.runs,
      stops: !player.moving,
    };
  }

  // Turns the hips with every step, and moves them to the side over the leg that carries them.
  private tiltHips(place: Whereabouts, dt: number): void {
    const { swings, moving, stride, fast, ahead, push, yaw, weight, crouch: c } = this.motion;
    const { feet, gait } = this.motion.footwork;
    const [sin, cos] = [Math.sin(place.facing), Math.cos(place.facing)];
    const upright = 1 - c;

    // The leg that swings ahead takes its side of the hips along, and the hips sink on that side.
    this.hipsYaw = yaw - Math.cos(swings * Math.PI) * gait.turns * ahead * moving * upright;
    this.hipsRoll =
      (Math.sin(swings * Math.PI) * gait.tips * moving + weight.value * 0.085) * upright;

    // Standing, the body rests over both feet, also while one of them still has to come after.
    const middleX = (feet[0].x + feet[1].x) / 2 - place.x;
    const middleZ = (feet[0].z + feet[1].z) / 2 - place.z;
    const still = (0.6 * (1 - moving)) / SCALE;
    const offX = this.offsetX.follow(clamp(middleX * cos - middleZ * sin, -0.18, 0.18) * still, dt);
    const offZ = this.offsetZ.follow(clamp(middleX * sin + middleZ * cos, -0.18, 0.18) * still, dt);
    const sway =
      Math.sin(swings * Math.PI) * lerp(0.03, 0.014, fast) * moving + weight.value * 0.045;

    const leans =
      0.075 + clamp(stride * 2.6 * ahead * 0.055, -0.1, 0.32) + fast * 0.12 * ahead + push * 0.016;

    const hips = this.rig.bone(HIPS);
    hips.position.set(offX + Math.cos(yaw) * sway, 0, offZ - Math.sin(yaw) * sway);
    this.lean.follow(lerp(leans, 0.1, c), dt);
    tilt(hips.quaternion, this.lean.value * 0.4 * upright, this.hipsYaw, this.hipsRoll);
  }

  // Works out where both legs start in the world, for hips that are not raised yet.
  private placeJoints({ x, z, facing }: Whereabouts): void {
    const { target } = this;
    const hips = this.rig.bone(HIPS);
    const [sin, cos] = [Math.sin(facing), Math.cos(facing)];

    this.joints.forEach((joint, i) => {
      target
        .set(i === 0 ? HIP : -HIP, 0, 0)
        .applyQuaternion(hips.quaternion)
        .add(hips.position)
        .multiplyScalar(SCALE);

      joint.x = x + target.x * cos + target.z * sin;
      joint.y = target.y;
      joint.z = z + target.z * cos - target.x * sin;
    });
  }

  // Raises the hips to their height, or lowers them into the crouch. There, the weight is over the
  // foot on the ground, and the body is lowest while both feet carry it.
  private lowerHips(high: number): void {
    const { yaw, seatYaw, way, sneaks, phase, stride, crouch: c } = this.motion;
    const { position } = this.rig.bone(HIPS);
    const back = lerp(SIT_BACK[0], SIT_BACK[1], sneaks);
    const steps = smoothstep(0, 0.35, stride);
    const low =
      lerp(CROUCH_HIPS[0], CROUCH_HIPS[1], sneaks) +
      Math.cos((phase * way - 0.25) * 2) * SNEAK_DIP * steps;
    const sway = -Math.cos(phase * way) * SNEAK_SWAY * steps;

    position.set(
      lerp(position.x, Math.cos(yaw) * sway - Math.sin(seatYaw) * back, c),
      lerp(high, low, c),
      lerp(position.z, -Math.sin(yaw) * sway - Math.cos(seatYaw) * back, c),
    );
  }

  // Bends one leg so that its foot gets to its place.
  private poseLeg(leg: Leg, place: Whereabouts): void {
    const { rig, ankle, sole, target, turn, pole, low, soFar } = this;
    const { footwork, planted, yaw, sneaks, crouch: c } = this.motion;
    const { side } = leg;
    const [sin, cos] = [Math.sin(place.facing), Math.cos(place.facing)];
    const foot = footwork.feet[side > 0 ? 0 : 1];

    const x = (foot.ankle.x - place.x) / SCALE;
    const z = (foot.ankle.z - place.z) / SCALE;
    ankle.set(x * cos - z * sin, foot.ankle.y / SCALE, x * sin + z * cos);
    sole.setFromEuler(this.angles.set(foot.pitch, foot.yaw - place.facing, 0));

    const tip = this.placeLow(side);
    ankle.lerp(low, c);
    sole.slerp(turn.setFromEuler(this.angles.set(tip, yaw, 0)), c);
    rig.turn(leg.toes, -lerp(foot.bend, tip, c));

    if (c > DOWN) {
      footwork.put(
        foot,
        place.x + (low.x * cos + low.z * sin) * SCALE,
        place.z + (low.z * cos - low.x * sin) * SCALE,
        planted,
      );
    }

    target.copy(ankle).sub(rig.bone(HIPS).position).applyQuaternion(soFar);
    target.x -= side * HIP;

    const kneeOut = lerp(
      yaw * 0.5 + (foot.yaw - place.facing) * 0.5 + side * 0.08,
      yaw + side * lerp(side > 0 ? FLAT_FOOT.out : HEEL_SEAT.out, 0.18, sneaks),
      c,
    );

    pole.set(Math.sin(kneeOut), 0, Math.cos(kneeOut)).applyQuaternion(soFar);
    rig.reach(leg.thigh, leg.shin, target, pole, SHANK, 'knee');

    turn.copy(rig.bone(leg.thigh).quaternion).multiply(rig.bone(leg.shin).quaternion).invert();
    rig.bone(leg.foot).quaternion.copy(sole).premultiply(soFar).premultiply(turn);
  }

  // How high the middle of the hips is while upright, in metres in the world. Standing, the leg
  // that carries the weight is straight and the other one is relaxed. Walking, the gait knows it.
  private hipsHeight(place: Whereabouts, dt: number): number {
    const { joints } = this;
    const { footwork, weight, beat, went, push } = this.motion;
    const { feet, gait } = footwork;
    const begins = this.strides < 0.05;

    this.strides = lerp(this.strides, footwork.walks ? 1 : 0, 1 - Math.exp(-dt * 16));
    const bears = clamp(0.5 + weight.value / 2, 0, 1);
    let [stands, borne, highest] = [0, 0, Infinity];

    feet.forEach((foot, i) => {
      const joint = joints[i]!;
      if (foot.airborne || footwork.stays(foot, place, beat)) {
        highest = Math.min(highest, foot.highest(joint) - joint.y);
      }

      if (foot.airborne) return;

      const share = 0.001 + (i === 0 ? bears : 1 - bears);
      const aside = Math.hypot(foot.ankle.x - joint.x, foot.ankle.z - joint.z);
      const knee = lerp(STANDING_KNEES[1], STANDING_KNEES[0], share);

      // The heel comes up before a foot that was left behind pulls the hips down further than this.
      stands +=
        share *
        (Math.max(LUNGE, foot.ankle.y + Math.sqrt(Math.max(0, legLength(knee) ** 2 - aside ** 2))) -
          joint.y);

      borne += share;
    });

    if (borne > 0) {
      this.tall =
        this.tall === null
          ? stands / borne
          : lerp(this.tall, stands / borne, 1 - Math.exp(-dt * 14));
    }

    // When the legs change to another step, the hips go over to that a little later.
    const [was, is] = [gait.height(footwork.at(1, beat - went)), gait.height(footwork.at(1, beat))];

    this.walked = begins ? is : is + (this.walked - was) * Math.exp(-dt * 10);
    const wanted =
      lerp(this.tall ?? LUNGE, this.walked, this.strides) - clamp(-push, 0, 14) * 0.002;
    const needed = clamp(wanted - highest, 0, SINKS);

    this.sunk = lerp(this.sunk, needed, 1 - Math.exp(-dt * (needed > this.sunk ? 40 : 9)));
    return wanted - this.sunk;
  }

  // Works out where the ankle is in a crouch, and returns how far the heel is up.
  private placeLow(side: 1 | -1): number {
    const { phase, way, yaw, stride, shuffle, sneaks } = this.motion;
    const steps = smoothstep(0, 0.35, stride);
    const rest = side > 0 ? FLAT_FOOT : HEEL_SEAT;

    // A step starts with the foot in front. The foot stays where it is on the ground for a while,
    // and then swings to the front again.
    const turns = (phase * way) / (Math.PI * 2) - 0.25 + (side < 0 ? 0.5 : 0);
    const part = turns - Math.floor(turns);
    const grounded = part < SNEAK_GROUNDED;
    const swing = Math.max(0, (part - SNEAK_GROUNDED) / (1 - SNEAK_GROUNDED));
    const half = (SNEAK_STEP / SCALE) * SNEAK_GROUNDED;
    const ahead = grounded
      ? lerp(half, -half, part / SNEAK_GROUNDED)
      : lerp(-half, half, smoothstep(0, 1, swing));
    const inAir = Math.sin(swing * Math.PI) * Math.max(steps, shuffle);

    const heelUp =
      (grounded ? smoothstep(0.25, SNEAK_GROUNDED, part) : 1 - smoothstep(0, 0.75, swing)) *
      0.95 *
      steps;

    const tip = lerp(rest.tip, heelUp, sneaks);

    // While the heel is up, the toes stay where they are.
    const flat = lerp(rest.z, SNEAK_AHEAD + ahead * steps, sneaks);
    const x = side * lerp(rest.x, 0.1, sneaks);
    const y = ankleUp(tip) / SCALE + inAir * 0.1 * sneaks;
    const z = flat + ankleAhead(tip) / SCALE;

    this.low.set(x * Math.cos(yaw) + z * Math.sin(yaw), y, z * Math.cos(yaw) - x * Math.sin(yaw));
    return tip;
  }
}
