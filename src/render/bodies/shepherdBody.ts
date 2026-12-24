// THE BODY OF THE SHEPHERD
// A slim person in an old shirt, loose slacks, boots and a small, worn straw hat. The face has
// hollows for the eyes and a nose, but no eyes and no mouth. The shape is quiet, so the way they
// move tells the story.

import type * as THREE from 'three';
import { lerp, smoothstep } from '../../sim/maths.ts';
import { limb, merge, type Rgb, type Vec } from '../shapes.ts';
import type { BoneSpec } from './rig.ts';
import { restPlaces, type SoftRing, softSkin, stiff } from './softSkin.ts';

export const HIPS = 0;
export const CHEST = 1;
export const HEAD = 2;
export const ARM_L = 3;
export const FORE_L = 4;
export const ARM_R = 5;
export const FORE_R = 6;
export const LEG_L = 7;
export const SHIN_L = 8;
export const LEG_R = 9;
export const SHIN_R = 10;
export const HAT = 11;
export const TORCH = 12;
export const FOOT_L = 13;
export const FOOT_R = 14;
export const HEM = 15;
export const SPINE = 16;
export const HAND_L = 17;
export const TOES_L = 18;
export const TOES_R = 19;

// How far the shoulders and the hips are from the middle.
export const SHOULDER = 0.158;
export const HIP = 0.085;

// The distance from the elbow to the palm.
export const FOREARM = 0.3;

// The lengths of the leg, from the hip to the knee, to the ankle and to the sole.
export const THIGH = 0.415;
export const SHANK = 0.395;
export const SOLE = 0.08;

// The foot. How far the heel is behind the ankle, how far the ball of the foot is in front of it,
// and how far the toes reach. The boot bends at the ball, this high above the ground.
export const HEEL = 0.075;
export const BALL = 0.12;
export const TOES = 0.19;
export const BENDS_AT = 0.02;

// The shepherd is a little larger than life, like the monster. Everything here is measured before
// that.
export const SCALE = 1.08;

export const BONES: BoneSpec[] = [
  { parent: -1, at: [0, THIGH + SHANK + SOLE, 0] },
  { parent: SPINE, at: [0, 0.2, 0] },
  { parent: CHEST, at: [0, 0.33, 0.045] },
  { parent: CHEST, at: [SHOULDER, 0.23, 0] },
  { parent: ARM_L, at: [0, -0.3, 0] },
  { parent: CHEST, at: [-SHOULDER, 0.23, 0] },
  { parent: ARM_R, at: [0, -0.3, 0] },
  { parent: HIPS, at: [HIP, 0, 0] },
  { parent: LEG_L, at: [0, -THIGH, 0] },
  { parent: HIPS, at: [-HIP, 0, 0] },
  { parent: LEG_R, at: [0, -THIGH, 0] },
  { parent: HEAD, at: [0, 0.2, -0.01] },
  { parent: FORE_R, at: [0, 0, 0] },
  { parent: SHIN_L, at: [0, -SHANK, 0] },
  { parent: SHIN_R, at: [0, -SHANK, 0] },
  { parent: HIPS, at: [0, 0.08, 0] },
  { parent: HIPS, at: [0, 0.08, 0] },
  { parent: FORE_L, at: [0, -0.225, 0] },
  { parent: FOOT_L, at: [0, BENDS_AT - SOLE, BALL] },
  { parent: FOOT_R, at: [0, BENDS_AT - SOLE, BALL] },
];

const REST = restPlaces(BONES);

// The shirt is washed out and light enough to stand out from the ground, but it is cooler and
// darker than any goat.
const SHIRT: Rgb = [0.25, 0.3, 0.33];
const TROUSERS: Rgb = [0.2, 0.165, 0.125];
const BOOT: Rgb = [0.075, 0.08, 0.075];
const SKIN: Rgb = [0.42, 0.265, 0.17];
const HAIR: Rgb = [0.03, 0.026, 0.025];
const STRAW: Rgb = [0.5, 0.37, 0.18];
const BAND: Rgb = [0.13, 0.07, 0.05];
const METAL: Rgb = [0.3, 0.31, 0.33];

