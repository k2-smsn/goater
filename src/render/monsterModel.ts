// THE MONSTER MODEL
// A small starved figure on all fours with the horns of a goat. From a distance only the horns and the back show. Up
// close the ribs stand out, the elbows and knees point the wrong way, the hands are hands, and the jaw opens too far.

import * as THREE from 'three';
import { angleDelta, approach, clamp, headingOf, lerp, smoothstep } from '../sim/maths.ts';
import { bobHeight, type Monster } from '../sim/monster.ts';
import { horn } from './goatModel.ts';
import type { SharedUniforms } from './materials.ts';
import { Rig, type BoneSpec } from './rig.ts';
import { ball, limb, merge, skin, type Rgb, type Ring, type Vec } from './shapes.ts';

const PELVIS = 0;
const BELLY = 1;
const CHEST = 2;
const NECK = 3;
const HEAD = 4;
const JAW = 5;
const ARMS = [6, 9] as const;
const LEGS = [12, 15] as const;
// Each limb has three bones in a row: the upper part, the lower part, and the hand or foot.
const UPPER_ARM = 0.34;
const FOREARM = 0.35;
const THIGH = 0.4;
const SHANK = 0.4;

const BONES: BoneSpec[] = [
  { parent: -1, at: [0, 0.43, -0.3] },
  { parent: PELVIS, at: [0, 0.03, 0.12] },
  { parent: BELLY, at: [0, 0.02, 0.2] },
  { parent: CHEST, at: [0, 0.05, 0.34] },
  { parent: NECK, at: [0, 0.02, 0.17] },
  { parent: HEAD, at: [0, -0.035, 0.03] },
  { parent: CHEST, at: [0.17, 0.02, 0.26] },
  { parent: ARMS[0], at: [0, -UPPER_ARM, 0] },
  { parent: ARMS[0] + 1, at: [0, -FOREARM, 0] },
  { parent: CHEST, at: [-0.17, 0.02, 0.26] },
  { parent: ARMS[1], at: [0, -UPPER_ARM, 0] },
  { parent: ARMS[1] + 1, at: [0, -FOREARM, 0] },
  { parent: PELVIS, at: [0.1, -0.01, 0] },
  { parent: LEGS[0], at: [0, -THIGH, 0] },
  { parent: LEGS[0] + 1, at: [0, -SHANK, 0] },
  { parent: PELVIS, at: [-0.1, -0.01, 0] },
  { parent: LEGS[1], at: [0, -THIGH, 0] },
  { parent: LEGS[1] + 1, at: [0, -SHANK, 0] },
];

const SKIN: Rgb = [0.017, 0.014, 0.0145];
const BONY: Rgb = [0.033, 0.027, 0.026];
const HANDS: Rgb = [0.036, 0.028, 0.027];
const HOLLOW: Rgb = [0.004, 0.003, 0.003];
const MOUTH: Rgb = [0.09, 0.012, 0.012];
const TEETH: Rgb = [0.5, 0.44, 0.31];
const HORN: Rgb = [0.27, 0.23, 0.17];
// A little larger than life, so its horns and back can be read from the camera above.
const SCALE = 1.32;

// THE BODY

