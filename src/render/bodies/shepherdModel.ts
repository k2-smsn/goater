// THE SHEPHERD MODEL
// All movements of the shepherd. The shape of the body is in a file of its own, and so are the
// places of the feet. The hips carry the weight from foot to foot, and everything above them hangs
// on springs, so it arrives a little late and swings on. The right hand holds the flashlight.

import * as THREE from 'three';
import { angleDelta, clamp, lerp, smoothstep } from '../../sim/maths.ts';
import type { Player } from '../../sim/player.ts';
import { Rng } from '../../sim/rng.ts';
import type { SharedUniforms } from '../light/materials.ts';
import type { Joint } from './foot.ts';
import { Footwork } from './footwork.ts';
import { ankleAhead, ankleUp, legLength } from './gait.ts';
import type { Loose, Mauling } from './mauling.ts';
import { Rig } from './rig.ts';
import {
  ARM_L,
  ARM_R,
  BONES,
  CHEST,
  FOOT_L,
  FOOT_R,
  FORE_L,
  FORE_R,
  FOREARM,
  HAND_L,
  HAT,
  HEAD,
  HEM,
  HIP,
  HIPS,
  LEG_L,
  LEG_R,
  SCALE,
  SHANK,
  SHIN_L,
  SHIN_R,
  SPINE,
  shepherdGeometry,
  TOES_L,
  TOES_R,
  TORCH,
} from './shepherdBody.ts';
import { Spring } from './spring.ts';

// The flashlight points a little down and inwards, at the place where the light and the eyes meet,
// in radians.
const POINTS_DOWN = 0.04;
const POINTS_IN = 0.03;

// How far the upper body twists against the hips in a crouch before the feet have to step round, in
// radians. While they do, the hips turn faster the further they have to go, but never slower than
// this many radians per second.
const TWIST = 1.5;
const MOST_TWIST = 1.75;
const ROUND_RATE = 7;
const ROUND_SLOWEST = 4;

// STANDING AND WALKING
// How far the knees bend while standing, in radians, first of the leg that carries the weight and
// then of the other one.
const STANDING_KNEES = [0.06, 0.3] as const;

// How high the hips stay while one foot is far from the other, and how far they sink at most when a
// leg does not reach the ground, in metres.
const LUNGE = 0.9;
const SINKS = 0.2;

// Standing, the hips turn this share of the way that the upper body turns, and are never further
// away from it than this.
const HIPS_TURN = 0.4;
const HIPS_BEHIND = 1.2;

// Walking, they turn towards the way of the body by this much at most, and never faster than this
// in radians per second. To the side, they could face either way, and only change once the way
// agrees this much better with the other one.
const HIPS_ASIDE = 0.9;
const HIPS_ROUND = 8;
const CLEARLY = 0.2;

// The legs get back in time with the steps that are heard by so much of a step at most with every
// step. They would rather be faster than slower for that, because slow steps are long.
const CATCHES_UP = 0.25;
const WAITS = 0.08;

// The shortest and the longest time in seconds before the weight goes to the other leg while
// standing.
const SHIFTS = [2.6, 5.5] as const;

// THE CROUCH
// Keeping still, the shepherd sits on the right heel with that knee near the ground, and the left
// knee is up. Sneaking, they get up on bent legs and take long, low steps. How high the hips are,
// how far they are behind the middle, and how far the upper body leans, for keeping still and for
// sneaking.
const CROUCH_HIPS = [0.24, 0.5] as const;
const SIT_BACK = [0.16, 0.14] as const;
const CROUCH_LEAN = [0.45, 0.62] as const;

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

// How much of the bend of the chest the hem of the shirt follows. The rest of it hangs down.
const HEM_FOLLOWS = 0.3;

// How much of the brightness is left without the flashlight, in the open and while hidden deep in
// the grass.
const IN_DARK = 0.42;
const HIDDEN = 0.1;

// Where the shepherd is while a picture is drawn. Paces are the steps taken so far, and grass is
// how tall the grass is there, from 0 to 1.
export interface Whereabouts {
  x: number;
  z: number;
  facing: number;
  paces: number;
  grass: number;
}

// The same step within a round of two, so that it is never further than one step away.
function halfRound(steps: number): number {
  return steps - Math.round(steps / 2) * 2;
}

export class ShepherdModel {
  readonly rig: Rig;

  private readonly footwork = new Footwork();
  private crouch = 0;

  // How much of a step the body makes, for walking upright and for sneaking, and how fast it walks,
  // all from 0 to 1.
  private moving = 0;
  private stride = 0;
  private fast = 0;
  private aimed = 0;
  private inGrass = 0;
  private hidden = 0;

  // How much out of breath the shepherd is, from 0 to 1, and where they are in a breath.
  private tired = 0;
  private breath = 0;