interface Cloth {
  // The line that the cloth folds around.
  x: number;
  seed: number;

  // How deep the creases are in metres, how many run round the body, and how many times they wind
  // from end to end.
  depth: number;
  round: number;
  winds: number;

  // How strong the creases are at a place between 0 and 1.
  where: (along: number) => number;
}

// Creases that run round a piece of cloth at a slant and break off again. They are pressed in and
// darker, and the cloth between them bulges a little.
function crease(cloth: Cloth, spot: THREE.Vector3, angle: number, along: number): number {
  const { x, seed, depth, round, winds, where } = cloth;
  const one = 1 - Math.abs(Math.sin((angle * round + along * winds * 6.28 + seed) / 2));
  const two = 1 - Math.abs(Math.sin((angle * (round - 1) - along * winds * 7.9 + seed * 2.3) / 2));
  const broken = Math.sin(angle * 2 + seed * 3 + along * 11) * 0.5 + 0.5;
  const line = Math.max(one ** 4 * broken, two ** 4 * (1 - broken)) * where(along);
  const push = 1 + ((0.25 * where(along) - line) * depth) / 0.08;

  spot.x = x + (spot.x - x) * push;
  spot.z *= push;

  return (
    (1 - 0.5 * line) *
    (1 +
      0.06 * Math.sin(angle * 3 + along * 17 + seed) +
      0.05 * Math.sin(angle * 7 - along * 31 + seed))
  );
}

function shirt(): THREE.BufferGeometry[] {
  const chain = [HEM, SPINE, CHEST];

  // It is loose around the waist, and tight between the shoulders.
  const cloth: Cloth = {
    x: 0,
    seed: 2,
    depth: 0.014,
    round: 4,
    winds: 2,
    where: (along) => smoothstep(0, 0.12, along) * lerp(1, 0.15, smoothstep(0.4, 0.8, along)),
  };

  return [
    // It hangs loose over the trousers and is a little longer at the back.
    softSkin(
      [
        { at: [0, 0.758, -0.004], wide: 0.158, deep: 0.122, light: 0.5, follows: 0 },
        { at: [0, 0.782, -0.004], wide: 0.163, deep: 0.127, light: 0.75, follows: 0 },
        { at: [0, 0.87, -0.004], wide: 0.158, deep: 0.122, light: 0.95, follows: 0.05 },
        { at: [0, 0.98, 0.004], wide: 0.147, deep: 0.108, light: 0.95, follows: 0.5 },
        { at: [0, 1.09, 0.008], wide: 0.146, deep: 0.106, follows: 1.15, round: 0.88 },
        { at: [0, 1.2, 0], wide: 0.15, deep: 0.112, follows: 1.6, round: 0.76 },
        { at: [0, 1.3, -0.01], wide: 0.156, deep: 0.108, light: 1.04, follows: 1.95, round: 0.66 },
        { at: [0, 1.375, -0.012], wide: 0.148, deep: 0.092, light: 1.08, follows: 2, round: 0.68 },
        { at: [0, 1.428, -0.002], wide: 0.104, deep: 0.076, light: 1.06, follows: 2, round: 0.85 },
        { at: [0, 1.467, 0.014], wide: 0.066, deep: 0.063, light: 0.9, follows: 2 },
        { at: [0, 1.486, 0.021], wide: 0.055, deep: 0.056, light: 0.7, follows: 2 },
      ],
      SHIRT,
      chain,
      REST,
      {
        sides: 44,
        steps: 5,
        hollow: true,

        change: (spot, angle, along) => {
          const light = crease(cloth, spot, angle, along);
          if (spot.z < 0) spot.y += spot.z * 0.26 * smoothstep(0.16, 0, along);

          // The arms take the light from the sides.
          return (
            light *
            lerp(
              1,
              0.9,
              smoothstep(0.75, 1, Math.abs(Math.cos(angle))) *
                smoothstep(0.66, 0.5, along) *
                smoothstep(0.1, 0.3, along),
            )
          );
        },
      },
    ),
    softSkin(
      [
        { at: [0, 1.42, 0.006], wide: 0.044, deep: 0.046, light: 0.4, follows: 0 },
        { at: [0, 1.47, 0.02], wide: 0.042, deep: 0.044, light: 0.55, follows: 0.2 },
        { at: [0, 1.515, 0.038], wide: 0.042, deep: 0.046, light: 0.6, follows: 0.8 },
        { at: [0, 1.565, 0.05], wide: 0.044, deep: 0.048, light: 0.5, follows: 1 },
      ],
      SKIN,
      [CHEST, HEAD],
      REST,
      { sides: 12, hollow: true },
    ),
  ];
}

