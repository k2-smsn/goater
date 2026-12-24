// THE GOAT MODEL

import * as THREE from 'three';
import type { Goat, Herd } from '../../sim/herd.ts';
import { angleDelta, approach, clamp, headingOf, lerp, smoothstep } from '../../sim/maths.ts';
import { Rng } from '../../sim/rng.ts';
import type { SharedUniforms } from '../light/materials.ts';
import { ball, limb, merge, mixed, type Rgb, type Ring, skin, type Vec } from '../shapes.ts';
import { type Face, readFace } from './eyes.ts';
import { type BoneSpec, Rig } from './rig.ts';

const BODY = 0;
const NECK = 1;
export const GOAT_HEAD = 2;
const EAR_L = 3;
const EAR_R = 4;
const TAIL = 5;
const LEGS = [6, 7, 8, 9] as const;
const SHINS = [10, 11, 12, 13] as const;

const JAW = 14;

const BONES: BoneSpec[] = [
  { parent: -1, at: [0, 0.68, 0] },
  { parent: BODY, at: [0, 0.12, 0.34] },
  { parent: NECK, at: [0, 0.36, 0.12] },
  { parent: GOAT_HEAD, at: [0.078, 0.07, -0.03] },
  { parent: GOAT_HEAD, at: [-0.078, 0.07, -0.03] },
  { parent: BODY, at: [0, 0.16, -0.42] },
  { parent: BODY, at: [0.13, -0.08, 0.28] },
  { parent: BODY, at: [-0.13, -0.08, 0.28] },
  { parent: BODY, at: [0.13, -0.06, -0.3] },
  { parent: BODY, at: [-0.13, -0.06, -0.3] },
  { parent: 6, at: [0, -0.32, 0] },
  { parent: 7, at: [0, -0.32, 0] },
  { parent: 8, at: [0, -0.34, 0] },
  { parent: 9, at: [0, -0.34, 0] },
  { parent: GOAT_HEAD, at: [0, -0.03, 0.05] },
];

const HORN: Rgb = [0.3, 0.25, 0.19];
const HOOF: Rgb = [0.09, 0.075, 0.065];
const MUZZLE: Rgb = [0.4, 0.31, 0.26];
const EYE: Rgb = [0.02, 0.016, 0.012];

// Each goat of a herd has its own coat, so the player can tell them apart.
interface Coat {
  main: Rgb;
  dark: Rgb;

  // How long the horns, the beard and the hair on the neck are, compared to the others.
  horns: number;
  beard: number;
  mane: number;

  // How heavy the belly is, and how far the ears hang down.
  belly: number;
  ears: number;
}

const COATS: Coat[] = [
  {
    main: [0.74, 0.7, 0.62],
    dark: [0.55, 0.5, 0.42],
    horns: 1,
    beard: 1,
    mane: 1,
    belly: 1,
    ears: 0.25,
  },
  {
    main: [0.52, 0.36, 0.22],
    dark: [0.27, 0.18, 0.11],
    horns: 1.12,
    beard: 1.5,
    mane: 1.5,
    belly: 0.94,
    ears: 0.1,
  },
  {
    main: [0.62, 0.6, 0.58],
    dark: [0.24, 0.22, 0.21],
    horns: 0.8,
    beard: 0.6,
    mane: 0.7,
    belly: 1.1,
    ears: 0.6,
  },
  {
    main: [0.68, 0.55, 0.38],
    dark: [0.7, 0.67, 0.6],
    horns: 0.92,
    beard: 1.2,
    mane: 1.2,
    belly: 1.04,
    ears: 0.35,
  },
  {
    main: [0.42, 0.38, 0.35],
    dark: [0.66, 0.62, 0.56],
    horns: 1.05,
    beard: 0.8,
    mane: 0.9,
    belly: 0.97,
    ears: 0.8,
  },
];

const JUMP_SECONDS = 0.42;

// A horn that curves back, with rings around it.
function horn(
  side: number,
  thick: number,
  tip: number,
  color: Rgb,
  bone: number,
): THREE.BufferGeometry[] {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * 0.045, 0.08, -0.01),
    new THREE.Vector3(side * 0.075, 0.25, -0.05),
    new THREE.Vector3(side * 0.12, 0.36, -0.15),
    new THREE.Vector3(side * 0.17, 0.4, -0.28),
  ]);

  const rings: Ring[] = [];
  for (let i = 0; i <= 14; i++) {
    const at = curve.getPointAt(i / 14);
    const reach = lerp(thick, tip, i / 14) * (i % 2 === 0 ? 1.06 : 0.92);

    rings.push({
      at: [at.x, at.y, at.z],
      wide: reach * 0.85,
      deep: reach,
      light: (i % 2 === 0 ? 1.12 : 0.72) * lerp(0.75, 1.15, i / 14),
    });
  }

  return [skin(rings, color, bone, { sides: 8 })];
}

