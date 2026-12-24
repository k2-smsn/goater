// THE SHEPHERD MODEL
// All movements of the shepherd. The shape of the body is in a file of its own. The right hand holds the flashlight.

import * as THREE from 'three';
import type { Player } from '../sim/player.ts';
import { angleDelta, clamp, lerp, smoothstep } from '../sim/maths.ts';
import type { SharedUniforms } from './materials.ts';
import type { Loose, Mauling } from './mauling.ts';
import { Rig } from './rig.ts';
import {
  ARM_L, ARM_R, BONES, CHEST, FOOT_L, FOOT_R, FORE_L, FORE_R, FOREARM, HAT, HEAD, HEM, HIP, HIPS, LEG_L, LEG_R, SHANK, shepherdGeometry, SHIN_L,
  SHIN_R, SOLE, THIGH, TORCH,
} from './shepherdBody.ts';

// How far the toes and the heel are from the ankle.
const TOES = 0.17;
const HEEL = 0.08;
// The flashlight points a little down and inwards, at the place where the light and the eyes meet, in radians.
const POINTS_DOWN = 0.04;
const POINTS_IN = 0.03;
// How far the upper body twists against the hips before the feet have to step round, in radians. While they do, the hips
// turn faster the further they have to go, but never slower than this many radians per second.
const TWIST = 1.5;
const MOST_TWIST = 1.75;
const ROUND_RATE = 7;
const ROUND_SLOWEST = 4;
// THE CROUCH
// Keeping still, the shepherd sits on the right heel with that knee near the ground, and the left knee is up. Sneaking, they
// get up on bent legs and take long, low steps. How high the hips are, how far they are behind the middle, and how far the
// upper body leans, for keeping still and for sneaking.
const CROUCH_HIPS = [0.24, 0.5] as const;
const SIT_BACK = [0.16, 0.14] as const;
const CROUCH_LEAN = [0.45, 0.62] as const;
// Where a foot would stand flat, how far its heel is up, in radians, and how far its knee points out.
const FLAT_FOOT = { x: 0.13, z: 0.15, tip: 0, out: 0.3 };
const HEEL_SEAT = { x: 0.11, z: -0.25, tip: 1, out: 0.3 };
// Metres between two steps, as they are heard, how far ahead of the middle the feet step, and the share of the time that a
// foot stays on the ground. The body goes this far to the side and down with every step.
const SNEAK_STEP = 0.7;
const SNEAK_AHEAD = 0.03;
const SNEAK_GROUNDED = 0.58;
const SNEAK_SWAY = 0.022;
const SNEAK_DIP = 0.02;
// A little larger than life, like the monster.
const SCALE = 1.08;
// How much of the bend of the chest the hem of the shirt follows. The rest of it hangs down.
const HEM_FOLLOWS = 0.3;
// How much of the brightness is left without the flashlight, in the open and while hidden deep in the grass.
const IN_DARK = 0.42;
const HIDDEN = 0.1;