function sleeve(side: number, arm: number, fore: number, seed: number): THREE.BufferGeometry[] {
  const x = side * SHOULDER;

  // The cloth gathers at the elbow and above the hand.
  const cloth: Cloth = {
    x,
    seed,
    depth: 0.011,
    round: 2,
    winds: 4,

    where: (along) =>
      0.35 +
      0.65 *
        Math.max(
          smoothstep(0.42, 0.56, along) * smoothstep(0.78, 0.64, along),
          smoothstep(0.78, 0.92, along),
        ),
  };

  return [
    // It starts inside the shirt, so the shoulder is one slope from the neck to the arm.
    softSkin(
      [
        { at: [side * 0.045, 1.43, -0.004], wide: 0.05, deep: 0.042, follows: 0 },
        { at: [side * 0.096, 1.404, -0.008], wide: 0.06, deep: 0.05, light: 1.05, follows: 0.12 },
        { at: [side * 0.14, 1.38, -0.007], wide: 0.064, deep: 0.055, light: 1.05, follows: 0.5 },
        { at: [x * 1.02, 1.33, -0.003], wide: 0.061, deep: 0.053, light: 1.02, follows: 0.9 },
        { at: [x * 1.03, 1.25, 0], wide: 0.056, deep: 0.05, follows: 1 },
        { at: [x, 1.16, 0], wide: 0.051, deep: 0.047, follows: 1.1 },
        { at: [x, 1.1, 0], wide: 0.049, deep: 0.046, light: 0.95, follows: 1.5 },
        { at: [x, 1.04, 0], wide: 0.048, deep: 0.044, follows: 1.9 },
        { at: [x, 0.96, 0], wide: 0.045, deep: 0.042, follows: 2 },
        { at: [x, 0.898, 0], wide: 0.041, deep: 0.039, light: 0.9, follows: 2 },
        { at: [x, 0.866, 0], wide: 0.043, deep: 0.041, light: 0.65, follows: 2 },
      ],
      SHIRT,
      [CHEST, arm, fore],
      REST,
      {
        sides: 22,
        steps: 5,
        hollow: true,
        across: [0, 0, 1],
        change: (spot, angle, along) => (along < 0.3 ? 1 : crease(cloth, spot, angle, along)),
      },
    ),
  ];
}

// The free hand hangs with the palm to the leg and the fingers a little bent.
function openHand(side: number, fore: number, hand: number): THREE.BufferGeometry[] {
  const at = (x: number, y: number, z: number): Vec => [
    side * (SHOULDER - x),
    REST[fore]![1] - y,
    z,
  ];

  const finger = (rings: SoftRing[]) =>
    softSkin(rings, SKIN, [hand], REST, { sides: 8, across: [0, 0, 1], steps: 2 });

  const parts = [
    softSkin(
      [
        { at: at(0, 0.2, 0), wide: 0.023, deep: 0.02, light: 0.6 },
        { at: at(0, 0.235, 0), wide: 0.023, deep: 0.018, follows: 0.6 },
        { at: at(0, 0.275, 0.003), wide: 0.034, deep: 0.017, follows: 1 },
        { at: at(0.003, 0.315, 0.005), wide: 0.037, deep: 0.015, follows: 1 },
        { at: at(0.008, 0.34, 0.005), wide: 0.034, deep: 0.012, light: 0.95, follows: 1 },
      ],
      SKIN,
      [fore, hand],
      REST,
      { sides: 12, across: [0, 0, 1] },
    ),
    finger([
      { at: at(0, 0.262, 0.022), wide: 0.013, deep: 0.012 },
      { at: at(0.006, 0.29, 0.043), wide: 0.0105, deep: 0.01 },
      { at: at(0.014, 0.322, 0.05), wide: 0.0085, deep: 0.008 },
    ]),
  ];

  for (let i = 0; i < 4; i++) {
    const z = 0.031 - i * 0.0178;
    const long = [0.9, 1.05, 1, 0.78][i]!;

    parts.push(
      finger([
        { at: at(0.005, 0.325, z), wide: 0.0095, deep: 0.0105 },
        { at: at(0.013, 0.325 + 0.031 * long, z * 0.96), wide: 0.0092, deep: 0.0095 },
        { at: at(0.031, 0.325 + 0.05 * long, z * 0.9), wide: 0.0082, deep: 0.0085 },
        { at: at(0.049, 0.325 + 0.052 * long, z * 0.86), wide: 0.0065, deep: 0.0065 },
      ]),
    );
  }

  return parts;
}

