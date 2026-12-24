// THE MONSTER MODEL
// A thin human who moves in ways a person should not be able to. Long black hair hangs over the
// face, the arms are too long, and the back bends too far. It is almost black, so even the
// flashlight only picks out some hair, a shoulder or a hand. It crawls on hands and feet, gets up
// to run, and stands up straight to stare and to growl.

import * as THREE from 'three';
import { angleDelta, approach, clamp, headingOf, lerp, smoothstep } from '../../sim/maths.ts';
import { bobHeight, type Monster } from '../../sim/monster.ts';
import { Rng } from '../../sim/rng.ts';
import type { SharedUniforms } from '../light/materials.ts';
import { ball, limb, merge, type Rgb, skin, type Vec } from '../shapes.ts';
import { type Face, readFace } from './eyes.ts';
import type { Mauling } from './mauling.ts';
import { type BoneSpec, Rig } from './rig.ts';

const PELVIS = 0;
const BELLY = 1;
const CHEST = 2;
const NECK = 3;
const HEAD = 4;
const JAW = 5;
const ARMS = [6, 9] as const;
const LEGS = [12, 15] as const;
const HAIR_FRONT = 18;
const HAIR_BACK = 19;

// Each limb has three bones in a row: the upper part, the lower part, and the hand or foot.
const UPPER_ARM = 0.37;
const FOREARM = 0.41;
const THIGH = 0.42;
const SHANK = 0.42;