function torso(): THREE.BufferGeometry[] {
  const parts = [
    skin([
      { at: [0, 0, -0.15], wide: 0.05, deep: 0.05, light: 0.7 },
      { at: [0, 0.005, -0.09], wide: 0.115, deep: 0.085 },
      { at: [0, 0.01, 0], wide: 0.135, deep: 0.1, light: 1.1 },
      { at: [0, 0.02, 0.09], wide: 0.1, deep: 0.085, light: 0.9 },
      { at: [0, 0.03, 0.17], wide: 0.075, deep: 0.068, light: 0.75 },
    ], SKIN, PELVIS, { sides: 12, folds: 0.05, seed: 3 }),
    // The hips stick out of the skin.
    ball([0.085, 0.06, 0.12], [0.092, 0.07, 0.02], BONY, PELVIS),
    ball([0.085, 0.06, 0.12], [-0.092, 0.07, 0.02], BONY, PELVIS),
    skin([
      { at: [0, 0, -0.06], wide: 0.078, deep: 0.07, light: 0.8 },
      { at: [0, 0.002, 0.03], wide: 0.072, deep: 0.06, light: 0.7 },
      { at: [0, 0.008, 0.12], wide: 0.08, deep: 0.066, light: 0.8 },
      { at: [0, 0.015, 0.22], wide: 0.105, deep: 0.09 },
    ], SKIN, BELLY, { sides: 12, folds: 0.07, seed: 4 }),
  ];
  // The ribs are rings that stand out and in by turns.
  const ribs: Ring[] = [];
  const width = (t: number) => lerp(0.095, 0.172, Math.sin(Math.min(t * 1.5, 1) * Math.PI * 0.5)) * (1 - smoothstep(0.78, 1, t) * 0.5);
  const DEPTH = 0.72;
  for (let i = 0; i < 15; i++) {
    const t = i / 14;
    const out = i % 2 === 0;
    ribs.push({ at: [0, 0.01 + t * 0.02, -0.05 + t * 0.4], wide: width(t) * (out ? 1.03 : 0.93), deep: width(t) * DEPTH * (out ? 1.03 : 0.94), light: out ? 1.35 : 0.5 });
  }
  parts.push(skin(ribs, SKIN, CHEST, { sides: 16, folds: 0.02, seed: 6 }));
  for (const side of [1, -1]) {
    // The shoulder blades push up from under the skin.
    parts.push(skin([
      { at: [side * 0.055, 0.11, 0.06], wide: 0.02, deep: 0.012 },
      { at: [side * 0.085, 0.135, 0.14], wide: 0.055, deep: 0.03, light: 1.15 },
      { at: [side * 0.12, 0.125, 0.23], wide: 0.06, deep: 0.034, light: 1.25 },
      { at: [side * 0.16, 0.07, 0.29], wide: 0.04, deep: 0.04 },
    ], SKIN, CHEST, { sides: 8 }));
    parts.push(limb([side * 0.02, 0.05, 0.34], [side * 0.17, 0.05, 0.28], 0.02, 0.026, BONY, CHEST, 6));
  }
  // Every joint of the spine shows, which catches the moonlight from above.
  for (let i = 0; i < 3; i++) parts.push(ball([0.045, 0.05, 0.04], [0, 0.1 - Math.abs(i - 1) * 0.008, -0.07 + i * 0.07], BONY, PELVIS, 1));
  for (let i = 0; i < 3; i++) parts.push(ball([0.042, 0.05, 0.038], [0, 0.068 + i * 0.008, i * 0.065], BONY, BELLY, 1));
  for (let i = 0; i < 6; i++) {
    const t = 0.06 + i * 0.165;
    parts.push(ball([0.046, 0.06, 0.042], [0, 0.012 + t * 0.02 + width(t) * DEPTH, -0.05 + t * 0.4], BONY, CHEST, 1));
  }
  parts.push(skin([
    { at: [0, -0.01, -0.07], wide: 0.085, deep: 0.075, light: 0.8 },
    { at: [0, 0, 0.02], wide: 0.05, deep: 0.055, light: 0.75 },
    { at: [0, 0.01, 0.1], wide: 0.043, deep: 0.05 },
    { at: [0, 0.02, 0.19], wide: 0.05, deep: 0.055 },
  ], SKIN, NECK, { sides: 10, folds: 0.1, seed: 9 }));
  for (let i = 0; i < 3; i++) parts.push(ball([0.034, 0.04, 0.034], [0, 0.055 + i * 0.006, 0.005 + i * 0.055], BONY, NECK, 1));
  return parts;
}