export class ShepherdModel {
  readonly rig: Rig;
  private crouch = 0;
  private stride = 0;
  private lean = 0;
  private aimed = 0;
  private running = 0;
  private inGrass = 0;
  private whistling = 0;
  private hidden = 0;
  // How much out of breath the shepherd is, from 0 to 1, and where they are in a breath.
  private tired = 0;
  private breath = 0;
  // Goes from 1 to 0 after something frightened them.
  private fright = 0;
  // Seconds since they last walked.
  private waited = 0;
  // Where the legs are in their step. It is counted from the distance walked, so the feet do not slide.
  private phase = 0;
  private lastWalked = 0;
  // The direction in the world that the hips face, which is null before the first pose, and the direction that a crouch
  // sits back from. Both stay as they are while the shepherd stands still, so the feet stay in their place.
  private planted: number | null = null;
  private seat = 0;
  // Whether the feet are stepping round to a new direction, and how much the steps show, from 0 to 1.
  private rounding = false;
  private shuffle = 0;
  private readonly target = new THREE.Vector3();
  private readonly pole = new THREE.Vector3();
  private readonly ankle = new THREE.Vector3();
  private readonly swung = [new THREE.Quaternion(), new THREE.Quaternion()] as const;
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
    // The chest turns first and bends after that, so the shepherd bends towards where they look, wherever the hips point.
    for (const bone of [CHEST, HEM]) this.rig.bone(bone).rotation.order = 'YXZ';
  }

  // Grass is how tall the grass is where the shepherd stands, from 0 to 1.
  pose(player: Player, x: number, z: number, facing: number, grass: number, time: number, dt: number): void {
    const { rig } = this;
    const ease = 1 - Math.exp(-dt * 11);
    const speed = player.speed;
    const run = player.gait === 'run' && speed > 3.2 ? 1 : 0;
    this.crouch = lerp(this.crouch, player.crouching ? 1 : 0, ease);
    this.stride = lerp(this.stride, clamp(speed / 2.6, 0, 1), ease);
    this.running = lerp(this.running, run, ease * 0.7);
    this.lean = lerp(this.lean, player.gait === 'run' ? 0.36 : 0.1, ease);
    this.aimed = lerp(this.aimed, player.lightOn ? 1 : 0, ease);
    this.inGrass = lerp(this.inGrass, grass > 0.5 && speed > 0.3 ? 1 : 0, ease * 0.5);
    this.whistling = lerp(this.whistling, player.whistling ? 1 : 0, ease);
    this.hidden = lerp(this.hidden, player.hidden ? 1 : 0, ease * 0.4);
    rig.uniforms.uInDark.value = lerp(IN_DARK, HIDDEN, this.hidden);
    this.tired = clamp(this.tired + (run > 0 ? dt / 4 : -dt / 5), 0, 1);
    this.breath += dt * lerp(1.9, 7.5, this.tired);
    this.fright = Math.max(0, this.fright - dt * 1.6);
    this.waited = speed > 0.2 ? 0 : this.waited + dt;
    // One turn of the phase is two steps, as long as the steps that are heard.
    const stepLength = lerp(lerp(0.8, 1.25, this.running), SNEAK_STEP, this.crouch);
    this.phase += (clamp(player.walked - this.lastWalked, 0, 1) * Math.PI) / stepLength;
    this.lastWalked = player.walked;

    rig.root.position.set(x, rig.lift, z);
    rig.root.rotation.y = facing;
    // The legs follow the way of walking, while the upper body keeps facing the light.
    const legs = speed > 0.3 ? Math.atan2(player.vx, player.vz) - facing : 0;
    const back = Math.cos(legs) < 0;
    const turned = clamp(angleDelta(0, back ? legs + Math.PI : legs), -0.9, 0.9);
    this.planted ??= facing;
    if (speed > 0.3) this.planted = facing + lerp(angleDelta(facing, this.planted), turned, ease * 0.8);
    else this.turnOnTheSpot(facing, dt);
    this.shuffle = lerp(this.shuffle, this.rounding ? 1 : 0, ease * 1.5);
    // While walking, a crouch sits back from where the shepherd looks, or the head would move to the side.
    const seat = speed > 0.3 ? facing : this.rounding || this.crouch < 0.05 ? this.planted : this.seat;
    this.seat += angleDelta(this.seat, seat) * (this.crouch < 0.05 ? 1 : ease);
    const yaw = angleDelta(facing, this.planted);
    this.poseLegs(yaw, angleDelta(facing, this.seat), back ? -1 : 1);
    this.poseBody(yaw, time);
    this.poseArms(yaw);
    rig.sync();
  }

  // How much of a crouch is sneaking, from 0 for keeping still to 1. Turning round takes steps as well.
  private get sneaks(): number {
    return Math.max(smoothstep(0, 0.35, this.stride), this.shuffle);
  }

  // How far the back leans forward because of the crouch, in radians.
  private get bend(): number {
    return this.crouch * lerp(CROUCH_LEAN[0], CROUCH_LEAN[1], this.sneaks);
  }

  // The feet and the hips stay while the upper body follows the aim. Once the aim is further round than a body can twist,
  // the feet step round until the whole body faces the new way.
  private turnOnTheSpot(facing: number, dt: number): void {
    const behind = angleDelta(this.planted!, facing);
    if (Math.abs(behind) > TWIST) this.rounding = true;
    if (!this.rounding) return;
    const least = Math.max(Math.abs(behind) * ROUND_RATE, ROUND_SLOWEST) * dt;
    const step = Math.min(Math.abs(behind), Math.max(least, Math.abs(behind) - MOST_TWIST));
    this.planted! += Math.sign(behind) * step;
    this.phase += step * 3;
    if (Math.abs(behind) - step < 0.02) this.rounding = false;
  }

  private poseLegs(yaw: number, seat: number, way: number): void {
    const { rig, phase, stride, running, crouch: c } = this;
    const shuffle = this.shuffle * (1 - stride);
    const reach = lerp(0.42, 0.72, running) * stride;
    let height = 0;
    for (const [leg, shin, foot, side] of [[LEG_L, SHIN_L, FOOT_L, 1], [LEG_R, SHIN_R, FOOT_R, -1]] as const) {
      const at = phase * way + (side < 0 ? Math.PI : 0);
      const forward = Math.sin(at) * reach + 0.06 * stride * running;
      // The knee bends while the foot is in the air, which is when the leg moves forward.
      const inAir = Math.max(0, Math.cos(at));
      const fold = inAir * (lerp(0.95, 1.65, running) * stride + 0.75 * shuffle) + 0.1 * stride;
      const thigh = -forward - fold * 0.35;
      const shank = thigh + fold;
      // The foot is flat while it carries the shepherd. The toes point up before it lands and down when it pushes off.
      const tip = (Math.max(0, -Math.sin(at)) * 0.55 - Math.max(0, Math.sin(at)) * 0.22) * stride * way;
      const pitch = tip + inAir * 0.25 * stride;
      rig.turn(leg, thigh, 0, side * 0.03);
      rig.turn(shin, shank - thigh, 0, 0);
      rig.turn(foot, pitch - shank, 0, 0);
      const below = Math.max(SOLE * Math.cos(pitch) + TOES * Math.sin(pitch), SOLE * Math.cos(pitch) - HEEL * Math.sin(pitch));
      height = Math.max(height, THIGH * Math.cos(thigh) + SHANK * Math.cos(shank) + below);
    }
    // The hips are as high as the leg that carries them, so that foot is always on the ground. A run has a short flight.
    const flight = Math.cos(phase) ** 2 * 0.05 * running * stride;
    const sneaks = this.sneaks;
    const back = lerp(SIT_BACK[0], SIT_BACK[1], sneaks);
    // The weight is over the foot on the ground, and the body is lowest while both feet carry it.
    const steps = smoothstep(0, 0.35, stride);
    const low = lerp(CROUCH_HIPS[0], CROUCH_HIPS[1], sneaks) + Math.cos((phase * way - 0.25) * 2) * SNEAK_DIP * steps;
    const sway = lerp(Math.sin(phase) * 0.012 * stride, -Math.cos(phase * way) * SNEAK_SWAY * steps, c);
    rig.bone(HIPS).position.set(Math.cos(yaw) * sway - Math.sin(seat) * back * c, lerp(height + flight, low, c), -Math.sin(yaw) * sway - Math.cos(seat) * back * c);
    rig.turn(HIPS, 0, yaw, Math.cos(phase) * 0.035 * stride * (1 - c));
    if (c > 0.001) this.bendLegs(angleDelta(yaw, seat), back, low, way, sway);
  }

  // Moves the legs from standing or walking into the crouch. The feet are placed on the ground, and the knees follow. The
  // seat is measured from the way the hips face.
  private bendLegs(seat: number, back: number, low: number, way: number, sway: number): void {
    const { rig, phase, stride, shuffle, crouch: c, ankle, pole, turn } = this;
    const sneaks = this.sneaks;
    const steps = smoothstep(0, 0.35, stride);
    for (const [leg, shin, foot, side] of [[LEG_L, SHIN_L, FOOT_L, 1], [LEG_R, SHIN_R, FOOT_R, -1]] as const) {
      const rest = side > 0 ? FLAT_FOOT : HEEL_SEAT;
      // A step starts with the foot in front, as it does while walking. The foot stays where it is on the ground for a while,
      // and then swings to the front again.
      const turns = (phase * way) / (Math.PI * 2) - 0.25 + (side < 0 ? 0.5 : 0);
      const part = turns - Math.floor(turns);
      const grounded = part < SNEAK_GROUNDED;
      const swing = Math.max(0, (part - SNEAK_GROUNDED) / (1 - SNEAK_GROUNDED));
      const half = (SNEAK_STEP / SCALE) * SNEAK_GROUNDED;
      const ahead = grounded ? lerp(half, -half, part / SNEAK_GROUNDED) : lerp(-half, half, smoothstep(0, 1, swing));
      const inAir = Math.sin(swing * Math.PI) * Math.max(steps, shuffle);
      const heelUp = (grounded ? smoothstep(0.25, SNEAK_GROUNDED, part) : 1 - smoothstep(0, 0.75, swing)) * 0.95 * steps;
      const tip = lerp(rest.tip, heelUp, sneaks);
      // While the heel is up, the toes stay where they are.
      const flat = lerp(rest.z, SNEAK_AHEAD + ahead * steps, sneaks);
      const x = side * lerp(rest.x, 0.1, sneaks) - sway;
      const y = SOLE * Math.cos(tip) + TOES * Math.sin(tip) + inAir * 0.1 * sneaks;
      const z = flat + TOES * (1 - Math.cos(tip)) + SOLE * Math.sin(tip);
      const upper = rig.bone(leg).rotation.x;
      const lower = upper + rig.bone(shin).rotation.x;
      const pitch = lower + rig.bone(foot).rotation.x;
      ankle.set(side * 0.024, -THIGH * Math.cos(upper) - SHANK * Math.cos(lower), -THIGH * Math.sin(upper) - SHANK * Math.sin(lower));
      ankle.lerp(this.spot.set(x + Math.sin(seat) * back - side * HIP, y - low, z + Math.cos(seat) * back), c);
      rig.reach(leg, shin, ankle, pole.set(side * lerp(0.03, lerp(rest.out, 0.18, sneaks), c), 0, 1).normalize(), SHANK, 'knee');
      turn.copy(rig.bone(leg).quaternion).multiply(rig.bone(shin).quaternion).invert();
      rig.bone(foot).quaternion.setFromEuler(this.angles.set(lerp(pitch, tip, c), 0, 0)).premultiply(turn);
    }
  }

  private poseBody(yaw: number, time: number): void {
    const { rig, phase, stride, bend, crouch: c } = this;
    const heave = this.heave();
    const duck = this.fright ** 2;
    // Standing still for a while, they look around.
    const search = smoothstep(2.5, 4, this.waited) * (1 - this.aimed) * (1 - duck) * Math.sin(time * 0.53) * Math.sin(time * 0.29) * 0.9;
    // The shoulders turn against the hips. With the light on they are held still, so the beam does not swing.
    const twist = Math.sin(phase) * lerp(0.1, 0.14, c) * stride * (1 - this.aimed);
    const lean = this.lean + bend + heave + duck * 0.2;
    rig.turn(CHEST, lean, twist - yaw, Math.sin(phase) * 0.03 * stride * (1 - c));
    rig.turn(HEM, lean * HEM_FOLLOWS, (twist - yaw) * 0.4, 0);
    // In a crouch the face stays up and looks ahead.
    rig.turn(HEAD, -this.lean * 0.6 - bend * 0.9 - heave * 0.6 + duck * 0.22, -twist * 0.8 + search, 0);
  }

  // How far the chest moves with the breath. It gets deeper after a run.
  private heave(): number {
    return Math.sin(this.breath) * lerp(0.015, 0.06, this.tired * (1 - this.running));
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

  private poseArms(yaw: number): void {
    const { rig, phase, stride, running, bend, crouch: c, aimed } = this;
    const duck = this.fright ** 2;
    const swing = Math.sin(phase) * lerp(0.42, 0.72, running) * stride;
    // Keeping still, the arms reach down. Sneaking, the hands stay up in front of the body.
    const hands = this.sneaks;
    // In a crouch, the arms make up for the bend of the back.
    // The arm that holds the flashlight. The forearm makes up for everything the body does, so the flashlight always points
    // along its light.
    rig.turn(ARM_R, lerp(0.05 - swing * 0.9 - bend - c * lerp(0.3, 0.02, hands) + running * 0.05, -0.62 - bend - c * lerp(0.35, 0.15, hands), aimed), 0, -0.14);
    rig.turn(FORE_R, -0.25 - running * 1.25 - c * lerp(0.75, 1, hands), 0, 0);
    this.held.identity();
    for (const bone of [HIPS, CHEST, ARM_R]) this.held.multiply(rig.bone(bone).quaternion);
    this.turn.setFromEuler(this.angles.set(POINTS_DOWN - Math.PI / 2, POINTS_IN, 0));
    rig.bone(FORE_R).quaternion.slerp(this.turn.premultiply(this.held.invert()), aimed);
    // The free arm swings, pushes the grass aside, and goes to the mouth for a whistle.
    rig.turn(ARM_L, 0.02 + swing - bend - c * lerp(0.4, 0.05, hands) - duck * 0.7, 0, 0.13 + duck * 0.2);
    rig.turn(FORE_L, -0.25 - Math.max(0, -swing) * lerp(0.6, 0.25, running) - running * 1.25 - c * lerp(0.45, 1.05, hands) - duck * 1.3, 0, 0);
    const sweep = Math.sin(phase * 0.5) * 0.12;
    this.reachWith(this.inGrass * (1 - running) * (1 - c * 0.6) * (1 - this.whistling), 0.14 + sweep, -0.06, 0.43, 0.7, -0.7, -0.4);
    this.restOnKnee(c * (1 - this.sneaks) * (1 - this.whistling) * (1 - duck) * (1 - smoothstep(0.5, 1, Math.abs(yaw))));
    this.reachWith(this.whistling, -0.17, 0.17, 0.17, 0.75, -0.75, 0.05);
  }

  // Keeping still in a crouch, the free hand lies on the knee that is up.
  private restOnKnee(share: number): void {
    if (share < 0.01) return;
    const { rig, spot } = this;
    rig.root.updateMatrixWorld(true);
    spot.setFromMatrixPosition(rig.bone(SHIN_L).matrixWorld);
    spot.y += 0.1;
    spot.applyMatrix4(this.free.copy(rig.bone(CHEST).matrixWorld).invert()).sub(rig.bone(ARM_L).position);
    this.reachWith(share, spot.x, spot.y, spot.z, 1, 0.1, -0.5);
  }

  // Moves the free hand towards a place, measured from its shoulder, with the elbow pointing the given way.
  private reachWith(share: number, x: number, y: number, z: number, outX: number, outY: number, outZ: number): void {
    if (share < 0.01) return;
    const upper = this.rig.bone(ARM_L);
    const lower = this.rig.bone(FORE_L);
    this.swung[0].copy(upper.quaternion);
    this.swung[1].copy(lower.quaternion);
    this.rig.reach(ARM_L, FORE_L, this.target.set(x, y, z), this.pole.set(outX, outY, outZ), FOREARM);
    upper.quaternion.slerpQuaternions(this.swung[0], upper.quaternion.clone(), share);
    lower.quaternion.slerpQuaternions(this.swung[1], lower.quaternion.clone(), share);
  }

  // THE FALL
  // The shepherd lands on their back with the head away from the monster, kicks, and then lies still.
  fall(mauling: Mauling, x: number, z: number, time: number): void {
    const { rig } = this;
    const hips = rig.bone(HIPS);
    this.stood ??= { hips: hips.position.clone(), facing: rig.root.rotation.y, turns: rig.bones.map((bone) => bone.quaternion.clone()) };
    const { stood } = this;
    const { fallen, struggle, strikes, lifted, jolt } = mauling;
    const shaken = Math.abs(jolt);
    const [left, right] = strikes;
    const still = 1 - struggle;
    const fight = (speed: number, shift: number) => Math.sin(time * speed + shift) * struggle;
    rig.turn(HIPS, -1.52, 0, fight(9, 0) * 0.1);
    // Every strike twists the chest and snaps the head to the side. Lifted by the chest, the head falls back.
    rig.turn(CHEST, 0.1 + struggle * 0.22 - Math.max(left, right) * 0.16 + shaken * 0.16 + lifted * 0.8, jolt * 0.5, jolt * 0.12);
    rig.turn(HEM, 0.05 + struggle * 0.1 + lifted * 0.3, jolt * 0.2, 0);
    rig.turn(HEAD, 0.1 + struggle * 0.3 + shaken * 0.35 - lifted * 0.9, fight(9, 1) * 0.5 * (1 - shaken) + jolt * 0.85 + still * 0.65 * (1 - shaken), 0);
    // The arms are held up against the monster, and drop to the sides at the end.
    rig.turn(ARM_L, lerp(0.02, -1.45, struggle) + fight(15, 0) * 0.5 - shaken * 0.4, 0, lerp(1.15, 0.12, struggle) + shaken * 0.3);
    rig.turn(FORE_L, lerp(-0.35, -0.8, struggle) + fight(13, 2) * 0.3, 0, 0);
    rig.turn(ARM_R, lerp(0.02, -1.35, struggle) + fight(14, 2) * 0.5 - shaken * 0.4, 0, lerp(-0.75, -0.12, struggle) - shaken * 0.3);
    rig.turn(FORE_R, lerp(-0.7, -0.9, struggle) + fight(12, 4) * 0.3, 0, 0);
    rig.turn(LEG_L, lerp(-0.04, -0.75, struggle) + fight(16, 0) * 0.6 - shaken * 0.3, 0, 0.16);
    rig.turn(SHIN_L, lerp(0.08, 1, struggle) + fight(16, 1) * 0.55, 0, 0);
    rig.turn(LEG_R, lerp(-0.42, -0.75, struggle) - fight(16, 0) * 0.6 - shaken * 0.3, -0.5 * still, -0.2);
    rig.turn(SHIN_R, lerp(0.95, 1, struggle) - fight(16, 1) * 0.55, 0, 0);
    rig.turn(FOOT_L, 0.55);
    rig.turn(FOOT_R, 0.4);
    rig.bones.forEach((bone, i) => bone.quaternion.slerpQuaternions(stood.turns[i]!, this.turn.copy(bone.quaternion), fallen));
    hips.position.lerpVectors(stood.hips, this.spot.set(0, 0.14 + Math.sin(shaken * Math.PI) * 0.07 + lifted * 0.05, 0), fallen);
    const around = Math.min(1, fallen * 1.6);
    rig.root.position.set(x, rig.lift, z);
    rig.root.rotation.y = stood.facing + angleDelta(stood.facing, mauling.heading + Math.PI) * around;
    rig.root.updateMatrixWorld(true);
    this.letGo(HAT, mauling.hat, 0.12 + mauling.hat.roll, 0);
    this.letGo(TORCH, mauling.torch, -Math.PI / 2, 0.36 * rig.root.scale.y);
    rig.sync();
  }

  // Lets a part leave the body. The middle is how far it is from its own joint to the point that lands on the place.
  private letGo(index: number, loose: Loose, pitch: number, middle: number): void {
    const { placed, free, spot, turn, size, rig } = this;
    const bone = rig.bone(index);
    const parent = bone.parent!.matrixWorld;
    placed.compose(spot.set(...BONES[index]!.at), turn.identity(), size.set(1, 1, 1)).premultiply(parent);
    placed.decompose(spot, turn, size);
    const heading = loose.heading + (index === TORCH ? loose.roll : 0);
    this.swung[0].setFromEuler(this.angles.set(pitch, heading, 0));
    this.target.set(loose.x - Math.sin(heading) * middle, rig.lift + loose.y, loose.z - Math.cos(heading) * middle);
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
