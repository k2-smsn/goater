// THE BODY OF THE MONSTER
// Its bones and its shape: a thin body with arms that are too long, two small horns, torn clothes,
// and black hair that hangs over the face.

import type * as THREE from 'three';
import { lerp } from '../../sim/maths.ts';
import { Rng } from '../../sim/rng.ts';
import { ball, limb, merge, type Rgb, skin, type Vec } from '../shapes.ts';
import type { BoneSpec } from './rig.ts';

export const PELVIS = 0;
export const BELLY = 1;
export const CHEST = 2;
export const NECK = 3;
export const HEAD = 4;
export const JAW = 5;
export const ARMS = [6, 9] as const;
export const LEGS = [12, 15] as const;
export const HAIR_FRONT = 18;
export const HAIR_BACK = 19;

// Each limb has three bones in a row: the upper part, the lower part, and the hand or foot.
const UPPER_ARM = 0.37;
export const FOREARM = 0.41;
const THIGH = 0.42;
export const SHANK = 0.42;

// The spine runs forward along z, and the back faces up, as it does while the monster crawls.
export const BONES: BoneSpec[] = [
  { parent: -1, at: [0, 0.43, -0.3] },
  { parent: PELVIS, at: [0, 0.02, 0.11] },
  { parent: BELLY, at: [0, 0.01, 0.17] },
  { parent: CHEST, at: [0, 0.03, 0.33] },
  { parent: NECK, at: [0, 0.01, 0.12] },
  { parent: HEAD, at: [0, 0.01, 0.035] },
  { parent: CHEST, at: [0.175, 0.01, 0.27] },
  { parent: ARMS[0], at: [0, -UPPER_ARM, 0] },
  { parent: ARMS[0] + 1, at: [0, -FOREARM, 0] },
  { parent: CHEST, at: [-0.175, 0.01, 0.27] },
  { parent: ARMS[1], at: [0, -UPPER_ARM, 0] },
  { parent: ARMS[1] + 1, at: [0, -FOREARM, 0] },
  { parent: PELVIS, at: [0.085, -0.01, 0] },
  { parent: LEGS[0], at: [0, -THIGH, 0] },
  { parent: LEGS[0] + 1, at: [0, -SHANK, 0] },
  { parent: PELVIS, at: [-0.085, -0.01, 0] },
  { parent: LEGS[1], at: [0, -THIGH, 0] },
  { parent: LEGS[1] + 1, at: [0, -SHANK, 0] },
  { parent: HEAD, at: [0, 0.13, 0.015] },
  { parent: HEAD, at: [0, 0.13, 0.005] },
];

// The body is as black as soot and swallows the light. Only the hands, the feet and a few hairs are
// grey like ash, so the flashlight finds them.
const SKIN: Rgb = [0.0035, 0.0038, 0.0046];
const PALE: Rgb = [0.034, 0.036, 0.04];
const HAIR: Rgb = [0.0024, 0.0026, 0.0034];
const HAIR_LIT: Rgb = [0.014, 0.015, 0.018];
const HOLLOW: Rgb = [0.001, 0.001, 0.0012];
const TEETH: Rgb = [0.09, 0.088, 0.08];
const RAGS: Rgb = [0.0046, 0.0048, 0.0056];
const HORN: Rgb = [0.026, 0.025, 0.024];

// How long the horns are compared to those of a goat, and how long the hair is in metres.
const HORN_SIZE = 0.4;
const HAIR_LONG = 0.52;

// A little larger than life, so it can be read from the camera above.
export const SCALE = 1.18;

export function monsterShape(): THREE.BufferGeometry {
  return merge([
    ...torso(),
    ...head(),
    ...arm(ARMS[0], 1),
    ...arm(ARMS[1], -1),
    ...leg(LEGS[0]),
    ...leg(LEGS[1]),
    curtain(HAIR_FRONT, 0.068, 0.084, 0.05),
    curtain(HAIR_BACK, -0.03, 0.09, 0.08),
    ...hair(HAIR_FRONT, -1.75, 1.75, 74, 501),
    ...hair(HAIR_BACK, 1.75, Math.PI * 2 - 1.75, 60, 701),
    ...rags(),
  ]);
}