function head(): THREE.BufferGeometry[] {
  const parts = [
    ball([0.165, 0.165, 0.21], [0, 0.045, 0.01], SKIN, HEAD),
    // The face is long like that of a goat, with the skin tight over the bone.
    skin([
      { at: [0, 0.03, 0.03], wide: 0.076, deep: 0.068 },
      { at: [0, 0.018, 0.1], wide: 0.057, deep: 0.05, light: 1.1 },
      { at: [0, 0.004, 0.17], wide: 0.043, deep: 0.034, light: 1.2 },
      { at: [0, -0.006, 0.235], wide: 0.034, deep: 0.024, light: 1.15 },
    ], BONY, HEAD, { sides: 12, folds: 0.05, seed: 11 }),
    ball([0.075, 0.02, 0.19], [0, -0.022, 0.13], MOUTH, HEAD),
    ...horn(1, 0.05, 0.012, HORN, HEAD),
    ...horn(-1, 0.05, 0.012, HORN, HEAD),
  ];
  for (const side of [1, -1]) {
    parts.push(ball([0.058, 0.056, 0.05], [side * 0.044, 0.052, 0.096], HOLLOW, HEAD));
    parts.push(limb([side * 0.012, 0.07, 0.125], [side * 0.082, 0.09, 0.062], 0.017, 0.014, BONY, HEAD, 6));
    parts.push(limb([side * 0.035, 0.012, 0.15], [side * 0.08, 0.02, 0.05], 0.012, 0.017, BONY, HEAD, 6));
    parts.push(ball([0.013, 0.011, 0.02], [side * 0.013, 0.012, 0.236], HOLLOW, HEAD, 1));
  }
  for (const place of teeth(0.034, 0.222)) parts.push(limb([place[0], -0.014, place[1]], [place[0] * 0.95, -0.02 - place[2], place[1]], 0.0075, 0.0012, TEETH, HEAD, 5));
  return parts;
}

function jaw(): THREE.BufferGeometry[] {
  const parts = [
    skin([
      { at: [0, 0.01, -0.02], wide: 0.064, deep: 0.03 },
      { at: [0, -0.012, 0.06], wide: 0.05, deep: 0.022, light: 1.1 },
      { at: [0, -0.012, 0.13], wide: 0.038, deep: 0.017, light: 1.15 },
      { at: [0, -0.006, 0.185], wide: 0.028, deep: 0.013, light: 1.1 },
    ], BONY, JAW, { sides: 10, folds: 0.05, seed: 12 }),
    ball([0.066, 0.016, 0.16], [0, 0.007, 0.09], MOUTH, JAW),
    // The tongue lies back in the mouth.
    ball([0.036, 0.018, 0.12], [0, 0.017, 0.075], [0.16, 0.03, 0.03], JAW),
  ];
  for (const place of teeth(0.028, 0.172)) parts.push(limb([place[0], 0.002, place[1]], [place[0], 0.008 + place[2] * 0.85, place[1] + 0.004], 0.007, 0.0012, TEETH, JAW, 5));
  return parts;
}

// Where the teeth of one jaw stand and how long they are. The second tooth on each side is a fang.
function teeth(halfWidth: number, front: number): Vec[] {
  const places: Vec[] = [];
  for (const side of [1, -1]) {
    [0.011, 0.031, 0.018, 0.02, 0.017, 0.014].forEach((length, i) => places.push([side * halfWidth * Math.min(0.3 + i * 0.24, 1 + i * 0.05), front - i * i * 0.0038 - i * 0.004, length]));
  }
  return places;
}