function body({ main, dark, belly, mane }: Coat, rng: Rng): THREE.BufferGeometry[] {
  const back = mixed(main, dark, 0.45);
  const parts = [
    skin(
      [
        { at: [0, 0.05, -0.47], wide: 0.07, deep: 0.09, light: 0.85 },
        { at: [0, 0.05, -0.4], wide: 0.155, deep: 0.175 },
        { at: [0, 0.045, -0.28], wide: 0.185, deep: 0.205, light: 1.03 },
        { at: [0, 0.02, -0.12], wide: 0.198 * belly, deep: 0.222 * belly, light: 0.98 },
        { at: [0, 0.01, 0.04], wide: 0.205 * belly, deep: 0.23 * belly },
        { at: [0, 0.025, 0.2], wide: 0.185, deep: 0.215, light: 1.03 },
        { at: [0, 0.03, 0.33], wide: 0.16, deep: 0.19 },
        { at: [0, 0.03, 0.43], wide: 0.09, deep: 0.11, light: 0.9 },
      ],
      main,
      BODY,
      { sides: 14, folds: 0.03, seed: rng.int(90) + 1 },
    ),

    // The hindquarters and the line along the back have the second colour of the coat.
    skin(
      [
        { at: [0, 0.075, -0.455], wide: 0.1, deep: 0.1 },
        { at: [0, 0.085, -0.38], wide: 0.166, deep: 0.16 },
        { at: [0, 0.095, -0.25], wide: 0.18, deep: 0.17 },
        { at: [0, 0.12, -0.13], wide: 0.12, deep: 0.125 },
      ],
      dark,
      BODY,
      { sides: 12, folds: 0.07, seed: rng.int(90) + 1 },
    ),
    skin(
      [
        { at: [0, 0.19, -0.2], wide: 0.06, deep: 0.05 },
        { at: [0, 0.2, 0], wide: 0.05, deep: 0.048 },
        { at: [0, 0.2, 0.2], wide: 0.06, deep: 0.05 },
        { at: [0, 0.19, 0.34], wide: 0.07, deep: 0.05 },
      ],
      back,
      BODY,
      { sides: 8, folds: 0.12, seed: rng.int(90) + 1 },
    ),
    skin(
      [
        { at: [0, -0.1, -0.03], wide: 0.135, deep: 0.15, light: 0.92 },
        { at: [0, 0.05, 0], wide: 0.118, deep: 0.135 },
        { at: [0, 0.2, 0.05], wide: 0.09, deep: 0.105, light: 1.02 },
        { at: [0, 0.36, 0.1], wide: 0.072, deep: 0.085 },
        { at: [0, 0.42, 0.12], wide: 0.06, deep: 0.07 },
      ],
      main,
      NECK,
      { sides: 12, folds: 0.04, seed: rng.int(90) + 1 },
    ),
  ];

  // Locks of longer hair hang from the neck, the chest and the belly.
  const lock = (at: Vec, to: Vec, thick: number, color: Rgb, bone: number) =>
    parts.push(limb(at, to, thick, 0.003, color, bone, 4));

  for (let i = 0; i < 16; i++) {
    const t = rng.next();
    const side = rng.range(-1, 1);
    const long = rng.range(0.06, 0.12) * mane;

    const at: Vec = [
      side * lerp(0.1, 0.06, t),
      lerp(-0.08, 0.3, t),
      lerp(0.1, 0.16, t) - Math.abs(side) * 0.05,
    ];

    lock(
      at,
      [at[0] * 1.15, at[1] - long, at[2] + 0.025],
      0.02,
      mixed(main, dark, rng.next() * 0.6),
      NECK,
    );
  }

  for (let i = 0; i < 12; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const z = rng.range(-0.25, 0.3);
    const at: Vec = [side * rng.range(0.06, 0.14), -0.15, z];

    lock(
      at,
      [at[0] * 1.05, -0.21 - rng.range(0.02, 0.06) * mane, z - 0.02],
      0.022,
      mixed(main, dark, rng.next() * 0.5),
      BODY,
    );
  }

  return parts;
}