function torso(): THREE.BufferGeometry[] {
  const parts = [
    skin(
      [
        { at: [0, 0, -0.1], wide: 0.06, deep: 0.05, light: 0.8 },
        { at: [0, 0.005, -0.05], wide: 0.1, deep: 0.068 },
        { at: [0, 0.01, 0.02], wide: 0.102, deep: 0.07 },
        { at: [0, 0.012, 0.1], wide: 0.092, deep: 0.066, light: 0.9 },
        { at: [0, 0.014, 0.16], wide: 0.086, deep: 0.062, light: 0.85 },
      ],
      SKIN,
      PELVIS,
      { sides: 14, folds: 0.03, seed: 3 },
    ),
    skin(
      [
        { at: [0, 0, -0.05], wide: 0.09, deep: 0.066, light: 0.9 },
        { at: [0, 0, 0.04], wide: 0.088, deep: 0.06, light: 0.85 },
        { at: [0, 0.004, 0.13], wide: 0.096, deep: 0.068 },
        { at: [0, 0.008, 0.2], wide: 0.114, deep: 0.082 },
      ],
      SKIN,
      BELLY,
      { sides: 14, folds: 0.03, seed: 4 },
    ),
    skin(
      [
        { at: [0, 0, -0.03], wide: 0.104, deep: 0.076 },
        { at: [0, 0.006, 0.07], wide: 0.13, deep: 0.092 },
        { at: [0, 0.01, 0.17], wide: 0.146, deep: 0.095 },
        { at: [0, 0.014, 0.26], wide: 0.148, deep: 0.082, light: 1.1 },
        { at: [0, 0.02, 0.32], wide: 0.09, deep: 0.06, light: 1.1 },
        { at: [0, 0.024, 0.36], wide: 0.045, deep: 0.045 },
      ],
      SKIN,
      CHEST,
      { sides: 16, folds: 0.025, seed: 6 },
    ),
    skin(
      [
        { at: [0, -0.005, -0.05], wide: 0.055, deep: 0.052 },
        { at: [0, 0.002, 0.04], wide: 0.038, deep: 0.04 },
        { at: [0, 0.012, 0.14], wide: 0.042, deep: 0.045 },
      ],
      SKIN,
      NECK,
      { sides: 10, folds: 0.05, seed: 9 },
    ),
  ];

  for (const side of [1, -1]) {
    // The shoulder blades move under the skin, and the flashlight catches their edge.
    parts.push(
      skin(
        [
          { at: [side * 0.05, 0.07, 0.07], wide: 0.02, deep: 0.01 },
          { at: [side * 0.078, 0.094, 0.15], wide: 0.044, deep: 0.02, light: 1.6 },
          { at: [side * 0.11, 0.086, 0.23], wide: 0.046, deep: 0.024, light: 2.2 },
          { at: [side * 0.155, 0.045, 0.275], wide: 0.03, deep: 0.03, light: 2.4 },
        ],
        SKIN,
        CHEST,
        { sides: 8 },
      ),
    );

    parts.push(
      limb([side * 0.02, -0.03, 0.33], [side * 0.16, 0.02, 0.29], 0.014, 0.02, SKIN, CHEST, 6),
    );
  }

  for (let i = 0; i < 5; i++) {
    parts.push(
      ball(
        [0.026, 0.026, 0.03],
        [0, 0.088 + Math.sin(i * 0.8) * 0.008, 0.02 + i * 0.062],
        SKIN,
        CHEST,
        1,
      ),
    );
  }

  return parts;
}