function arm(first: number, side: number): THREE.BufferGeometry[] {
  const fore = first + 1;
  const hand = first + 2;
  const parts = [
    ball([0.1, 0.1, 0.1], [0, 0, 0], SKIN, first),
    skin([
      { at: [0, 0.02, 0], wide: 0.046, deep: 0.05 },
      { at: [0, -0.1, 0], wide: 0.043, deep: 0.048, light: 1.1 },
      { at: [0, -0.24, 0], wide: 0.031, deep: 0.033, light: 0.9 },
      { at: [0, -0.35, 0], wide: 0.034, deep: 0.036 },
    ], SKIN, first, { sides: 9, folds: 0.09, seed: 14 }),
    ball([0.074, 0.074, 0.084], [0, -UPPER_ARM, -0.008], BONY, first),
    skin([
      { at: [0, 0.01, 0], wide: 0.033, deep: 0.036 },
      { at: [0, -0.09, 0], wide: 0.037, deep: 0.04, light: 1.1 },
      { at: [0, -0.24, 0], wide: 0.024, deep: 0.023, light: 0.95 },
      { at: [0, -0.35, 0], wide: 0.026, deep: 0.022 },
    ], SKIN, fore, { sides: 9, folds: 0.1, seed: 15 }),
    ball([0.09, 0.044, 0.11], [0, -0.022, 0.04], HANDS, hand),
  ];
  // Four long fingers with the knuckles up, and a thumb. All of them end in a claw.
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.025;
    const long = i === 1 || i === 2 ? 1.12 : 0.92;
    const knuckle: Vec = [x * 1.5, 0.006, 0.08 + 0.075 * long];
    const tip: Vec = [x * 2, -0.042, 0.08 + 0.15 * long];
    parts.push(limb([x, -0.022, 0.075], knuckle, 0.0125, 0.0125, HANDS, hand, 6));
    parts.push(limb(knuckle, tip, 0.0125, 0.009, HANDS, hand, 6));
    parts.push(limb(tip, [tip[0], -0.056, tip[2] + 0.034], 0.009, 0.001, HORN, hand, 5));
  }
  const thumb: Vec = [side * -0.085, -0.03, 0.075];
  parts.push(limb([side * -0.03, -0.025, 0.02], thumb, 0.014, 0.0105, HANDS, hand, 6));
  parts.push(limb(thumb, [side * -0.1, -0.05, 0.115], 0.01, 0.001, HORN, hand, 5));
  return parts;
}

function leg(first: number): THREE.BufferGeometry[] {
  const shin = first + 1;
  const foot = first + 2;
  const parts = [
    skin([
      { at: [0, 0.04, 0], wide: 0.06, deep: 0.065, light: 0.8 },
      { at: [0, -0.08, 0], wide: 0.066, deep: 0.074, light: 1.05 },
      { at: [0, -0.25, 0], wide: 0.043, deep: 0.048, light: 0.95 },
      { at: [0, -0.41, 0], wide: 0.04, deep: 0.042 },
    ], SKIN, first, { sides: 10, folds: 0.07, seed: 16 }),
    ball([0.085, 0.085, 0.095], [0, -THIGH, 0.008], BONY, first),
    skin([
      { at: [0, 0.01, 0], wide: 0.038, deep: 0.042 },
      { at: [0, -0.1, -0.008], wide: 0.042, deep: 0.05, light: 1.05 },
      { at: [0, -0.28, 0], wide: 0.026, deep: 0.028, light: 0.9 },
      { at: [0, -0.41, 0], wide: 0.029, deep: 0.03 },
    ], SKIN, shin, { sides: 9, folds: 0.09, seed: 17 }),
    skin([
      { at: [0, -0.02, -0.05], wide: 0.026, deep: 0.024 },
      { at: [0, -0.014, 0.01], wide: 0.034, deep: 0.034 },
      { at: [0, -0.03, 0.1], wide: 0.04, deep: 0.02 },
      { at: [0, -0.036, 0.15], wide: 0.044, deep: 0.013 },
    ], HANDS, foot, { sides: 9, folds: 0.05, seed: 18 }),
  ];
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.023;
    parts.push(limb([x, -0.033, 0.14], [x * 1.4, -0.04, 0.205], 0.0115, 0.009, HANDS, foot, 6));
    parts.push(limb([x * 1.4, -0.04, 0.205], [x * 1.5, -0.05, 0.232], 0.008, 0.001, HORN, foot, 5));
  }
  return parts;
}

// SHAPES OF THE WHOLE BODY
// One shape is a row of numbers, so two of them can be mixed. The first ones move and turn the body. After them come the
// two hands and the two feet, each with a place on the ground around the monster and how far it points down.
const HIP_Y = 0;
const HIP_Z = 1;
const PITCH_HIPS = 2;
const PITCH_BELLY = 3;
const PITCH_CHEST = 4;
const TWIST = 5;
const ROLL = 6;
const PITCH_NECK = 7;
const PITCH_HEAD = 8;
const LOOK = 9;
const TILT = 10;
const OPEN = 11;
const BREATH = 12;
const ENDS = 13;
const NUMBERS = ENDS + 16;
type Shape = Float32Array;

function mix(into: Shape, other: Shape, share: number): void {
  if (share <= 0) return;
  for (let i = 0; i < NUMBERS; i++) into[i] = lerp(into[i]!, other[i]!, share);
}