function head({ main, dark, horns, beard, ears }: Coat, rng: Rng): THREE.BufferGeometry[] {
  const parts = [
    ball([0.17, 0.185, 0.2], [0, 0.03, -0.005], main, GOAT_HEAD),
    skin(
      [
        { at: [0, 0.03, 0.03], wide: 0.078, deep: 0.085 },
        { at: [0, 0.008, 0.11], wide: 0.06, deep: 0.066, light: 1.02 },
        { at: [0, -0.022, 0.2], wide: 0.047, deep: 0.05 },
      ],
      main,
      GOAT_HEAD,
      { sides: 12 },
    ),
    skin(
      [
        { at: [0, -0.012, 0.17], wide: 0.052, deep: 0.055 },
        { at: [0, -0.034, 0.235], wide: 0.047, deep: 0.045, light: 1.05 },
        { at: [0, -0.044, 0.275], wide: 0.03, deep: 0.028, light: 0.9 },
      ],
      MUZZLE,
      GOAT_HEAD,
      { sides: 10 },
    ),

    // A tuft between the horns.
    limb([0, 0.11, 0.01], [0.01, 0.1, 0.09], 0.035, 0.004, dark, GOAT_HEAD, 5),
    limb([0.02, 0.11, 0], [0.045, 0.085, 0.075], 0.025, 0.004, dark, GOAT_HEAD, 5),
    skin(
      [
        { at: [0, 0, -0.01], wide: 0.05, deep: 0.036 },
        { at: [0, -0.026, 0.1], wide: 0.04, deep: 0.03 },
        { at: [0, -0.046, 0.19], wide: 0.03, deep: 0.022, light: 1.05 },
      ],
      mixed(main, MUZZLE, 0.5),
      JAW,
      { sides: 10 },
    ),
  ];

  for (const side of [1, -1]) {
    parts.push(ball([0.022, 0.032, 0.036], [side * 0.075, 0.05, 0.065], EYE, GOAT_HEAD, 1));
    parts.push(ball([0.012, 0.01, 0.018], [side * 0.02, -0.03, 0.272], EYE, GOAT_HEAD, 1));
    parts.push(
      ...horn(side, 0.042, 0.01, HORN, GOAT_HEAD).map((part) => part.scale(1, horns, horns)),
    );

    // The ears are long leaves, hollow and paler on the inside.
    const ear = side > 0 ? EAR_L : EAR_R;
    const drop = -0.02 - ears * 0.14;

    parts.push(
      skin(
        [
          { at: [0, 0, 0], wide: 0.022, deep: 0.02 },
          { at: [side * 0.08, drop * 0.25, -0.01], wide: 0.044, deep: 0.014 },
          { at: [side * 0.16, drop * 0.7, -0.018], wide: 0.036, deep: 0.01, light: 0.9 },
          { at: [side * 0.215, drop, -0.022], wide: 0.01, deep: 0.006, light: 0.8 },
        ],
        dark,
        ear,
        { sides: 8 },
      ),
    );

    parts.push(
      skin(
        [
          { at: [side * 0.03, drop * 0.1 + 0.002, 0.008], wide: 0.014, deep: 0.007 },
          { at: [side * 0.09, drop * 0.3 + 0.002, 0.002], wide: 0.028, deep: 0.013 },
          { at: [side * 0.165, drop * 0.72 + 0.002, -0.008], wide: 0.018, deep: 0.008 },
        ],
        MUZZLE,
        ear,
        { sides: 6 },
      ),
    );
  }

  for (let i = 0; i < 6; i++) {
    const x = rng.range(-0.02, 0.02);
    parts.push(
      limb(
        [x, -0.055, 0.15 - i * 0.008],
        [x * 1.4, -0.06 - rng.range(0.1, 0.17) * beard, 0.12 - i * 0.008],
        0.017,
        0.003,
        dark,
        JAW,
        4,
      ),
    );
  }

  return parts;
}