function head(): THREE.BufferGeometry[] {
  const parts = [
    // The hair starts right on this skull, so there is hardly any skin to see.
    ball([0.158, 0.19, 0.19], [0, 0.062, 0.012], HAIR, HEAD),
    skin(
      [
        { at: [0, 0.12, 0.066], wide: 0.052, deep: 0.03 },
        { at: [0, 0.06, 0.084], wide: 0.056, deep: 0.03 },
        { at: [0, 0.005, 0.076], wide: 0.043, deep: 0.028 },
      ],
      SKIN,
      HEAD,
      { sides: 12 },
    ),
    ball([0.02, 0.045, 0.03], [0, 0.048, 0.112], SKIN, HEAD, 1),
    ball([0.056, 0.03, 0.05], [0, 0.004, 0.086], HOLLOW, HEAD),

    // The jaw is that of a person, but it opens too far.
    skin(
      [
        { at: [0, 0.012, -0.012], wide: 0.052, deep: 0.022 },
        { at: [0, -0.016, 0.03], wide: 0.046, deep: 0.024 },
        { at: [0, -0.026, 0.066], wide: 0.03, deep: 0.02 },
      ],
      SKIN,
      JAW,
      { sides: 10 },
    ),
    ball([0.056, 0.014, 0.06], [0, 0, 0.034], HOLLOW, JAW),
  ];

  for (const side of [1, -1]) {
    parts.push(ball([0.034, 0.026, 0.022], [side * 0.033, 0.066, 0.1], HOLLOW, HEAD));
  }

  // Two small horns come up through the hair and curve back.
  for (const side of [1, -1]) {
    const reach = (out: number, up: number, back: number): Vec => [
      side * (0.05 + out * HORN_SIZE),
      0.115 + up * HORN_SIZE,
      0.05 - back * HORN_SIZE,
    ];

    parts.push(
      skin(
        [
          { at: reach(0, 0, 0), wide: 0.02, deep: 0.022, light: 0.7 },
          { at: reach(0.03, 0.15, 0.01), wide: 0.018, deep: 0.02, light: 1.1 },
          { at: reach(0.07, 0.27, 0.07), wide: 0.013, deep: 0.015 },
          { at: reach(0.11, 0.35, 0.17), wide: 0.008, deep: 0.009, light: 1.3 },
          { at: reach(0.13, 0.38, 0.26), wide: 0.002, deep: 0.002, light: 1.5 },
        ],
        HORN,
        HEAD,
        { sides: 8, folds: 0.06, seed: 21 },
      ),
    );
  }

  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * 0.0105;
    parts.push(
      limb(
        [x, -0.004, 0.106 - x * x * 14],
        [x, -0.016 - (i % 2) * 0.003, 0.106 - x * x * 14],
        0.0045,
        0.0025,
        TEETH,
        HEAD,
        4,
      ),
    );
  }

  return parts;
}

// The hair hangs like a curtain, so nothing shows between the strands.
function curtain(bone: number, z: number, wide: number, deep: number): THREE.BufferGeometry {
  const long = HAIR_LONG;
  return skin(
    [
      { at: [0, 0.055, z * 0.2], wide: wide * 0.45, deep: deep * 0.6 },
      { at: [0, 0.03, z * 0.7], wide: wide * 0.9, deep },
      { at: [0, -0.06, z], wide, deep },
      { at: [0, -long * 0.4, z], wide: wide * 0.97, deep: deep * 0.8 },
      { at: [0, -long * 0.72, z], wide: wide * 0.84, deep: deep * 0.6 },
      { at: [0, -long * 0.9, z], wide: wide * 0.5, deep: deep * 0.25 },
    ],
    HAIR,
    bone,
    { sides: 22, folds: 0.07, seed: 31 + bone },
  );
}

// Strands that start at the parting, go round the skull and hang down in uneven lengths. The front
// ones cover the face.
function hair(
  bone: number,
  from: number,
  to: number,
  count: number,
  seed: number,
): THREE.BufferGeometry[] {
  const rng = new Rng(seed);
  return Array.from({ length: count }, (_, i) => {
    const angle = lerp(from, to, (i + rng.range(0.1, 0.9)) / count);
    const x = Math.sin(angle);
    const z = Math.cos(angle);
    const long = HAIR_LONG * rng.range(0.8, 1.08);
    const loose = () => rng.range(-0.016, 0.016);
    const thick = rng.range(0.003, 0.006);

    return skin(
      [
        { at: [x * 0.02, 0.058, z * 0.025], wide: thick * 0.7, deep: 0.004 },
        { at: [x * 0.074, 0.03, z * 0.088], wide: thick, deep: 0.005, light: 1.2 },
        { at: [x * 0.094, -0.06, z * 0.118], wide: thick, deep: 0.005, light: 1.25 },
        { at: [x * 0.096 + loose(), -long * 0.45, z * 0.125 + loose()], wide: thick, deep: 0.005 },
        {
          at: [x * 0.086 + loose(), -long * 0.75, z * 0.12 + loose()],
          wide: thick * 0.8,
          deep: 0.004,
          light: 0.9,
        },
        {
          at: [x * 0.074 + loose() * 1.8, -long, z * 0.112 + loose() * 1.8],
          wide: 0.002,
          deep: 0.002,
          light: 0.8,
        },
      ],
      rng.chance(0.12) ? HAIR_LIT : HAIR,
      bone,
      { sides: 4, seed: seed + i },
    );
  });
}