// The other hand is closed around the flashlight.
function gripHand(side: number, fore: number): THREE.BufferGeometry[] {
  const x = side * SHOULDER;
  const y = REST[fore]![1];

  return [
    softSkin(
      [
        { at: [x, y - 0.2, 0], wide: 0.023, deep: 0.02, light: 0.6 },
        { at: [x, y - 0.24, -0.002], wide: 0.025, deep: 0.021 },
        { at: [x, y - 0.27, 0], wide: 0.036, deep: 0.032 },
        { at: [x, y - 0.305, 0.002], wide: 0.039, deep: 0.035, light: 1.04 },
        { at: [x, y - 0.335, 0.002], wide: 0.033, deep: 0.031, light: 0.9 },
      ],
      SKIN,
      [fore],
      REST,
      {
        sides: 14,
        across: [0, 0, 1],

        // The gaps between the fingers are only darker lines at the front of the fist.
        change: (spot) =>
          spot.z > 0.008
            ? 0.86 + 0.16 * Math.abs(Math.sin(((y - spot.y - 0.262) / 0.019) * Math.PI))
            : 1,
      },
    ),
    softSkin(
      [
        { at: [x - side * 0.026, y - 0.262, 0.004], wide: 0.013, deep: 0.012 },
        { at: [x - side * 0.036, y - 0.295, 0.02], wide: 0.011, deep: 0.011 },
        { at: [x - side * 0.03, y - 0.326, 0.032], wide: 0.008, deep: 0.008 },
      ],
      SKIN,
      [fore],
      REST,
      { sides: 8, steps: 2 },
    ),
  ];
}

function torch(): THREE.BufferGeometry[] {
  return [
    limb([0, -0.25, 0], [0, -0.44, 0], 0.018, 0.019, METAL, TORCH, 12),
    limb([0, -0.44, 0], [0, -0.48, 0], 0.02, 0.032, METAL, TORCH, 12),
    limb([0, -0.48, 0], [0, -0.52, 0], 0.033, 0.034, METAL, TORCH, 12),
  ].map(stiff);
}