function legs({ main, dark }: Coat): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  LEGS.forEach((leg, i) => {
    const front = i < 2;
    const shin = SHINS[i]!;

    parts.push(
      skin(
        [
          { at: [0, 0.09, 0], wide: front ? 0.055 : 0.075, deep: front ? 0.075 : 0.12 },
          { at: [0, -0.06, 0], wide: front ? 0.06 : 0.078, deep: front ? 0.075 : 0.11 },
          { at: [0, -0.2, 0], wide: 0.047, deep: front ? 0.052 : 0.063 },
          { at: [0, front ? -0.33 : -0.35, 0], wide: 0.036, deep: 0.039 },
        ],
        main,
        leg,
        { sides: 10, folds: 0.05, seed: 40 + i },
      ),
    );

    parts.push(
      ball([0.076, 0.08, 0.08], [0, front ? -0.32 : -0.34, 0], mixed(main, dark, 0.5), leg),
    );

    parts.push(
      skin(
        [
          { at: [0, 0.01, 0], wide: 0.034, deep: 0.037 },
          { at: [0, -0.1, 0], wide: 0.026, deep: 0.029 },
          { at: [0, -0.2, 0.002], wide: 0.027, deep: 0.031 },
          { at: [0, -0.23, 0.006], wide: 0.036, deep: 0.04, light: 1.1 },
        ],
        dark,
        shin,
        { sides: 9, folds: 0.05, seed: 50 + i },
      ),
    );

    // A hoof is split into two halves.
    for (const half of [1, -1]) {
      parts.push(
        limb(
          [half * 0.014, -0.225, 0.008],
          [half * 0.019, -0.285, 0.024],
          0.023,
          0.029,
          HOOF,
          shin,
          6,
        ),
      );
    }
  });

  return parts;
}

// The shape of a goat with its own coat. It takes a while to build and stays the same, so keep it
// for the next night.
export function goatShape(id: number): THREE.BufferGeometry {
  const coat = COATS[id % COATS.length]!;
  const rng = new Rng(300 + id);

  const parts = [
    ...body(coat, rng),
    ...head(coat, rng),
    ...legs(coat),
    skin(
      [
        { at: [0, -0.01, 0.02], wide: 0.03, deep: 0.03 },
        { at: [0, 0.05, -0.06], wide: 0.036, deep: 0.026 },
        { at: [0, 0.11, -0.12], wide: 0.02, deep: 0.014 },
        { at: [0, 0.13, -0.15], wide: 0.005, deep: 0.004 },
      ],
      coat.dark,
      TAIL,
      { sides: 7, folds: 0.15, seed: 60 },
    ),
  ];

  return merge(parts);
}

// What decides how a goat holds itself. The monster uses it as well when it pretends to be one.
export type GoatPose = Pick<Goat, 'speed' | 'walked' | 'lit' | 'home'>;
export type HerdPose = Pick<Herd, 'state'>;

export class GoatModel {
  readonly rig: Rig;

  private readonly offset: number;
  private alarm = 0;

  // Seconds left of the jump of a goat that has just been frightened.
  private jump = 0;
  private bolted = false;

  // Where the legs are in their step, counted from the distance walked.
  private phase = 0;
  private lastWalked = 0;
  private gallop = 0;

  constructor(id: number, shape: THREE.BufferGeometry, shared: SharedUniforms) {
    this.offset = id * 17.3 + 3;
    this.rig = new Rig(BONES, shape, shared);
    this.rig.root.scale.setScalar(1.12);

    // Coats are pale, so they are toned down to keep their shape in the beam.
    this.rig.uniforms.uTint.value.setScalar(0.62);
  }

  pose(
    goat: GoatPose,
    herd: HerdPose,
    x: number,
    z: number,
    heading: number,
    eyeX: number,
    eyeZ: number,
    time: number,
    dt: number,
  ): void {
    const { rig } = this;
    const t = time + this.offset;
    const speed = clamp(goat.speed / 1.6, 0, 1.6);
    const bolting = herd.state === 'bolting';

    this.alarm = lerp(this.alarm, bolting ? 1 : 0, 1 - Math.exp(-dt * 8));
    this.gallop = approach(this.gallop, goat.speed > 3 ? 1 : 0, dt * 4);
    this.phase += clamp(goat.walked - this.lastWalked, 0, 1) * lerp(6.2, 3.2, this.gallop);
    this.lastWalked = goat.walked;

    const { phase } = this;
    if (bolting && !this.bolted) this.jump = JUMP_SECONDS;
    this.bolted = bolting;
    this.jump = Math.max(0, this.jump - dt);

    const leap = Math.sin((this.jump / JUMP_SECONDS) * Math.PI);
    rig.root.position.set(x, rig.lift + leap * 0.32, z);
    rig.root.rotation.y = heading;
    this.poseLegs(phase, speed);
    this.poseIdle(t, speed, leap);
    this.poseHead(goat, x, z, heading, eyeX, eyeZ, t, phase, speed);
    rig.sync();
  }