  // Goes from 1 to 0 after something frightened them.
  private fright = 0;

  // Seconds since they last walked.
  private waited = 0;

  // THE STEPS
  // The step the legs are in. It stops with the last step, so nothing jumps while the body settles.
  // The body swings with it, and comes after when the legs change to another step.
  private beat = 0;
  private swings = 0;

  // How many steps were heard, how far the legs are ahead of that, and how far they went and jumped
  // since the last picture.
  private heard = 0;
  private shift = 0;
  private went = 0;
  private slips = 0;
  private pace = 1;

  // Whether they run, from 0 to 1, how much of the height of the hips comes from walking, and how
  // high the walk has them.
  private runs = 0;
  private strides = 0;
  private walked = 0;

  // Whether the hips face away from where the body goes.
  private backs = false;

  // Turning round in a crouch takes steps as well, although nobody walks.
  private turnedRound = 0;

  // How well the way of walking agrees with the way the shepherd faces, from 1 for ahead to -1 for
  // backwards.
  private ahead = 1;

  // How hard the shepherd starts or stops, in metres per second squared, and how fast they turn, in
  // radians per second.
  private push = 0;
  private turning = 0;
  private lastX = 0;
  private lastZ = 0;

  // Where they were in the last picture, and how fast they really go, in metres per second.
  private wasX = 0;
  private wasZ = 0;
  private goesX = 0;
  private goesZ = 0;
  private lastFacing: number | null = null;

  // The direction in the world that the hips face, which is null before the first pose, and the
  // direction that a crouch sits back from.
  private planted: number | null = null;
  private seat = 0;

  // How high the hips are while standing, which is null before the first pose, and how far they are
  // below their usual height because a leg would not reach the ground otherwise.
  private tall: number | null = null;
  private sunk = 0;