// A leg under old slacks. The thigh gets narrower towards the knee, the kneecap shows, and the
// cloth hangs from the calf. Only the few centimetres around the knee bend, so both halves of the
// leg stay straight and the knee is a corner.
function trousers(side: number, leg: number, shin: number, seed: number): THREE.BufferGeometry {
  const x = side * HIP;
  const knee = REST[shin]![1];

  // The cloth gathers behind the knee, and most of all where it lies on the boot.
  const cloth: Cloth = {
    x,
    seed,
    depth: 0.01,
    round: 2,
    winds: 4,

    where: (along) =>
      0.2 +
      0.8 *
        Math.max(
          smoothstep(0.34, 0.46, along) * smoothstep(0.66, 0.56, along) * 0.35,
          smoothstep(0.8, 0.95, along),
        ),
  };

  return softSkin(
    [
      { at: [side * 0.05, 0.97, -0.014], wide: 0.056, deep: 0.068, light: 0.8, follows: 0 },
      { at: [side * 0.056, 0.9, -0.011], wide: 0.07, deep: 0.086, follows: 0.3 },
      { at: [side * 0.07, 0.82, -0.004], wide: 0.075, deep: 0.093, follows: 0.8 },
      { at: [x, 0.72, 0.003], wide: 0.074, deep: 0.084, follows: 1 },
      { at: [x, 0.62, 0.006], wide: 0.067, deep: 0.074, follows: 1 },

      // The bend is short, so the knee keeps its corner.
      { at: [x, knee + 0.085, 0.006], wide: 0.061, deep: 0.069, follows: 1 },
      { at: [x, knee + 0.045, 0.007], wide: 0.058, deep: 0.067, light: 1.02, follows: 1 },
      { at: [x, knee, 0.009], wide: 0.0565, deep: 0.0655, light: 1.06, follows: 1.5 },
      { at: [x, knee - 0.045, 0.003], wide: 0.0555, deep: 0.063, light: 1.01, follows: 2 },
      { at: [x, knee - 0.09, -0.003], wide: 0.055, deep: 0.063, follows: 2 },
      { at: [x, knee - 0.145, -0.008], wide: 0.055, deep: 0.063, follows: 2 },
      { at: [x, knee - 0.23, -0.0075], wide: 0.051, deep: 0.059, follows: 2 },
      { at: [x, knee - 0.31, -0.004], wide: 0.05, deep: 0.0575, follows: 2 },
      { at: [x, knee - 0.36, 0], wide: 0.053, deep: 0.062, light: 0.9, follows: 2 },
      { at: [x, knee - 0.385, 0.002], wide: 0.05, deep: 0.059, light: 0.6, follows: 2 },
    ],
    TROUSERS,
    [HIPS, leg, shin],
    REST,
    {
      sides: 24,
      steps: 5,
      hollow: true,

      change: (spot, angle, along) => {
        const light = along < 0.2 ? 1 : crease(cloth, spot, angle, along);

        // Between the legs it is darker.
        return light * (side * Math.cos(angle) < -0.4 && along < 0.5 ? 0.7 : 1);
      },
    },
  );
}

function boot(side: number, shin: number, foot: number, toes: number): THREE.BufferGeometry[] {
  const x = side * HIP;

  // The sole is flat, a little wider than the leather, and leaves the ground between the heel and
  // the ball of the foot.
  const sole = (spot: THREE.Vector3) => {
    const arch = 0.009 * smoothstep(-0.028, -0.016, spot.z) * smoothstep(0.075, 0.03, spot.z);
    spot.y = Math.max(spot.y, arch);

    const low = smoothstep(0.024, 0.018, spot.y);
    spot.x = x + (spot.x - x) * (1 + 0.07 * low);

    return 1 - 0.45 * low;
  };

  return [
    softSkin(
      [
        { at: [x, 0.25, -0.01], wide: 0.043, deep: 0.05, follows: 0 },
        { at: [x, 0.14, -0.01], wide: 0.04, deep: 0.048, follows: 0 },
        { at: [x, 0.105, -0.007], wide: 0.04, deep: 0.049, follows: 0.4 },
        { at: [x, 0.075, -0.003], wide: 0.041, deep: 0.051, follows: 0.8 },
        { at: [x, 0.05, 0], wide: 0.04, deep: 0.05, follows: 1 },
      ],
      BOOT,
      [shin, foot],
      REST,
      { sides: 16 },
    ),
    softSkin(
      [
        { at: [x, 0.036, -HEEL - 0.018], wide: 0.003, deep: 0.004, follows: 0 },
        { at: [x, 0.037, -HEEL - 0.013], wide: 0.022, deep: 0.029, follows: 0, round: 0.95 },
        { at: [x, 0.041, -HEEL + 0.004], wide: 0.036, deep: 0.046, follows: 0, round: 0.85 },
        { at: [x, 0.046, -0.03], wide: 0.04, deep: 0.054, follows: 0, round: 0.85 },
        { at: [x + side * 0.002, 0.045, 0.03], wide: 0.042, deep: 0.054, follows: 0, round: 0.85 },
        { at: [x + side * 0.004, 0.035, 0.08], wide: 0.046, deep: 0.042, follows: 0, round: 0.8 },
        { at: [x + side * 0.004, 0.029, BALL], wide: 0.047, deep: 0.036, follows: 0.5, round: 0.8 },
        {
          at: [x + side * 0.002, 0.026, BALL + 0.035],
          wide: 0.044,
          deep: 0.033,
          follows: 1,
          round: 0.8,
        },
        {
          at: [x - side * 0.002, 0.024, TOES - 0.009],
          wide: 0.03,
          deep: 0.027,
          follows: 1,
          round: 0.9,
        },
        { at: [x - side * 0.004, 0.022, TOES], wide: 0.013, deep: 0.013, follows: 1 },
      ],
      BOOT,
      [foot, toes],
      REST,
      { sides: 20, steps: 4, change: sole },
    ),
  ];
}