function setBody(s: Shape, hipY: number, hipZ: number, hips: number, belly: number, chest: number, neck: number, head: number): void {
  s.fill(0);
  s[HIP_Y] = hipY;
  s[HIP_Z] = hipZ;
  s[PITCH_HIPS] = hips;
  s[PITCH_BELLY] = belly;
  s[PITCH_CHEST] = chest;
  s[PITCH_NECK] = neck;
  s[PITCH_HEAD] = head;
}

function setEnd(s: Shape, end: number, x: number, y: number, z: number, pitch: number): void {
  s[ENDS + end * 4] = x;
  s[ENDS + end * 4 + 1] = y;
  s[ENDS + end * 4 + 2] = z;
  s[ENDS + end * 4 + 3] = pitch;
}

// How high the wrist and the ankle are above the ground.
const WRIST = 0.055;
const ANKLE = 0.052;
// Metres for one full round of all four limbs while it crawls and while it hunts, and the share of that round in which a
// hand or foot stays on the ground.
const ROUND = [1.4, 2.7] as const;
const GROUNDED = [0.62, 0.36] as const;
// When each hand and foot takes its turn. Crawling, a hand moves with the foot of the other side. Hunting, it gallops.
const TURN_CRAWL = [0, 0.5, 0.5, 1] as const;
const TURN_HUNT = [0, 0.13, 0.5, 0.62] as const;

// What the monster does in the picture after it has caught the shepherd, which the rules know nothing about.
export interface Attack {
  // How high it is above the ground while it leaps.
  lift: number;
  // How far each hand has come down in its strike, from 0 for raised to 1 for down.
  strikes: readonly [number, number];
}

export class MonsterModel {
  readonly rig: Rig;
  // The height of the highest point, which decides whether it shows above the grass.
  rise = 0;
  // How loud it roars right now in the picture, from 0 to 1.
  roaring = 0;
  private readonly now: Shape = new Float32Array(NUMBERS);
  private readonly other: Shape = new Float32Array(NUMBERS);
  private phase = 0;
  private lastWalked = 0;
  private lastHeading = 0;
  private going = 0;
  private hunt = 0;
  private sniff = 0;
  private still = 0;
  private attacking = 0;
  private roll = 0;
  private look = 0;
  private lastRoar = 0;
  private roarTotal = 1;
  private sinceRoar = 99;
  private readonly end = new THREE.Vector3();
  private readonly pole = new THREE.Vector3();
  private readonly toParent = new THREE.Matrix4();
  private readonly turned = new THREE.Quaternion();
  private readonly wanted = new THREE.Quaternion();
  private readonly angles = new THREE.Euler();

  constructor(shared: SharedUniforms) {
    const parts = [...torso(), ...head(), ...jaw(), ...arm(ARMS[0], 1), ...arm(ARMS[1], -1), ...leg(LEGS[0]), ...leg(LEGS[1])];
    this.rig = new Rig(BONES, merge(parts), shared);
    this.rig.uniforms.uRim.value = 0.55;
    this.rig.uniforms.uHaze.value = 0.12;
    this.rig.uniforms.uWet.value = 1;
    this.rig.root.scale.setScalar(SCALE);
  }

  // The player is given to let it look at them.
  pose(monster: Monster, x: number, z: number, heading: number, alpha: number, time: number, dt: number, player: { x: number; z: number }, attack: Attack | null = null): void {
    const { rig, now, other } = this;
    const chasing = monster.state === 'chase';
    this.follow(monster, heading, dt, attack !== null);
    const bob = bobHeight(lerp(monster.prevBobPhase, monster.bobPhase, alpha));
    const rear = this.rearing(monster, dt);
    const wanted = attack !== null || rear > 0.4 ? 1.25 : chasing ? bob : monster.state === 'search' ? 0.12 : 0.34;
    this.rise = lerp(this.rise, wanted, 1 - Math.exp(-dt * (chasing ? 16 : 4)));

    const aware = attack !== null || chasing || monster.warns || (this.sinceRoar < 2.2 && monster.state !== 'mimic');
    const towards = clamp(angleDelta(heading, headingOf(player.x - x, player.z - z)), -1.15, 1.15);
    this.look = lerp(this.look, aware && attack === null ? towards : 0, 1 - Math.exp(-dt * 7));

    this.crawl(monster, time);
    this.stand(other, time);
    mix(now, other, this.still);
    this.rearUp(other, time);
    mix(now, other, rear);
    if (attack !== null) {
      this.strike(other, attack, time);
      mix(now, other, this.attacking);
    }
    rig.root.position.set(x, attack?.lift ?? 0, z);
    rig.root.rotation.y = heading;
    this.apply(rear);
    rig.sync();
  }