  // Where both legs start.
  private readonly joints: readonly [Joint, Joint] = [
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 0, z: 0 },
  ];

  // Whether the feet are stepping round in a crouch, and how much the steps show, from 0 to 1.
  private rounding = false;
  private shuffle = 0;

  // WHAT HANGS ON SPRINGS
  private readonly lean = new Spring(9, 0.45);
  private readonly lag = new Spring(15, 0.7);
  private readonly nod = new Spring(10, 0.5);
  private readonly gaze = new Spring(2.6, 0.8);
  private readonly offsetX = new Spring(8, 0.7);
  private readonly offsetZ = new Spring(8, 0.7);
  private readonly armL = new Spring(12, 0.42);
  private readonly armR = new Spring(12, 0.42);
  private readonly foreL = new Spring(13, 0.42);
  private readonly foreR = new Spring(13, 0.42);
  private readonly handL = new Spring(17, 0.35);
  private readonly splay = new Spring(9, 0.4);
  private readonly hem = new Spring(10, 0.3);

  // Which leg carries the weight while standing, from 1 for the left one to -1 for the right one.
  private readonly weight = new Spring(3.4, 0.75);
  private readonly springs = [
    this.lean,
    this.lag,
    this.nod,
    this.gaze,
    this.offsetX,
    this.offsetZ,
    this.armL,
    this.armR,
    this.foreL,
    this.foreR,
    this.handL,
    this.splay,
    this.hem,
    this.weight,
  ];
  private carrier = 1;
  private untilShift = 1;
  private readonly rng = new Rng(3);

  // The chest leans this far forward, and the hips and the chest turn this far away from the aim,
  // in radians.
  private chestPitch = 0;
  private hipsYaw = 0;
  private hipsRoll = 0;
  private chestYaw = 0;
  private readonly target = new THREE.Vector3();
  private readonly pole = new THREE.Vector3();
  private readonly ankles = [new THREE.Vector3(), new THREE.Vector3()] as const;
  private readonly low = new THREE.Vector3();
  private readonly soles = [new THREE.Quaternion(), new THREE.Quaternion()] as const;
  private readonly swung = [new THREE.Quaternion(), new THREE.Quaternion()] as const;
  private readonly soFar = new THREE.Quaternion();

  // How the shepherd stood when the monster caught them, which the fall starts from.
  private stood: { hips: THREE.Vector3; facing: number; turns: THREE.Quaternion[] } | null = null;
  private readonly placed = new THREE.Matrix4();
  private readonly free = new THREE.Matrix4();
  private readonly spot = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly held = new THREE.Quaternion();
  private readonly size = new THREE.Vector3();
  private readonly angles = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(shared: SharedUniforms) {
    this.rig = new Rig(BONES, shepherdGeometry(), shared);
    this.rig.uniforms.uRim.value = 0.1;
    this.rig.uniforms.uHaze.value = 0.35;
    this.rig.root.scale.setScalar(SCALE);
  }

  pose(player: Player, place: Whereabouts, time: number, dt: number): void {
    const { rig } = this;
    const { x, z, facing } = place;
    const ease = 1 - Math.exp(-dt * 11);

    this.measure(player, x, z, dt);
    const speed = Math.hypot(this.goesX, this.goesZ);
    const walks = speed > 0.3;

    this.crouch = lerp(this.crouch, player.crouching ? 1 : 0, ease);
    this.stride = lerp(this.stride, clamp(speed / 2.6, 0, 1), ease);
    this.moving = lerp(this.moving, walks ? 1 : 0, ease);
    this.fast = lerp(this.fast, clamp((speed - 1.4) / 4, 0, 1), ease);
    this.aimed = lerp(this.aimed, player.lightOn ? 1 : 0, ease);
    this.inGrass = lerp(this.inGrass, place.grass > 0.5 && walks ? 1 : 0, ease * 0.5);
    this.hidden = lerp(this.hidden, player.hidden ? 1 : 0, ease * 0.4);
    rig.uniforms.uInDark.value = lerp(IN_DARK, HIDDEN, this.hidden);

    const runs = player.gait === 'run' && player.speed > 3.2;
    this.tired = clamp(this.tired + (runs ? dt / 4 : -dt / 5), 0, 1);
    this.breath += dt * lerp(1.9, 7.5, this.tired);
    this.fright = Math.max(0, this.fright - dt * 1.6);
    this.waited = speed > 0.2 ? 0 : this.waited + dt;
    if (player.moving) {
      this.runs = lerp(this.runs, player.gait === 'run' ? 1 : 0, 1 - Math.exp(-dt * 9));
    }

    this.countSteps(player, place, walks, dt);

    rig.root.position.set(x, rig.lift, z);
    rig.root.rotation.y = facing;
    this.feel(player, facing, dt);

    // The hips follow the way of walking, while the upper body keeps facing the light.
    const legs = walks ? Math.atan2(this.goesX, this.goesZ) - facing : 0;

    if (walks) this.ahead = lerp(this.ahead, Math.cos(legs), ease);
    this.turnHips(player, facing, walks, legs, dt);
    this.shuffle = lerp(this.shuffle, this.rounding ? 1 : 0, ease * 1.5);

    // While walking, a crouch sits back from where the shepherd looks, or the head would move to
    // the side.
    const seat = walks ? facing : this.rounding || this.crouch < 0.05 ? this.planted! : this.seat;

    this.seat += angleDelta(this.seat, seat) * (this.crouch < 0.05 ? 1 : ease);
    const yaw = angleDelta(facing, this.planted!);

    this.poseLegs(
      player,
      place,
      yaw,
      angleDelta(facing, this.seat),
      walks && this.backs ? -1 : 1,
      dt,
    );

    this.poseBody(time, dt);
    this.poseArms(yaw, dt);
    rig.sync();
  }

  // A foot lands with every step that is heard. When a walk begins or turns, another step can fit
  // the feet better. The legs change to that at once, and get back in time with the sound over the
  // next steps.
  private countSteps(player: Player, place: Whereabouts, walks: boolean, dt: number): void {
    const { footwork, goesX, goesZ } = this;
    const heard = clamp(place.paces - this.heard, 0, 1);

    this.heard = place.paces;
    this.slips = 0;
    this.went = 0;

    if (walks) {
      if (this.crouch < 0.5 && footwork.walks) {
        this.slips = footwork.turned(place.x, place.z, goesX, goesZ);
      } else if (this.crouch < 0.5 && player.moving) {
        this.slips = halfRound(
          footwork.fits(place.x, place.z, goesX, goesZ) - place.paces - this.shift,
        );
      }

      this.shift += this.slips;
      const faster = clamp(Math.round(this.shift + 0.35) - this.shift, -WAITS, CATCHES_UP);

      this.shift += faster * heard;
      this.went = heard * (1 + faster);
      this.pace = player.paceLength / (1 + faster);
      this.beat = place.paces + this.shift;
    }

    this.swings = this.beat + halfRound(this.swings + this.went - this.beat) * Math.exp(-dt * 8);
  }

  // Finds out how fast the body really goes. With something in the way, that is less than the
  // shepherd wants.
  private measure(player: Player, x: number, z: number, dt: number): void {
    const [wentX, wentZ] = [x - this.wasX, z - this.wasZ];
    this.wasX = x;
    this.wasZ = z;

    const jumped = this.planted === null || Math.hypot(wentX, wentZ) > 1.5;
    const share = jumped ? 1 : 1 - Math.exp(-dt * 90);
    const step = Math.max(dt, 0.001);

    this.goesX = lerp(this.goesX, jumped ? player.vx : wentX / step, share);
    this.goesZ = lerp(this.goesZ, jumped ? player.vz : wentZ / step, share);
  }

  // Finds out how hard the shepherd starts, stops and turns. All springs are pushed by that.
  private feel(player: Player, facing: number, dt: number): void {
    const [sin, cos] = [Math.sin(facing), Math.cos(facing)];
    const step = Math.max(dt, 0.001);
    const push = ((player.vx - this.lastX) * sin + (player.vz - this.lastZ) * cos) / step;

    this.push = lerp(this.push, clamp(push, -16, 16), 1 - Math.exp(-dt * 20));
    this.lastX = player.vx;
    this.lastZ = player.vz;

    const turned = angleDelta(this.lastFacing ?? facing, facing);
    this.lastFacing = facing;
    this.turning = lerp(this.turning, clamp(turned / step, -10, 10), 1 - Math.exp(-dt * 20));

    // The chest comes round a moment after the head. The flashlight allows less of that.
    const most = lerp(0.6, 0.22, this.aimed);

    this.lag.value = clamp(this.lag.value - turned, -most, most);
    this.lag.follow(0, dt, lerp(15, 24, this.aimed));

    const standing = (1 - this.moving) * (1 - this.crouch);
    this.untilShift -= dt;
    if (this.untilShift < 0) {
      this.carrier = -this.carrier;
      this.untilShift = this.rng.range(...SHIFTS);
    }

    this.weight.follow(this.carrier * standing, dt, lerp(9, 3.4, standing));
  }

  // How much of a crouch is sneaking, from 0 for keeping still to 1. Turning round takes steps as
  // well.
  private get sneaks(): number {
    return Math.max(smoothstep(0, 0.35, this.stride), this.shuffle);
  }

  // How far the back leans forward because of the crouch, in radians.
  private get bend(): number {
    return this.crouch * lerp(CROUCH_LEAN[0], CROUCH_LEAN[1], this.sneaks);
  }

  // Where the legs are in their step while sneaking.
  private get phase(): number {
    return (this.beat + 0.5) * Math.PI + this.turnedRound;
  }

  private turnHips(player: Player, facing: number, walks: boolean, legs: number, dt: number): void {
    if (this.planted === null) {
      this.planted = facing;
      this.seat = facing;
    }

    if (walks) {
      const along = Math.cos(legs);
      if (this.moving < 0.2 || Math.abs(along) > CLEARLY) this.backs = along < 0;

      const turned = clamp(
        angleDelta(0, this.backs ? legs + Math.PI : legs),
        -HIPS_ASIDE,
        HIPS_ASIDE,
      );

      const most = HIPS_ROUND * dt;
      this.planted += clamp(
        angleDelta(this.planted, facing + turned) * (1 - Math.exp(-dt * 9)),
        -most,
        most,
      );

      this.planted = facing + clamp(angleDelta(facing, this.planted), -HIPS_BEHIND, HIPS_BEHIND);
      this.rounding = false;
    } else if (player.crouching) {
      this.turnOnTheSpot(facing, dt);
    } else {
      // Standing, the hips turn a part of the way with the upper body. The knees and the feet allow
      // that much.
      this.rounding = false;

      const { stands } = this.footwork;
      this.planted +=
        angleDelta(this.planted, stands + angleDelta(stands, facing) * HIPS_TURN) *
        (1 - Math.exp(-dt * 8));
      this.planted = facing + clamp(angleDelta(facing, this.planted), -HIPS_BEHIND, HIPS_BEHIND);
    }
  }

  // In a crouch, the feet and the hips stay while the upper body follows the aim. Once the aim is
  // further round than a body can twist, the feet step round until the whole body faces the new
  // way.
  private turnOnTheSpot(facing: number, dt: number): void {
    const behind = angleDelta(this.planted!, facing);
    if (Math.abs(behind) > TWIST) this.rounding = true;
    if (!this.rounding) return;

    const least = Math.max(Math.abs(behind) * ROUND_RATE, ROUND_SLOWEST) * dt;
    const step = Math.min(Math.abs(behind), Math.max(least, Math.abs(behind) - MOST_TWIST));

    this.planted! += Math.sign(behind) * step;
    this.turnedRound += step * 3;
    if (Math.abs(behind) - step < 0.02) this.rounding = false;
  }

  // THE LEGS
  // The hips are placed first, as high as the leg on the ground holds them. Then the feet follow,
  // and the knees come last.
  private poseLegs(
    player: Player,
    place: Whereabouts,
    yaw: number,
    seat: number,
    way: number,
    dt: number,
  ): void {
    const {
      rig,
      swings,
      moving,
      fast,
      weight,
      crouch: c,
      ankles,
      soles,
      pole,
      target,
      turn,
      footwork,
      joints,
    } = this;

    const { feet, gait } = footwork;
    const [sin, cos] = [Math.sin(place.facing), Math.cos(place.facing)];
    const upright = 1 - c;

    const body = {
      x: place.x,
      z: place.z,
      facing: place.facing,
      heading: this.planted!,
      vx: this.goesX,
      vz: this.goesZ,
      backwards: this.backs,
      paces: this.beat,
      slips: this.slips,
      paceLength: this.pace,
      runs: this.runs,
      stops: !player.moving,
    };

    // Something else puts the feet down in a crouch.
    if (c < DOWN) footwork.begin(body);
    else footwork.stands = this.planted!;

    // The leg that swings ahead takes its side of the hips along, and the hips sink on that side.
    this.hipsYaw = yaw - Math.cos(swings * Math.PI) * gait.turns * this.ahead * moving * upright;
    this.hipsRoll =
      (Math.sin(swings * Math.PI) * gait.tips * moving + weight.value * 0.085) * upright;

    // Standing, the body rests over both feet, also while one of them still has to come after.
    const [middleX, middleZ] = [
      (feet[0].x + feet[1].x) / 2 - place.x,
      (feet[0].z + feet[1].z) / 2 - place.z,
    ];

    const still = (0.6 * (1 - moving)) / SCALE;
    const offX = this.offsetX.follow(clamp(middleX * cos - middleZ * sin, -0.18, 0.18) * still, dt);
    const offZ = this.offsetZ.follow(clamp(middleX * sin + middleZ * cos, -0.18, 0.18) * still, dt);
    const sway =
      Math.sin(swings * Math.PI) * lerp(0.03, 0.014, fast) * moving + weight.value * 0.045;
    const hips = rig.bone(HIPS);

    hips.position.set(offX + Math.cos(yaw) * sway, 0, offZ - Math.sin(yaw) * sway);
    this.lean.follow(
      lerp(
        0.075 +
          clamp(this.stride * 2.6 * this.ahead * 0.055, -0.1, 0.32) +
          fast * 0.12 * this.ahead +
          this.push * 0.016,
        0.1,
        c,
      ),
      dt,
    );

    this.tilt(hips.quaternion, this.lean.value * 0.4 * upright, this.hipsYaw, this.hipsRoll);
    joints.forEach((joint, i) => {
      target
        .set(i === 0 ? HIP : -HIP, 0, 0)
        .applyQuaternion(hips.quaternion)
        .add(hips.position)
        .multiplyScalar(SCALE);

      Object.assign(joint, {
        x: place.x + target.x * cos + target.z * sin,
        y: target.y,
        z: place.z + target.z * cos - target.x * sin,
      });
    });

    const high = this.hipsHeight(place, dt);
    for (const joint of joints) joint.y += high;
    if (c < DOWN) footwork.update(body, joints, dt);

    feet.forEach((foot, i) => {
      const [x, z] = [(foot.ankle.x - place.x) / SCALE, (foot.ankle.z - place.z) / SCALE];
      ankles[i]!.set(x * cos - z * sin, foot.ankle.y / SCALE, x * sin + z * cos);
      soles[i]!.setFromEuler(this.angles.set(foot.pitch, foot.yaw - place.facing, 0));
    });

    // The crouch. The weight is over the foot on the ground, and the body is lowest while both feet
    // carry it.
    const { sneaks, phase, stride } = this;
    const back = lerp(SIT_BACK[0], SIT_BACK[1], sneaks);
    const steps = smoothstep(0, 0.35, stride);
    const low =
      lerp(CROUCH_HIPS[0], CROUCH_HIPS[1], sneaks) +
      Math.cos((phase * way - 0.25) * 2) * SNEAK_DIP * steps;
    const lowSway = -Math.cos(phase * way) * SNEAK_SWAY * steps;

    hips.position.set(
      lerp(hips.position.x, Math.cos(yaw) * lowSway - Math.sin(seat) * back, c),
      lerp(high / SCALE, low, c),
      lerp(hips.position.z, -Math.sin(yaw) * lowSway - Math.cos(seat) * back, c),
    );

    this.soFar.copy(hips.quaternion).invert();
    for (const [i, leg, shin, sole, toes, side] of [
      [0, LEG_L, SHIN_L, FOOT_L, TOES_L, 1],
      [1, LEG_R, SHIN_R, FOOT_R, TOES_R, -1],
    ] as const) {
      const foot = feet[i];
      const tip = this.placeLow(side, way, yaw);

      ankles[i].lerp(this.low, c);
      soles[i].slerp(turn.setFromEuler(this.angles.set(tip, yaw, 0)), c);
      rig.turn(toes, -lerp(foot.bend, tip, c));

      if (c > DOWN) {
        footwork.put(
          foot,
          place.x + (this.low.x * cos + this.low.z * sin) * SCALE,
          place.z + (this.low.z * cos - this.low.x * sin) * SCALE,
          this.planted!,
        );
      }

      target.copy(ankles[i]).sub(hips.position).applyQuaternion(this.soFar);
      target.x -= side * HIP;

      const out = lerp(
        yaw * 0.5 + (foot.yaw - place.facing) * 0.5 + side * 0.08,
        yaw + side * lerp(side > 0 ? FLAT_FOOT.out : HEEL_SEAT.out, 0.18, sneaks),
        c,
      );

      rig.reach(
        leg,
        shin,
        target,
        pole.set(Math.sin(out), 0, Math.cos(out)).applyQuaternion(this.soFar),
        SHANK,
        'knee',
      );

      turn.copy(rig.bone(leg).quaternion).multiply(rig.bone(shin).quaternion).invert();
      rig.bone(sole).quaternion.copy(soles[i]).premultiply(this.soFar).premultiply(turn);
    }
  }

  // How high the middle of the hips is while upright, in metres in the world. Standing, the leg
  // that carries the weight is straight and the other one is relaxed. Walking, the gait knows it.
  private hipsHeight(place: Whereabouts, dt: number): number {
    const { footwork, joints, weight } = this;
    const { feet, gait } = footwork;
    const begins = this.strides < 0.05;

    this.strides = lerp(this.strides, footwork.walks ? 1 : 0, 1 - Math.exp(-dt * 16));
    const bears = clamp(0.5 + weight.value / 2, 0, 1);
    let [stands, borne, highest] = [0, 0, Infinity];

    feet.forEach((foot, i) => {
      const joint = joints[i]!;
      if (foot.airborne || footwork.stays(foot, place, this.beat)) {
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
    const [was, is] = [
      gait.height(footwork.at(1, this.beat - this.went)),
      gait.height(footwork.at(1, this.beat)),
    ];

    this.walked = begins ? is : is + (this.walked - was) * Math.exp(-dt * 10);
    const wanted =
      lerp(this.tall ?? LUNGE, this.walked, this.strides) - clamp(-this.push, 0, 14) * 0.002;
    const needed = clamp(wanted - highest, 0, SINKS);

    this.sunk = lerp(this.sunk, needed, 1 - Math.exp(-dt * (needed > this.sunk ? 40 : 9)));
    return wanted - this.sunk;
  }

  // Works out where the ankle is in a crouch, and returns how far the heel is up.
  private placeLow(side: 1 | -1, way: number, yaw: number): number {
    const { phase, stride, shuffle, sneaks } = this;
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

  // THE UPPER BODY

  // Turns first and leans after that, so a body always leans the way it looks, wherever its hips
  // point.
  private tilt(
    result: THREE.Quaternion,
    pitch: number,
    yaw: number,
    roll: number,
  ): THREE.Quaternion {
    this.angles.set(pitch, yaw, roll, 'XYZ');
    result.setFromEuler(this.angles);
    this.angles.order = 'YXZ';

    return result;
  }

  // Gives a bone a direction that is measured from the whole body. Its parent has the direction in
  // soFar, turned back.
  private face(bone: number, pitch: number, yaw: number, roll: number): void {
    const { turn, soFar } = this;
    this.tilt(turn, pitch, yaw, roll);
    this.rig.bone(bone).quaternion.copy(turn).premultiply(soFar);
  }

  private poseBody(time: number, dt: number): void {
    const { swings, moving, fast, bend, aimed, push, crouch: c } = this;
    const upright = 1 - c;
    const lean = this.lean.value;
    const heave = this.heave();
    const duck = this.fright ** 2;

    // Standing still for a while, they look around, and the shoulders come along a little later.
    const search =
      smoothstep(2.5, 4, this.waited) *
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
        this.ahead *
        moving *
        upright *
        lerp(1, 0.45, aimed) +
      Math.sin(this.phase) * 0.14 * this.stride * (1 - aimed) * c;

    const roll = -Math.sin(swings * Math.PI) * 0.05 * moving * upright - this.weight.value * 0.06;
    this.chestYaw = this.lag.value + twist + this.gaze.value;
    this.chestPitch = lean + bend + heave + duck * 0.2;

    // The shirt hangs from the waist and swings after the body.
    const hanging = this.hem.follow(clamp(push * 0.016, -0.2, 0.2) - this.turning * 0.004, dt);

    this.face(
      HEM,
      (lean + bend) * HEM_FOLLOWS + hanging,
      lerp(this.hipsYaw, this.chestYaw, 0.4),
      this.hipsRoll * 0.6,
    );

    // The back bends in two places, so it is a curve.
    this.face(
      SPINE,
      lean * lerp(0.7, 1, c) + bend + heave * 0.3,
      lerp(this.hipsYaw, this.chestYaw, 0.5),
      roll * 0.3,
    );

    this.soFar.copy(this.turn).invert();
    this.face(CHEST, this.chestPitch, this.chestYaw, roll);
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
        this.angles.set(
          pitch,
          search + this.chestYaw * 0.12,
          roll * 0.3 + this.weight.value * 0.035,
        ),
      )
      .premultiply(this.soFar);
  }

  // How far the chest moves with the breath. It gets deeper after a run.
  private heave(): number {
    return Math.sin(this.breath) * lerp(0.018, 0.06, this.tired * (1 - this.fast));
  }

  // Lets the shepherd duck for a moment. The strength goes from 0 to 1.
  flinch(strength: number): void {
    this.fright = Math.max(this.fright, strength);
  }

  // How hard they breathe out right now, from 0 to 1.
  get puffs(): number {
    return smoothstep(0.35, 0.8, this.tired) * Math.max(0, Math.sin(this.breath + 0.6));
  }

  mouth(place: THREE.Vector3): THREE.Vector3 {
    return place.set(0, 0.05, 0.14).applyMatrix4(this.rig.bone(HEAD).matrixWorld);
  }

  // The arms hang down from the shoulders, whatever the back does. The upper arm swings first, then
  // the lower arm and then the hand.
  private poseArms(yaw: number, dt: number): void {
    const { rig, swings, moving, fast, push, turning, aimed, chestPitch, crouch: c } = this;
    const duck = this.fright ** 2;
    const hands = this.sneaks;

    // Each arm swings against the leg on its side. Starting leaves the arms behind, and stopping
    // lets them swing on.
    const swing =
      Math.cos((swings + 0.14) * Math.PI) * lerp(0.26, 0.72, fast) * moving * this.ahead;
    const sneak = Math.sin(this.phase) * 0.42 * this.stride;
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
    const sweep = Math.sin(this.phase * 0.5) * 0.12;

    this.reachWith(
      this.inGrass * (1 - smoothstep(0.6, 0.9, fast)) * (1 - c * 0.6),
      0.14 + sweep,
      -0.06,
      0.43,
      0.7,
      -0.7,
      -0.4,
    );

    const onKnee = c * (1 - this.sneaks) * (1 - duck) * (1 - smoothstep(0.5, 1, Math.abs(yaw)));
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
      .applyMatrix4(this.free.copy(rig.bone(CHEST).matrixWorld).invert())
      .sub(rig.bone(ARM_L).position);
    this.reachWith(share, spot.x, spot.y, spot.z, 1, 0.1, -0.5);
  }

  // Moves the free hand towards a place, measured from its shoulder, with the elbow pointing the
  // given way.
  private reachWith(
    share: number,
    x: number,
    y: number,
    z: number,
    outX: number,
    outY: number,
    outZ: number,
  ): void {
    if (share < 0.01) return;

    const upper = this.rig.bone(ARM_L);
    const lower = this.rig.bone(FORE_L);

    this.swung[0].copy(upper.quaternion);
    this.swung[1].copy(lower.quaternion);

    this.rig.reach(
      ARM_L,
      FORE_L,
      this.target.set(x, y, z),
      this.pole.set(outX, outY, outZ),
      FOREARM,
    );

    upper.quaternion.slerpQuaternions(this.swung[0], upper.quaternion.clone(), share);
    lower.quaternion.slerpQuaternions(this.swung[1], lower.quaternion.clone(), share);
  }

  // THE FALL
  // The shepherd lands on their back with the head away from the monster, kicks, and then lies
  // still.
  fall(mauling: Mauling, x: number, z: number, time: number): void {
    const { rig } = this;
    const hips = rig.bone(HIPS);

    this.stood ??= {
      hips: hips.position.clone(),
      facing: rig.root.rotation.y,
      turns: rig.bones.map((bone) => bone.quaternion.clone()),
    };

    const { stood } = this;
    const { fallen, struggle, strikes, lifted, jolt } = mauling;
    const shaken = Math.abs(jolt);
    const [left, right] = strikes;
    const still = 1 - struggle;
    const fight = (speed: number, shift: number) => Math.sin(time * speed + shift) * struggle;

    rig.turn(HIPS, -1.52, 0, fight(9, 0) * 0.1);

    // Every strike twists the chest and snaps the head to the side. Lifted by the chest, the head
    // falls back.
    const curl =
      0.1 + struggle * 0.22 - Math.max(left, right) * 0.16 + shaken * 0.16 + lifted * 0.8;

    rig.turn(SPINE, curl * 0.5, jolt * 0.2, jolt * 0.06);
    rig.turn(CHEST, curl * 0.5, jolt * 0.3, jolt * 0.06);
    rig.turn(HAND_L, -0.3 - struggle * 0.2 + fight(17, 3) * 0.4);
    rig.turn(HEM, 0.05 + struggle * 0.1 + lifted * 0.3, jolt * 0.2, 0);

    rig.turn(
      HEAD,
      0.1 + struggle * 0.3 + shaken * 0.35 - lifted * 0.9,
      fight(9, 1) * 0.5 * (1 - shaken) + jolt * 0.85 + still * 0.65 * (1 - shaken),
      0,
    );

    // The arms are held up against the monster, and drop to the sides at the end.
    rig.turn(
      ARM_L,
      lerp(0.02, -1.45, struggle) + fight(15, 0) * 0.5 - shaken * 0.4,
      0,
      lerp(1.15, 0.12, struggle) + shaken * 0.3,
    );

    rig.turn(FORE_L, lerp(-0.35, -0.8, struggle) + fight(13, 2) * 0.3, 0, 0);
    rig.turn(
      ARM_R,
      lerp(0.02, -1.35, struggle) + fight(14, 2) * 0.5 - shaken * 0.4,
      0,
      lerp(-0.75, -0.12, struggle) - shaken * 0.3,
    );

    rig.turn(FORE_R, lerp(-0.7, -0.9, struggle) + fight(12, 4) * 0.3, 0, 0);
    rig.turn(LEG_L, lerp(-0.04, -0.75, struggle) + fight(16, 0) * 0.6 - shaken * 0.3, 0, 0.16);
    rig.turn(SHIN_L, lerp(0.08, 1, struggle) + fight(16, 1) * 0.55, 0, 0);

    rig.turn(
      LEG_R,
      lerp(-0.42, -0.75, struggle) - fight(16, 0) * 0.6 - shaken * 0.3,
      -0.5 * still,
      -0.2,
    );

    rig.turn(SHIN_R, lerp(0.95, 1, struggle) - fight(16, 1) * 0.55, 0, 0);
    rig.turn(FOOT_L, 0.55);
    rig.turn(FOOT_R, 0.4);
    rig.turn(TOES_L, 0);
    rig.turn(TOES_R, 0);

    rig.bones.forEach(({ quaternion }, i) => {
      quaternion.slerpQuaternions(stood.turns[i]!, this.turn.copy(quaternion), fallen);
    });

    hips.position.lerpVectors(
      stood.hips,
      this.spot.set(0, 0.14 + Math.sin(shaken * Math.PI) * 0.07 + lifted * 0.05, 0),
      fallen,
    );

    const around = Math.min(1, fallen * 1.6);
    rig.root.position.set(x, rig.lift, z);
    rig.root.rotation.y =
      stood.facing + angleDelta(stood.facing, mauling.heading + Math.PI) * around;
    rig.root.updateMatrixWorld(true);
    this.letGo(HAT, mauling.hat, 0.12 + mauling.hat.roll, 0);
    this.letGo(TORCH, mauling.torch, -Math.PI / 2, 0.36 * rig.root.scale.y);
    rig.sync();
  }

  // Lets a part leave the body. The middle is how far it is from its own joint to the point that
  // lands on the place.
  private letGo(index: number, loose: Loose, pitch: number, middle: number): void {
    const { placed, free, spot, turn, size, rig } = this;
    const bone = rig.bone(index);
    const parent = bone.parent!.matrixWorld;

    placed
      .compose(spot.set(...BONES[index]!.at), turn.identity(), size.set(1, 1, 1))
      .premultiply(parent);
    placed.decompose(spot, turn, size);

    const heading = loose.heading + (index === TORCH ? loose.roll : 0);
    this.swung[0].setFromEuler(this.angles.set(pitch, heading, 0));

    this.target.set(
      loose.x - Math.sin(heading) * middle,
      rig.lift + loose.y,
      loose.z - Math.cos(heading) * middle,
    );

    spot.lerp(this.target, loose.free);
    turn.slerp(this.swung[0], loose.free);
    free.compose(spot, turn, size).premultiply(placed.copy(parent).invert());
    free.decompose(bone.position, bone.quaternion, bone.scale);
  }

  // Puts everything back in its place for a new night.
  standUp(): void {
    this.stood = null;
    this.planted = null;
    this.rounding = false;
    this.lastFacing = null;
    this.tall = null;
    this.sunk = 0;
    this.strides = 0;
    this.runs = 0;
    this.footwork.forget();

    for (const spring of this.springs) spring.rest();
    for (const index of [HAT, TORCH]) {
      const bone = this.rig.bone(index);
      bone.position.set(...BONES[index]!.at);
      bone.quaternion.identity();
      bone.scale.set(1, 1, 1);
    }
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
}