// The spine runs forward along z, and the back faces up, as it does while the monster crawls.
const BONES: BoneSpec[] = [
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
const SCALE = 1.18;

// THE BODY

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

// SHAPES OF THE WHOLE BODY
// One shape is a row of numbers, so two of them can be mixed. The first ones move and turn the
// body. After them come the two hands and the two feet, each with a place on the ground around the
// monster and how far it points down.
const HIP_Y = 0;
const HIP_Z = 1;
const PITCH_HIPS = 2;
const PITCH_BELLY = 3;
const PITCH_CHEST = 4;
const TWIST = 5;
const ROLL = 6;
const PITCH_NECK = 7;
const PITCH_HEAD = 8;
const LOOKS_TO = 9;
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

function setBody(
  s: Shape,
  hipY: number,
  hipZ: number,
  hips: number,
  belly: number,
  chest: number,
  neck: number,
  head: number,
): void {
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

// Metres for one full round of all limbs while it crawls and while it hunts, and the share of that
// round in which a hand or foot stays on the ground. The last numbers are for a fast crawl.
const ROUND = [1.4, 2.7, 1.9] as const;
const GROUNDED = [0.62, 0.36, 0.5] as const;

// When each hand and foot takes its turn. Crawling, a hand moves with the foot of the other side.
// Hunting, it gallops.
const TURN_CRAWL = [0, 0.5, 0.5, 1] as const;
const TURN_HUNT = [0, 0.13, 0.5, 0.62] as const;

// How long it takes to stand up for a stare, and to bend down into a run, in seconds.
const GETS_UP = 0.6;
const BENDS = 0.22;

// How much of its movement the hair makes by itself. The rest it takes over from the head.
const HANGS = 0.82;

// What the monster does in the picture after it has caught the shepherd, which the rules know
// nothing about.
export interface Attack {
  // How high it is above the ground while it leaps.
  lift: number;

  // How far each hand has come down in its strike, from 0 for raised to 1 for down, and the other
  // movements of the mauling.
  blows: Pick<Mauling, 'strikes' | 'rakes' | 'bite' | 'grip' | 'lifted'>;
}

// What it walks on, which decides how it moves in a chase. In tall grass it runs up and down, and
// drops to its hands in between. In mud it stays on its hands, which share its weight on the soft
// ground.
export type Footing = 'open' | 'grass' | 'mud';

export class MonsterModel {
  readonly rig: Rig;

  // The height of the highest point, which decides whether it shows above the grass.
  rise = 0;

  // How loud it growls right now in the picture, from 0 to 1.
  growling = 0;

  // How far its eyes have turned red, from 0 to 1. They do as long as it knows of the shepherd.
  glare = 0;

  private readonly now: Shape = new Float32Array(NUMBERS);
  private readonly other: Shape = new Float32Array(NUMBERS);
  private phase = 0;
  private lastWalked = 0;
  private lastHeading = 0;
  private going = 0;

  // How much of a fast crawl it uses, from 0 to 1.
  private haste = 0;
  private hunt = 0;
  private sniff = 0;

  // How far it has got up to run, from 0 for on its hands to 1.
  private upright = 0;
  private attacking = 0;
  private roll = 0;
  private look = 0;

  // How far it has stood up like a person, from 0 to 1.
  private stood = 0;
  private lastGrowl = 0;
  private growlTotal = 1;

  // How far the hair swings back and to the side, in radians.
  private hairBack = 0;
  private hairSide = 0;
  private readonly end = new THREE.Vector3();
  private readonly pole = new THREE.Vector3();
  private readonly toParent = new THREE.Matrix4();
  private readonly unscaled = new THREE.Matrix4();
  private readonly turned = new THREE.Quaternion();
  private readonly wanted = new THREE.Quaternion();
  private readonly angles = new THREE.Euler();

  constructor(shared: SharedUniforms) {
    const parts = [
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
    ];

    this.rig = new Rig(BONES, merge(parts), shared);
    this.rig.uniforms.uRim.value = 0.05;
    this.rig.uniforms.uHaze.value = 0.04;
    this.rig.root.scale.setScalar(SCALE);
  }

  // The player is given to let it look at them.
  pose(
    monster: Monster,
    x: number,
    z: number,
    heading: number,
    alpha: number,
    time: number,
    dt: number,
    player: { x: number; z: number },
    footing: Footing = 'open',
    attack: Attack | null = null,
  ): void {
    const { rig, now, other } = this;
    const chasing = monster.state === 'chase';

    this.follow(monster, heading, dt, attack !== null);
    const bob =
      footing === 'grass' ? bobHeight(lerp(monster.prevBobPhase, monster.bobPhase, alpha)) : 1;
    const rear = this.rearing(monster, dt);

    const wanted =
      attack !== null || rear > 0.4
        ? 1.25
        : chasing
          ? bob
          : monster.state === 'search'
            ? 0.12
            : lerp(0.34, 0, this.haste);

    this.rise = lerp(this.rise, wanted, 1 - Math.exp(-dt * (chasing ? 16 : 4)));
    this.upright = lerp(
      this.upright,
      chasing && footing !== 'mud' ? smoothstep(0.15, 0.6, bob) : 0,
      1 - Math.exp(-dt * (chasing ? 13 : 5)),
    );

    const red = monster.hunts || attack !== null;
    this.glare = approach(this.glare, red ? 1 : 0, dt * (red ? 3.5 : 0.8));

    const aware = attack !== null || (monster.isAfterPlayer && monster.seesPlayer);
    const towards = clamp(angleDelta(heading, headingOf(player.x - x, player.z - z)), -1.15, 1.15);

    this.look = lerp(this.look, aware && attack === null ? towards : 0, 1 - Math.exp(-dt * 7));

    this.crawl(monster, time);
    this.run(other, time);
    mix(now, other, this.upright);
    this.standUp(other, time);
    mix(now, other, rear);

    if (attack !== null) {
      this.strike(other, attack, time);
      mix(now, other, this.attacking);
    }

    rig.root.position.set(x, attack?.lift ?? 0, z);
    rig.root.rotation.y = heading;
    this.apply(Math.max(rear, this.attacking, this.upright));
    this.hangLoose(time, dt);
    rig.sync();
  }

  // Slowly changes how much of each movement it uses.
  private follow(monster: Monster, heading: number, dt: number, attacks: boolean): void {
    const chasing = monster.state === 'chase';
    this.hunt = approach(this.hunt, chasing ? 1 : 0, dt * 4);
    this.sniff = approach(this.sniff, monster.state === 'search' ? 1 : 0, dt * 2.5);
    this.attacking = approach(this.attacking, attacks ? 1 : 0, dt * 9);
    this.going = approach(this.going, clamp(monster.speed / 1.3, 0, 1), dt * 5);
    this.haste = approach(this.haste, chasing ? 0 : smoothstep(2.4, 4.2, monster.speed), dt * 4);
    this.phase += clamp(monster.walked - this.lastWalked, 0, 1) / this.stride(ROUND);
    this.lastWalked = monster.walked;

    // It leans into its turns.
    const turning = dt > 0 ? clamp(angleDelta(this.lastHeading, heading) / dt, -5, 5) : 0;

    this.roll = lerp(this.roll, -turning * 0.075 * this.going, 1 - Math.exp(-dt * 8));
    this.lastHeading = heading;

    // The air pushes the hair back while it runs.
    const wind = clamp(monster.speed / 6, 0, 1) * 0.85 * this.going;

    this.hairBack = lerp(this.hairBack, wind, 1 - Math.exp(-dt * 5));
    this.hairSide = lerp(this.hairSide, clamp(turning * 0.12, -0.5, 0.5), 1 - Math.exp(-dt * 5));
  }

  // Mixes the numbers of a crawl, a hunt and a fast crawl.
  private stride([crawl, hunt, fast]: readonly [number, number, number]): number {
    return lerp(lerp(crawl, fast, this.haste), hunt, this.hunt);
  }

  // How far it has stood up, from 0 to 1. It gets up slowly to stare, throws its head back for the
  // growl, and bends down to run while the growl ends.
  private rearing(monster: Monster, dt: number): number {
    if (monster.growl > this.lastGrowl + 0.01) this.growlTotal = monster.growl;
    this.lastGrowl = monster.growl;

    const stands = monster.state === 'stare' || monster.growl > BENDS;
    this.stood = approach(this.stood, stands ? 1 : 0, dt / (stands ? GETS_UP : BENDS));

    const passed = this.growlTotal - monster.growl;
    const growls = monster.growl > 0 ? smoothstep(0, 0.14, passed) : 0;

    this.growling = growls > this.growling ? growls : approach(this.growling, growls, dt * 3);
    return smoothstep(0, 1, this.stood);
  }

  // On hands and feet, from a slow crawl to a gallop. The back sags between the hips and the
  // shoulders.
  private crawl(monster: Monster, time: number): void {
    const { now: s, hunt, sniff, going, haste } = this;
    const up = Math.min(1, this.rise);
    const turn = this.phase * Math.PI * 2;
    const curious = monster.state === 'investigate' ? 1 : 0;

    setBody(
      s,
      0.45 + up * 0.05 + curious * 0.05 + hunt * 0.03 - haste * 0.07,
      -0.3,
      0.34 - up * 0.08,
      -0.36,
      -0.24 - up * 0.06 + sniff * 0.16,
      -0.1 + sniff * 0.5 - curious * 0.15,
      0.26 + sniff * 0.2,
    );

    s[HIP_Y]! +=
      Math.cos(turn * 2) * 0.012 * going * (1 - hunt) + Math.sin(turn) * 0.045 * hunt * going;
    s[PITCH_HIPS]! += Math.sin(turn + 0.6) * 0.2 * hunt * going;
    s[PITCH_CHEST]! -= Math.sin(turn + 0.1) * 0.26 * hunt * going;
    s[PITCH_NECK]! += Math.sin(turn) * 0.12 * hunt * going;
    s[TWIST] = Math.sin(turn) * 0.2 * going * (1 - hunt);
    s[ROLL] = this.roll + Math.cos(turn) * 0.07 * going * (1 - hunt);

    // It looks around while it wanders, and sweeps its face over the ground while it searches.
    const scan = lerp(
      Math.sin(time * 0.43) * Math.sin(time * 0.71) * 0.7,
      Math.sin(time * 2.3) * 0.75,
      sniff,
    );

    s[LOOKS_TO] = scan * (1 - hunt) * (1 - Math.min(1, Math.abs(this.look) * 4)) + this.look;

    // The head hangs to one side and jerks upright now and then.
    s[TILT] =
      (0.24 + Math.sin(time * 0.6) * 0.2) *
        (1 - hunt) *
        smoothstep(-0.96, -0.8, Math.sin(time * 1.13)) +
      sniff * Math.sin(time * 1.1) * 0.15;

    s[OPEN] = 0.05 + hunt * 0.25 + this.growling * 0.75;
    s[BREATH] = Math.sin(time * lerp(2.1, 8, hunt)) * 0.5;

    const round = this.stride(ROUND);
    const grounded = this.stride(GROUNDED);
    const half = ((round * grounded) / SCALE) * 0.5 * going;

    for (let i = 0; i < 4; i++) {
      const { z, lift } = pace(
        this.phase + lerp(TURN_CRAWL[i]!, TURN_HUNT[i]!, hunt),
        grounded,
        half,
      );

      const high = lift * going;
      const side = i % 2 === 0 ? 1 : -1;

      if (i < 2) {
        setEnd(
          s,
          i,
          side * (0.27 - hunt * 0.05),
          WRIST + high * lerp(0.1, 0.17, hunt),
          0.38 + z,
          high * 0.9,
        );
      } else {
        setEnd(
          s,
          i,
          side * (0.24 - hunt * 0.05),
          ANKLE + high * lerp(0.08, 0.15, hunt),
          -0.24 + z,
          high * 0.8 + Math.max(0, -z) * 0.9,
        );
      }
    }
  }

  // On its feet but bent over, with the long arms hanging in front of it.
  private run(s: Shape, time: number): void {
    const { going } = this;
    const turn = this.phase * Math.PI * 2;

    setBody(s, 0.76 + Math.cos(turn * 2) * 0.02 * going, -0.14, -0.5, -0.24, -0.2, 0.42, 0.42);
    s[TWIST] = Math.sin(turn) * 0.2 * going;
    s[ROLL] = this.roll;
    s[LOOKS_TO] = this.look + Math.sin(time * 9.7) * 0.05;
    s[TILT] = 0.18 + Math.sin(time * 1.9) * 0.14;
    s[OPEN] = 0.3 + 0.1 * Math.sin(time * 9);
    s[BREATH] = Math.sin(time * 8) * 0.5;

    const half = ((ROUND[1] * GROUNDED[1]) / SCALE) * 0.5 * going;
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? 1 : -1;
      const { z, lift } = pace(this.phase + i * 0.5, GROUNDED[1], half);
      const high = lift * going;

      setEnd(
        s,
        2 + i,
        side * 0.1,
        ANKLE + high * 0.24,
        -0.1 + z,
        high * 0.7 + Math.max(0, -z) * 1.1,
      );

      setEnd(
        s,
        i,
        side * (0.25 + Math.sin(time * 3.1 + i) * 0.02),
        0.52 + Math.abs(z) * 0.18,
        0.42 - z * 0.75,
        0.85 - z * 0.7,
      );
    }
  }

  // It stands up straight like a person and stares, with its hands hanging open beside it. For the
  // growl it bends back.
  private standUp(s: Shape, time: number): void {
    const { growling } = this;
    const shake = Math.sin(time * 43) * growling;

    setBody(
      s,
      0.872,
      -0.02,
      -1.26,
      -0.16 - growling * 0.08,
      -0.1 - growling * 0.14,
      0.42 - growling * 0.1,
      1.06 - growling * 0.22,
    );

    s[LOOKS_TO] = this.look + shake * 0.08 + Math.sin(time * 5.3) * 0.12 * growling;
    s[TILT] = 0.16 + Math.sin(time * 37 + 1) * 0.06 * growling;
    s[OPEN] = 0.1 + growling * 0.95;
    s[BREATH] = 1.3 - growling * 0.9;

    for (const side of [1, -1]) {
      const tremble = Math.sin(time * 39 + side) * 0.012 * growling;
      setEnd(
        s,
        side > 0 ? 0 : 1,
        side * (0.3 + growling * 0.16),
        0.7 + growling * 0.08 + tremble,
        0.06 + growling * 0.1 + tremble,
        1.25 - growling * 0.45,
      );

      setEnd(s, side > 0 ? 2 : 3, side * 0.12, ANKLE, 0.02 + side * 0.05, 0);
    }
  }

  // Crouched beside the shepherd. It rears up before every strike and comes down with its whole
  // body, drags its claws towards itself, and snaps down with its head in between.
  private strike(s: Shape, attack: Attack, time: number): void {
    const { strikes, rakes, bite, grip, lifted } = attack.blows;
    const hit = Math.max(strikes[0], strikes[1]);
    const down = Math.max(hit, bite, grip * 0.6);
    const thrash = bite * (1 - grip);

    setBody(
      s,
      0.54 - down * 0.08,
      -0.24 + down * 0.05,
      lerp(-1.02, -0.32, down) + bite * 0.3 - lifted * 0.45,
      -0.24 + down * 0.1,
      -0.12 + down * 0.4,
      0.3 + bite * 0.3,
      0.5 - bite * 0.2,
    );

    s[TWIST] = (strikes[1] - strikes[0]) * 0.5 * (1 - grip);
    s[ROLL] = (strikes[0] - strikes[1]) * 0.16;

    // It shakes its head like a dog with something in its mouth.
    s[LOOKS_TO] = (strikes[0] - strikes[1]) * 0.2 + Math.sin(time * 34) * 0.5 * thrash;
    s[TILT] = Math.sin(time * 6.1) * 0.15 + Math.sin(time * 29 + 1) * 0.4 * thrash;
    s[OPEN] = lerp(1.05, 0.2, bite);
    s[BREATH] = 1;

    for (const side of [1, -1]) {
      const end = side > 0 ? 0 : 1;
      const share = strikes[end as 0 | 1];
      const rake = rakes[end as 0 | 1];

      // The hand goes up and back in a bow, comes down in front, and rakes across the chest.
      const x = side * lerp(0.5, lerp(0.2, -0.16, rake), share);
      const y = lerp(1.42, 0.24 + Math.sin(rake * Math.PI) * 0.05, share);
      const z = lerp(-0.06, lerp(0.74, 0.46, rake), share) + Math.sin(share * Math.PI) * 0.22;

      setEnd(
        s,
        end,
        lerp(x, side * 0.15, grip),
        lerp(y, 0.26 + lifted * 0.46, grip),
        lerp(z, 0.6 - lifted * 0.1, grip),
        lerp(lerp(-1.1, 0.5, share), 0.2 - lifted * 0.7, grip),
      );

      setEnd(s, end + 2, side * 0.27, ANKLE, -0.16 + side * 0.09, 0);
    }
  }

  // Turns the bones into the shape, and lets the hands and feet reach their places. Upright goes
  // from 0 to 1.
  private apply(upright: number): void {
    const { rig, now: s } = this;
    rig.bone(PELVIS).position.set(0, s[HIP_Y]!, s[HIP_Z]!);
    rig.turn(PELVIS, s[PITCH_HIPS]!, s[TWIST]!, s[ROLL]!);
    rig.turn(BELLY, s[PITCH_BELLY]!, -s[TWIST]! * 0.8, 0);
    rig.turn(CHEST, s[PITCH_CHEST]!, -s[TWIST]!, -s[ROLL]! * 0.4);
    rig.turn(NECK, s[PITCH_NECK]!, s[LOOKS_TO]! * 0.4, 0);
    rig.turn(HEAD, s[PITCH_HEAD]!, s[LOOKS_TO]! * 0.6, s[TILT]!);
    rig.turn(JAW, s[OPEN]!);

    const wide = 1 + s[BREATH]! * 0.035;
    rig.bone(CHEST).scale.set(wide, wide, 1);
    rig.root.updateMatrixWorld(true);

    for (let end = 0; end < 4; end++) {
      const side = end % 2 === 0 ? 1 : -1;
      const hand = end < 2;

      // Crawling, the elbows and knees stick out and up like the legs of a spider. Upright they
      // bend like those of a person.
      if (hand) {
        this.pole.set(side * 0.9, lerp(0.5, -0.5, upright), lerp(-0.4, -0.7, upright));
      } else {
        this.pole.set(
          side * lerp(0.8, 0.25, upright),
          lerp(0.75, 0.1, upright),
          lerp(0.6, 1, upright),
        );
      }

      this.reach(hand ? ARMS[end]! : LEGS[end - 2]!, hand, end, upright);
    }
  }

  private reach(first: number, hand: boolean, end: number, upright: number): void {
    const { rig, now: s, toParent } = this;
    const joint = rig.bone(first);

    toParent.copy(joint.parent!.matrixWorld).invert().multiply(rig.root.matrixWorld);
    const at = ENDS + end * 4;

    this.end
      .set(s[at]!, s[at + 1]!, s[at + 2]!)
      .applyMatrix4(toParent)
      .sub(joint.position);

    rig.reach(
      first,
      first + 1,
      this.end,
      this.pole.transformDirection(toParent),
      hand ? FOREARM : SHANK,
      hand ? 'elbow' : 'knee',
    );

    // The hand keeps its own direction, whatever the arm does.
    this.turned.setFromRotationMatrix(this.unscaled.extractRotation(toParent)).invert();

    this.turned
      .multiply(joint.quaternion)
      .multiply(rig.bone(first + 1).quaternion)
      .invert();

    this.wanted.setFromEuler(
      this.angles.set(
        s[at + 3]!,
        (end % 2 === 0 ? 1 : -1) * (hand ? 0.22 : 0.3) * (1 - upright * 0.7),
        0,
        'YXZ',
      ),
    );

    rig
      .bone(first + 2)
      .quaternion.copy(this.turned)
      .multiply(this.wanted);
  }

  // The hair hangs straight down from the head, however the head is held. In front it stays before
  // the face, and at the back it flies when the monster runs.
  private hangLoose(time: number, dt: number): void {
    const { rig, now: s, toParent } = this;
    toParent.copy(rig.bone(HEAD).matrixWorld).invert().multiply(rig.root.matrixWorld);
    this.turned.setFromRotationMatrix(this.unscaled.extractRotation(toParent));

    const jerk = Math.sin(time * 41) * 0.05 * this.growling;
    const ease = 1 - Math.exp(-dt * 14);

    for (const bone of [HAIR_FRONT, HAIR_BACK]) {
      const front = bone === HAIR_FRONT;
      const back = this.hairBack * (front ? 0.2 : 1) + Math.sin(time * 1.3 + bone) * 0.04 + jerk;

      this.wanted.setFromEuler(
        this.angles.set(
          back,
          s[LOOKS_TO]!,
          this.hairSide + s[TILT]! * 0.3 + Math.sin(time * 1.7 + bone) * 0.035,
          'YXZ',
        ),
      );

      this.wanted.premultiply(this.turned).slerp(NO_TURN, 1 - HANGS);
      rig.bone(bone).quaternion.slerp(this.wanted, ease);
    }
  }

  // Where its breath leaves its mouth.
  mouth(place: THREE.Vector3): THREE.Vector3 {
    return place.set(0, -0.02, 0.14).applyMatrix4(this.rig.bone(HEAD).matrixWorld);
  }

  // Where its eyes glow through the hair and which way it looks.
  face(face: Face): Face {
    return readFace(this.rig.bone(HEAD).matrixWorld, 0.068, 0.14, face);
  }
}

const NO_TURN = new THREE.Quaternion();

// Where a hand or foot is in its step. On the ground it goes back as fast as the body goes forward,
// and then it swings to the front again. Lift goes from 0 to 1 and back in that swing.
function pace(at: number, grounded: number, half: number): { z: number; lift: number } {
  const part = at - Math.floor(at);
  if (part < grounded) return { z: lerp(half, -half, part / grounded), lift: 0 };

  const swing = (part - grounded) / (1 - grounded);
  return { z: lerp(-half, half, smoothstep(0, 1, swing)), lift: Math.sin(swing * Math.PI) };
}