  // Slowly changes how much of each movement it uses.
  private follow(monster: Monster, heading: number, dt: number, attacks: boolean): void {
    const chasing = monster.state === 'chase';
    this.hunt = approach(this.hunt, chasing ? 1 : 0, dt * 4);
    this.sniff = approach(this.sniff, monster.state === 'search' ? 1 : 0, dt * 2.5);
    this.still = approach(this.still, monster.state === 'mimic' && monster.speed < 0.3 ? 1 : 0, dt * 2);
    this.attacking = approach(this.attacking, attacks ? 1 : 0, dt * 6);
    this.going = approach(this.going, clamp(monster.speed / 1.3, 0, 1), dt * 5);
    this.phase += clamp(monster.walked - this.lastWalked, 0, 1) / lerp(ROUND[0], ROUND[1], this.hunt);
    this.lastWalked = monster.walked;
    // It leans into its turns.
    const turning = dt > 0 ? clamp(angleDelta(this.lastHeading, heading) / dt, -5, 5) : 0;
    this.roll = lerp(this.roll, -turning * 0.075 * this.going, 1 - Math.exp(-dt * 8));
    this.lastHeading = heading;
  }

  // How far it has risen for a roar, from 0 to 1. The jaw opens a moment after that, and it drops back at the end.
  private rearing(monster: Monster, dt: number): number {
    if (monster.roar > this.lastRoar + 0.01) this.roarTotal = monster.roar;
    this.lastRoar = monster.roar;
    if (monster.roar <= 0) {
      this.sinceRoar += dt;
      this.roaring = approach(this.roaring, 0, dt * 6);
      return 0;
    }
    this.sinceRoar = 0;
    const passed = this.roarTotal - monster.roar;
    this.roaring = smoothstep(0.08, 0.3, passed) * smoothstep(0.05, 0.4, monster.roar);
    return smoothstep(0, 0.26, passed) * smoothstep(0, 0.24, monster.roar);
  }