function arm(first: number, side: number): THREE.BufferGeometry[] {
  const fore = first + 1;
  const hand = first + 2;

  const parts = [
    ball([0.082, 0.082, 0.082], [0, 0, 0], SKIN, first),
    skin(
      [
        { at: [0, 0.02, 0], wide: 0.036, deep: 0.04, light: 1.7 },
        { at: [0, -0.1, 0], wide: 0.034, deep: 0.037 },
        { at: [0, -0.26, 0], wide: 0.025, deep: 0.027 },
        { at: [0, -UPPER_ARM, 0], wide: 0.027, deep: 0.029, light: 1.2 },
      ],
      SKIN,
      first,
      { sides: 9, folds: 0.04, seed: 14 },
    ),
    ball([0.054, 0.054, 0.06], [0, -UPPER_ARM, -0.004], SKIN, first),
    skin(
      [
        { at: [0, 0.01, 0], wide: 0.026, deep: 0.028 },
        { at: [0, -0.1, 0], wide: 0.029, deep: 0.031 },
        { at: [0, -0.28, 0], wide: 0.019, deep: 0.018, light: 1.3 },
        { at: [0, -FOREARM, 0], wide: 0.02, deep: 0.017, light: 2.2 },
      ],
      SKIN,
      fore,
      { sides: 9, folds: 0.04, seed: 15 },
    ),
    ball([0.07, 0.032, 0.095], [0, -0.022, 0.036], PALE, hand),
  ];

  // The hand of a person, only with fingers that are too long.
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.019;
    const long = i === 1 || i === 2 ? 1.1 : 0.9;
    const knuckle: Vec = [x * 1.4, -0.004, 0.075 + 0.066 * long];
    const tip: Vec = [x * 1.8, -0.043, 0.075 + 0.14 * long];

    parts.push(limb([x, -0.022, 0.068], knuckle, 0.0105, 0.0095, PALE, hand, 6));
    parts.push(limb(knuckle, tip, 0.0095, 0.005, PALE, hand, 6));
  }

  const thumb: Vec = [side * -0.066, -0.03, 0.07];
  parts.push(limb([side * -0.026, -0.024, 0.016], thumb, 0.012, 0.009, PALE, hand, 6));
  parts.push(limb(thumb, [side * -0.074, -0.042, 0.108], 0.009, 0.005, PALE, hand, 6));

  return parts;
}

function leg(first: number): THREE.BufferGeometry[] {
  const shin = first + 1;
  const foot = first + 2;

  const parts = [
    skin(
      [
        { at: [0, 0.03, 0], wide: 0.05, deep: 0.054 },
        { at: [0, -0.09, 0], wide: 0.05, deep: 0.055 },
        { at: [0, -0.28, 0], wide: 0.038, deep: 0.042 },
        { at: [0, -THIGH, 0], wide: 0.037, deep: 0.04 },
      ],
      SKIN,
      first,
      { sides: 10, folds: 0.03, seed: 16 },
    ),
    ball([0.07, 0.074, 0.076], [0, -THIGH, 0.004], SKIN, first),
    skin(
      [
        { at: [0, 0.01, 0], wide: 0.035, deep: 0.038 },
        { at: [0, -0.11, -0.01], wide: 0.038, deep: 0.046 },
        { at: [0, -0.3, 0], wide: 0.023, deep: 0.025 },
        { at: [0, -SHANK, 0], wide: 0.025, deep: 0.027, light: 1.3 },
      ],
      SKIN,
      shin,
      { sides: 9, folds: 0.04, seed: 17 },
    ),
    skin(
      [
        { at: [0, -0.024, -0.05], wide: 0.025, deep: 0.022 },
        { at: [0, -0.014, 0.01], wide: 0.031, deep: 0.034 },
        { at: [0, -0.03, 0.1], wide: 0.038, deep: 0.018, light: 1.6 },
        { at: [0, -0.037, 0.155], wide: 0.04, deep: 0.012, light: 1.8 },
        { at: [0, -0.04, 0.19], wide: 0.03, deep: 0.008, light: 1.8 },
      ],
      SKIN,
      foot,
      { sides: 9 },
    ),
  ];

  return parts;
}