  private poseLegs(phase: number, speed: number): void {
    const { rig } = this;
    const gallop = this.alarm;

    LEGS.forEach((leg, i) => {
      const trot = i === 0 || i === 3 ? 0 : Math.PI;
      const offset = lerp(trot, i < 2 ? 0 : Math.PI, gallop);
      const swing = Math.sin(phase + offset) * 0.42 * speed;

      rig.turn(leg, swing + (i < 2 ? 0.02 : -0.16), 0, 0);
      rig.turn(
        SHINS[i]!,
        (i < 2 ? 0 : 0.16) + Math.max(0, Math.cos(phase + offset)) * 0.55 * speed,
        0,
        0,
      );
    });
  }

  // A frozen goat only shifts its weight, flicks an ear or its tail, and turns its head a little.
  private poseIdle(t: number, speed: number, leap: number): void {
    const { rig } = this;
    const sway = Math.sin(t * 0.7) * 0.02 * (1 - Math.min(speed, 1));
    const bounce = Math.abs(Math.sin(this.phase)) * 0.03 * Math.min(speed, 1) + this.alarm * 0.04;

    rig.bone(BODY).position.set(sway, 0.68 + Math.sin(t * 1.6) * 0.006 + bounce, 0);
    rig.turn(BODY, this.alarm * Math.sin(this.phase + 0.6) * 0.13 - leap * 0.22, 0, sway * 0.8);
    rig.turn(EAR_L, 0, 0, -0.1 + flick(t, 3.7) * 0.9 + this.alarm * 0.4);
    rig.turn(EAR_R, 0, 0, 0.1 - flick(t + 1.9, 4.3) * 0.9 - this.alarm * 0.4);
    rig.turn(TAIL, 0, Math.sin(t * 9) * 0.5 * flick(t + 0.7, 2.9), 0);
  }

  // A lit goat slowly turns its head towards the light.
  private poseHead(
    goat: GoatPose,
    x: number,
    z: number,
    heading: number,
    eyeX: number,
    eyeZ: number,
    t: number,
    phase: number,
    speed: number,
  ): void {
    const { rig } = this;
    const neck = rig.bone(NECK);
    const toLight = angleDelta(heading, headingOf(eyeX - x, eyeZ - z));

    const look =
      goat.lit && goat.speed < 0.2
        ? clamp(toLight, -1.25, 1.25)
        : Math.sin(t * 0.23) * Math.sin(t * 0.31) * 0.5 * (1 - Math.min(speed, 1));

    neck.rotation.y = lerp(neck.rotation.y, look * 0.75, 0.05);
    neck.rotation.x = 0.1 + Math.sin(phase * 2) * 0.05 * speed + this.alarm * 0.25;

    // Every now and then it shakes its head, with the ears flying. In between it chews, unless it
    // is frozen with fear.
    const calm = 1 - Math.min(1, speed + this.alarm);
    const shaking = moment(t, 17, 0.7) * calm;
    const shake = Math.sin(t * 27) * shaking;

    rig.turn(
      GOAT_HEAD,
      0.05 - this.alarm * 0.25,
      neck.rotation.y * 0.5 + shake * 0.12,
      shake * 0.3,
    );

    if (shaking > 0) {
      rig.bone(EAR_L).rotation.z -= shake * 0.7;
      rig.bone(EAR_R).rotation.z -= shake * 0.7;
    }

    const chews = goat.home || Math.sin(t * 0.37) > -0.2 ? calm * (1 - moment(t, 5.5, 1.4)) : 0;
    rig.turn(
      JAW,
      0.03 + (0.5 + 0.5 * Math.sin(t * 8.5)) * 0.14 * chews + this.alarm * 0.3,
      Math.cos(t * 8.5) * 0.09 * chews,
      0,
    );
  }

  // Where its eyes are and which way it looks.
  face(face: Face): Face {
    return readFace(this.rig.bone(GOAT_HEAD).matrixWorld, 0.05, 0.1, face);
  }

  dispose(): void {
    this.rig.dispose();
  }
}

// Rises to 1 and falls again once in every period, for this many seconds.
function moment(t: number, period: number, seconds: number): number {
  const at = t % period;
  return smoothstep(0, seconds * 0.25, at) * (1 - smoothstep(seconds * 0.7, seconds, at));
}

// A short twitch that comes back every few seconds.
function flick(t: number, period: number): number {
  const at = (t % period) / period;
  return at < 0.09 ? Math.sin((at / 0.09) * Math.PI * 2) : 0;
}