  // On all fours, from a slow crawl to a gallop.
  private crawl(monster: Monster, time: number): void {
    const { now: s, hunt, sniff, going } = this;
    const up = this.rise;
    const turn = this.phase * Math.PI * 2;
    const curious = monster.state === 'investigate' ? 1 : 0;
    setBody(s, 0.4 + up * 0.07 + curious * 0.03 + hunt * 0.04, -0.3, 0.05 - up * 0.1, -0.05 - up * 0.08, 0.1 - up * 0.1 + sniff * 0.12, -0.3 + sniff * 0.55, 0.12 + sniff * 0.1);
    s[HIP_Y]! += Math.cos(turn * 2) * 0.012 * going * (1 - hunt) + Math.sin(turn) * 0.045 * hunt * going;
    s[PITCH_HIPS]! += Math.sin(turn + 0.6) * 0.2 * hunt * going;
    s[PITCH_CHEST]! -= Math.sin(turn + 0.1) * 0.26 * hunt * going;
    s[PITCH_NECK]! += Math.sin(turn) * 0.12 * hunt * going;
    s[TWIST] = Math.sin(turn) * 0.16 * going * (1 - hunt);
    s[ROLL] = this.roll + Math.cos(turn) * 0.05 * going * (1 - hunt);
    // It looks around while it wanders, and sweeps its nose over the ground while it searches.
    const scan = lerp(Math.sin(time * 0.43) * Math.sin(time * 0.71) * 0.55, Math.sin(time * 2.3) * 0.75, sniff);
    s[LOOK] = scan * (1 - hunt) * (1 - Math.min(1, Math.abs(this.look) * 4)) + this.look;
    s[TILT] = Math.sin(time * 0.6) * 0.1 * (1 - hunt) + sniff * Math.sin(time * 1.1) * 0.15;
    s[PITCH_HEAD]! += sniff * Math.max(0, Math.sin(time * 17)) * Math.max(0, Math.sin(time * 1.3)) * 0.07;
    s[OPEN] = 0.05 + hunt * (0.3 + 0.1 * Math.sin(time * 9)) + this.roaring * 0.75;
    s[BREATH] = Math.sin(time * lerp(2.1, 8, hunt)) * 0.5;
    const round = lerp(ROUND[0], ROUND[1], hunt);
    const grounded = lerp(GROUNDED[0], GROUNDED[1], hunt);
    const half = ((round * grounded) / SCALE) * 0.5 * going;
    for (let i = 0; i < 4; i++) {
      const at = this.phase + lerp(TURN_CRAWL[i]!, TURN_HUNT[i]!, hunt);
      const part = at - Math.floor(at);
      const swing = Math.max(0, (part - grounded) / (1 - grounded));
      const z = part < grounded ? lerp(half, -half, part / grounded) : lerp(-half, half, smoothstep(0, 1, swing));
      const lift = Math.sin(swing * Math.PI) * going;
      const side = i % 2 === 0 ? 1 : -1;
      if (i < 2) setEnd(s, i, side * (0.25 - hunt * 0.06), WRIST + lift * lerp(0.1, 0.17, hunt), 0.36 + z, lift * 0.9);
      else setEnd(s, i, side * (0.23 - hunt * 0.05), ANKLE + lift * lerp(0.08, 0.15, hunt), -0.2 + z, lift * 0.8 + Math.max(0, -z) * 0.9);
    }
  }

  // Standing still it holds itself like a goat: level back, straight legs, head up. Only the proportions are wrong.
  private stand(s: Shape, time: number): void {
    setBody(s, 0.665 + Math.sin(time * 1.6) * 0.004, -0.3, 0.02, 0, -0.03, -0.85, 0.72);
    s[LOOK] = Math.sin(time * 0.23) * Math.sin(time * 0.31) * 0.5;
    s[BREATH] = Math.sin(time * 1.6) * 0.3;
    setEnd(s, 0, 0.12, WRIST, 0.3, 0);
    setEnd(s, 1, -0.12, WRIST, 0.33, 0);
    setEnd(s, 2, 0.11, ANKLE, -0.3, 0);
    setEnd(s, 3, -0.11, ANKLE, -0.34, 0);
  }

  // On its hind legs, with the arms wide and the jaw open.
  private rearUp(s: Shape, time: number): void {
    const { roaring } = this;
    const shake = Math.sin(time * 43) * roaring;
    setBody(s, 0.64, -0.2, -0.78, -0.2, -0.12 - roaring * 0.06, 0.2 + roaring * 0.16, 0.66 - roaring * 0.05);
    s[LOOK] = this.look + shake * 0.1 + Math.sin(time * 5.3) * 0.14 * roaring;
    s[TILT] = Math.sin(time * 37 + 1) * 0.06 * roaring;
    s[OPEN] = 0.1 + roaring * 0.95;
    s[BREATH] = 1.3 - roaring * 0.9;
    for (const side of [1, -1]) {
      const tremble = Math.sin(time * 39 + side) * 0.012 * roaring;
      setEnd(s, side > 0 ? 0 : 1, side * (0.53 + roaring * 0.05), 1.02 + tremble + side * 0.05, 0.36 + tremble, -0.5);
      setEnd(s, side > 0 ? 2 : 3, side * 0.21, ANKLE, -0.17 + side * 0.05, 0);
    }
  }