// The face is only light and shade: a brow, two hollows below it, a nose and a jaw.
function head(): THREE.BufferGeometry[] {
  const [, y, back] = REST[HEAD]!;
  const face = (spot: THREE.Vector3) => {
    const [x, up, front] = [spot.x, spot.y - y, spot.z - back];
    if (front < 0.03) return 1;

    const hollow = Math.exp(-(((Math.abs(x) - 0.031) / 0.019) ** 2) - ((up - 0.122) / 0.017) ** 2);
    const nose = Math.exp(-((x / 0.0125) ** 2) - ((up - 0.093) / 0.024) ** 2);
    const lips = Math.exp(-((x / 0.026) ** 2) - ((up - 0.047) / 0.008) ** 2);

    spot.z += nose * 0.016 - hollow * 0.009;
    return 1 - hollow * 0.62 - lips * 0.16 + nose * 0.05;
  };

  const at = (up: number, front: number): Vec => [0, y + up, back + front];
  return [
    softSkin(
      [
        { at: at(-0.004, 0.034), wide: 0.028, deep: 0.032, light: 0.6 },
        { at: at(0.012, 0.03), wide: 0.047, deep: 0.056, light: 0.8 },
        { at: at(0.045, 0.02), wide: 0.063, deep: 0.08 },
        { at: at(0.085, 0.01), wide: 0.075, deep: 0.093 },
        { at: at(0.13, 0.002), wide: 0.081, deep: 0.101 },
        { at: at(0.175, -0.003), wide: 0.081, deep: 0.102 },
        { at: at(0.215, -0.006), wide: 0.067, deep: 0.086 },
        { at: at(0.242, -0.008), wide: 0.037, deep: 0.049 },
        { at: at(0.25, -0.008), wide: 0.01, deep: 0.013 },
      ],
      SKIN,
      [HEAD],
      REST,
      { sides: 36, steps: 5, level: true, change: face },
    ),
    ...[1, -1].map((side) =>
      softSkin(
        [
          { at: [side * 0.076, y + 0.082, back - 0.008], wide: 0.008, deep: 0.012, light: 0.8 },
          { at: [side * 0.083, y + 0.105, back - 0.012], wide: 0.009, deep: 0.018 },
          { at: [side * 0.083, y + 0.13, back - 0.016], wide: 0.007, deep: 0.014 },
        ],
        SKIN,
        [HEAD],
        REST,
        { sides: 8, level: true },
      ),
    ),
    ...hair(y, back),
  ];
}

// Short and dark, with an uneven edge that is higher over the forehead and the ears than at the
// neck.
function hair(y: number, back: number): THREE.BufferGeometry[] {
  const at = (up: number, front: number): Vec => [0, y + up, back + front];
  return [
    softSkin(
      [
        { at: at(0.15, -0.012), wide: 0.074, deep: 0.092, light: 0.6 },
        { at: at(0.155, -0.012), wide: 0.088, deep: 0.108 },
        { at: at(0.19, -0.012), wide: 0.09, deep: 0.112 },
        { at: at(0.228, -0.012), wide: 0.076, deep: 0.097, light: 1.2 },
        { at: at(0.262, -0.014), wide: 0.044, deep: 0.057, light: 1.3 },
        { at: at(0.272, -0.014), wide: 0.012, deep: 0.016, light: 1.3 },
      ],
      HAIR,
      [HEAD],
      REST,
      {
        sides: 44,
        steps: 4,
        level: true,

        change: (spot, angle, along) => {
          const lock =
            Math.sin(angle * 9 + along * 7) * 0.55 + Math.sin(angle * 14 - along * 4 + 1) * 0.45;
          const [x, z] = [spot.x, spot.z - back + 0.012];

          // From the ears to the neck, the lower edge hangs further down and lies closer to the head.
          const behind = smoothstep(0.35, -0.55, z / 0.1);
          const low = smoothstep(0.45, 0, along);

          spot.y -= low * (behind * 0.108 + lock * 0.014);
          const push = 1 + lock * 0.03 - low * behind * 0.14;

          spot.x = x * push;
          spot.z = back - 0.012 + z * push;

          return 1 + lock * 0.4;
        },
      },
    ),
  ];
}