// What is left of a shirt and of trousers, with torn ends.
function rags(): THREE.BufferGeometry[] {
  const rng = new Rng(77);
  const parts = [
    skin(
      [
        { at: [0, 0, -0.06], wide: 0.112, deep: 0.082, light: 0.8 },
        { at: [0, 0.004, 0.08], wide: 0.14, deep: 0.1 },
        { at: [0, 0.01, 0.19], wide: 0.156, deep: 0.103, light: 1.15 },
        { at: [0, 0.016, 0.29], wide: 0.162, deep: 0.088, light: 1.5 },
        { at: [0, 0.02, 0.33], wide: 0.1, deep: 0.07 },
      ],
      RAGS,
      CHEST,
      { sides: 16, folds: 0.09, seed: 71, openStart: true, openEnd: true },
    ),
    skin(
      [
        { at: [0, 0, -0.15], wide: 0.05, deep: 0.04 },
        { at: [0, 0.004, -0.115], wide: 0.1, deep: 0.074 },
        { at: [0, 0.008, -0.04], wide: 0.122, deep: 0.086 },
        { at: [0, 0.01, 0.1], wide: 0.124, deep: 0.09, light: 0.9 },
      ],
      RAGS,
      PELVIS,
      { sides: 14, folds: 0.07, seed: 72, openEnd: true },
    ),
  ];

  for (const first of LEGS) {
    parts.push(
      skin(
        [
          { at: [0, 0.04, 0], wide: 0.066, deep: 0.07 },
          { at: [0, -0.12, 0], wide: 0.063, deep: 0.068 },
          { at: [0, -0.3, 0], wide: 0.056, deep: 0.061, light: 0.85 },
        ],
        RAGS,
        first,
        { sides: 12, folds: 0.1, seed: 73 + first, openEnd: true },
      ),
    );

    for (let i = 0; i < 9; i++) {
      const angle = (i / 9) * Math.PI * 2;
      parts.push(
        limb(
          [Math.sin(angle) * 0.053, -0.28, Math.cos(angle) * 0.058],
          [Math.sin(angle) * 0.056, -0.33 - rng.range(0, 0.1), Math.cos(angle) * 0.061],
          0.02,
          0.004,
          RAGS,
          first,
          4,
        ),
      );
    }
  }

  for (const first of ARMS) {
    parts.push(
      skin(
        [
          { at: [0, 0.03, 0], wide: 0.052, deep: 0.056, light: 1.3 },
          { at: [0, -0.1, 0], wide: 0.046, deep: 0.05 },
          { at: [0, -0.2, 0], wide: 0.042, deep: 0.046, light: 0.8 },
        ],
        RAGS,
        first,
        { sides: 10, folds: 0.12, seed: 79 + first, openEnd: true },
      ),
    );
  }

  for (let i = 0; i < 14; i++) {
    const angle = (i / 14) * Math.PI * 2;
    parts.push(
      limb(
        [Math.sin(angle) * 0.13, Math.cos(angle) * 0.098, 0],
        [Math.sin(angle) * 0.12, Math.cos(angle) * 0.09, -0.08 - rng.range(0, 0.1)],
        0.026,
        0.004,
        RAGS,
        CHEST,
        4,
      ),
    );
  }

  return parts;
}