  // On top of the shepherd. The arms come down in turns, and the head jerks with every strike.
  private strike(s: Shape, attack: Attack, time: number): void {
    const { strikes } = attack;
    const hit = Math.max(strikes[0], strikes[1]);
    setBody(s, 0.47, -0.36, -0.5 + hit * 0.16, -0.12, 0.1 + hit * 0.2, 0.42, 0.42 + hit * 0.12);
    s[TWIST] = (strikes[1] - strikes[0]) * 0.32;
    s[LOOK] = (strikes[0] - strikes[1]) * 0.25;
    s[TILT] = Math.sin(time * 6.1) * 0.22;
    s[OPEN] = 0.75 - hit * 0.45;
    s[BREATH] = 1;
    for (const side of [1, -1]) {
      const end = side > 0 ? 0 : 1;
      const down = strikes[end as 0 | 1];
      // The hand goes up and back in a bow, and comes down in front.
      setEnd(s, end, side * lerp(0.42, 0.1, down), lerp(1.06, 0.3, down), lerp(0.2, 0.62, down) + Math.sin(down * Math.PI) * 0.14, lerp(-0.9, 0.5, down));
      setEnd(s, end + 2, side * 0.3, ANKLE, -0.3 + side * 0.04, 0);
    }
  }

  // Turns the bones into the shape, and lets the hands and feet reach their places.
  private apply(rear: number): void {
    const { rig, now: s } = this;
    rig.bone(PELVIS).position.set(0, s[HIP_Y]!, s[HIP_Z]!);
    rig.turn(PELVIS, s[PITCH_HIPS]!, s[TWIST]!, s[ROLL]!);
    rig.turn(BELLY, s[PITCH_BELLY]!, -s[TWIST]! * 0.8, 0);
    rig.turn(CHEST, s[PITCH_CHEST]!, -s[TWIST]!, -s[ROLL]! * 0.4);
    rig.turn(NECK, s[PITCH_NECK]!, s[LOOK]! * 0.4, 0);
    rig.turn(HEAD, s[PITCH_HEAD]!, s[LOOK]! * 0.6, s[TILT]!);
    rig.turn(JAW, s[OPEN]!);
    const wide = 1 + s[BREATH]! * 0.045;
    rig.bone(CHEST).scale.set(wide, wide, 1);
    rig.root.updateMatrixWorld(true);
    const upright = Math.max(rear, this.attacking);
    for (let end = 0; end < 4; end++) {
      const side = end % 2 === 0 ? 1 : -1;
      const hand = end < 2;
      const first = hand ? ARMS[end]! : LEGS[end - 2]!;
      // Crawling, the elbows and knees stick out and up like the legs of a spider. A goat's would point back and forward.
      if (hand) this.pole.set(side * 0.9, lerp(0.5, -0.7, upright), -0.4).lerp(this.end.set(side * 0.25, 0, -1), this.still);
      else this.pole.set(side * lerp(0.8, 0.6, upright), lerp(0.75, 0.2, upright), 0.6).lerp(this.end.set(side * 0.2, 0, 1), this.still);
      this.reach(first, hand, end);
    }
  }

  private reach(first: number, hand: boolean, end: number): void {
    const { rig, now: s, toParent } = this;
    const joint = rig.bone(first);
    toParent.copy(joint.parent!.matrixWorld).invert().multiply(rig.root.matrixWorld);
    const at = ENDS + end * 4;
    this.end.set(s[at]!, s[at + 1]!, s[at + 2]!).applyMatrix4(toParent).sub(joint.position);
    rig.reach(first, first + 1, this.end, this.pole.transformDirection(toParent), hand ? FOREARM : SHANK, hand ? 'elbow' : 'knee');
    // The hand keeps its own direction, whatever the arm does.
    this.turned.setFromRotationMatrix(this.unscaled.extractRotation(toParent)).invert();
    this.turned.multiply(joint.quaternion).multiply(rig.bone(first + 1).quaternion).invert();
    this.wanted.setFromEuler(this.angles.set(s[at + 3]!, (end % 2 === 0 ? 1 : -1) * (hand ? 0.22 : 0.3) * (1 - this.still), 0, 'YXZ'));
    rig.bone(first + 2).quaternion.copy(this.turned).multiply(this.wanted);
  }

  private readonly unscaled = new THREE.Matrix4();

  // Where its breath leaves its mouth.
  mouth(place: THREE.Vector3): THREE.Vector3 {
    return place.set(0, -0.05, 0.26).applyMatrix4(this.rig.bone(HEAD).matrixWorld);
  }
}