// Old straw that lost its shape. The crown is round, and the soft brim hangs down, lower on one
// side than on the other.
function hat(): THREE.BufferGeometry[] {
  const [, y, back] = REST[HAT]!;
  const at = (up: number): Vec => [0, y + up, back];

  const sag = (spot: THREE.Vector3, angle: number) => {
    const reach = Math.hypot(spot.x, spot.z - back);
    const out = smoothstep(0.11, 0.27, reach);

    spot.y -=
      out *
      (0.05 +
        Math.sin(angle + 0.6) * 0.012 +
        Math.sin(angle * 2 + 0.7) * 0.007 +
        Math.sin(angle * 5 + 2) * 0.004);

    // The straw is woven in rings, and it is dark where many hands touched it.
    return (
      1 +
      Math.sin(angle * 5 + reach * 30) * 0.09 +
      Math.sin(angle * 2 - reach * 19) * 0.09 +
      Math.sin(reach * 330 + angle) * 0.05 * out
    );
  };

  return [
    softSkin(
      [
        { at: at(-0.012), wide: 0.03, deep: 0.03, light: 0.25 },
        { at: at(-0.012), wide: 0.1, deep: 0.115, light: 0.25 },
        { at: at(-0.012), wide: 0.18, deep: 0.192, light: 0.4 },
        { at: at(-0.009), wide: 0.248, deep: 0.258, light: 0.5 },
        { at: at(-0.004), wide: 0.254, deep: 0.264, light: 0.9 },
        { at: at(0.001), wide: 0.248, deep: 0.258, light: 1 },
        { at: at(0.006), wide: 0.185, deep: 0.197, light: 1 },
        { at: at(0.014), wide: 0.125, deep: 0.142, light: 0.85 },
        { at: at(0.034), wide: 0.108, deep: 0.126, light: 0.85 },
        { at: at(0.07), wide: 0.1, deep: 0.117, light: 1.02 },
        { at: at(0.1), wide: 0.083, deep: 0.098, light: 1.08 },
        { at: at(0.119), wide: 0.05, deep: 0.06, light: 1.1 },
        { at: at(0.125), wide: 0.014, deep: 0.017, light: 1.1 },
      ],
      STRAW,
      [HAT],
      REST,
      { sides: 36, steps: 4, level: true, change: sag },
    ),
    softSkin(
      [
        { at: at(0.022), wide: 0.115, deep: 0.133 },
        { at: at(0.034), wide: 0.111, deep: 0.129 },
        { at: at(0.046), wide: 0.11, deep: 0.128 },
      ],
      BAND,
      [HAT],
      REST,
      { sides: 28, steps: 1, level: true, hollow: true },
    ),
  ];
}

export function shepherdGeometry(): THREE.BufferGeometry {
  return merge([
    ...shirt(),
    ...sleeve(1, ARM_L, FORE_L, 1),
    ...sleeve(-1, ARM_R, FORE_R, 4),
    ...openHand(1, FORE_L, HAND_L),
    ...gripHand(-1, FORE_R),
    ...torch(),
    trousers(1, LEG_L, SHIN_L, 2),
    trousers(-1, LEG_R, SHIN_R, 5),
    ...boot(1, SHIN_L, FOOT_L, TOES_L),
    ...boot(-1, SHIN_R, FOOT_R, TOES_R),
    ...head(),
    ...hat(),
  ]);
}
