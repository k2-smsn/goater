// THE BARN
// A raised barn of old boards on wooden posts, with a ramp up to its open gate and a roof of rusty
// steel sheets.

import type * as THREE from 'three';
import { type Base, gateLeaf } from '../../sim/layout/base.ts';
import { FLOOR, floorAt, RAMP_LENGTH } from '../../sim/layout/boards.ts';
import { lerp } from '../../sim/maths.ts';
import { Rng } from '../../sim/rng.ts';
import { box, curve, limb, lump, merge, mixed, type Rgb, shaded, type Vec } from '../shapes.ts';

const BOARD: Rgb = [0.18, 0.143, 0.095];
const BOARD_GREY: Rgb = [0.19, 0.18, 0.15];
const BEAM: Rgb = [0.125, 0.092, 0.064];
const FLOORING: Rgb = [0.125, 0.1, 0.066];
const FLOORING_GREY: Rgb = [0.13, 0.12, 0.095];
const STRAW: Rgb = [0.31, 0.25, 0.14];
const STEEL: Rgb = [0.19, 0.2, 0.19];
const RUST: Rgb = [0.19, 0.095, 0.04];
const TYRE: Rgb = [0.05, 0.05, 0.052];
const GLOW: Rgb = [3.4, 1.9, 0.75];

// Heights above the ground, in metres.
const WALL_TOP = 1.85;
const EAVE = 3.05;
const RIDGE = 4.15;
const LAMP = 2.35;

const OVERHANG = 0.55;

// The gate is a little wider than the ramp, up to where the solid posts begin.
const GATE_SPARE = 0.1;

// True where the roof stands between the camera and a body, which is inside the barn and behind it.
// The ramp counts too, so the inside can be seen before anybody walks in.
export function isUnderRoof(base: Base, x: number, z: number): boolean {
  const { pen } = base;
  const inWay = Math.abs(x - pen.x) < pen.halfWidth + OVERHANG + 0.3 && z < pen.z + pen.halfDepth;
  return inWay || floorAt(base, x, z) > 0;
}

// Where the flame of the lantern is.
export function lampPlace({ lantern }: Base): Vec {
  return [lantern.x, LAMP, lantern.z];
}

// WOOD
// Everything that always stays in the picture: posts, floor, ramp, walls, the frame of the roof and
// the lantern.
export function barnFrame(base: Base): THREE.BufferGeometry {
  const rng = new Rng(41);
  return merge([
    ...floorParts(base, rng),
    ...rampParts(base, rng),
    ...wallParts(base, rng),
    ...gateParts(base, rng),
    ...postParts(base),
    ...lanternParts(base),
  ]);
}

interface Sides {
  left: number;
  right: number;
  back: number;
  front: number;
}

function sidesOf({ pen }: Base): Sides {
  return {
    left: pen.x - pen.halfWidth,
    right: pen.x + pen.halfWidth,
    back: pen.z - pen.halfDepth,
    front: pen.z + pen.halfDepth,
  };
}

// Old wood is brown in some places and grey in others, and no two boards are equally dark.
function weathered(rng: Rng, a: Rgb, b: Rgb): Rgb {
  const color = mixed(a, b, rng.next());
  return shaded(color, rng.range(0.72, 1.12));
}

function floorParts(base: Base, rng: Rng): THREE.BufferGeometry[] {
  const { left, right, back, front } = sidesOf(base);
  const { pen } = base;
  const parts: THREE.BufferGeometry[] = [];
  const rows = Math.round((front - back) / 0.35);
  const deep = (front - back) / rows;

  for (let i = 0; i < rows; i++) {
    const z = back + (i + 0.5) * deep;
    parts.push(
      box(
        [right - left, 0.07, deep - 0.05],
        [pen.x, FLOOR - 0.035, z],
        weathered(rng, FLOORING, FLOORING_GREY),
      ),
    );
  }

  // A dark sheet right under the boards shows between them, and beams carry both.
  parts.push(
    box([right - left, 0.03, front - back], [pen.x, FLOOR - 0.075, pen.z], [0.03, 0.025, 0.02]),
  );

  for (const z of [back, pen.z, front]) {
    parts.push(box([right - left + 0.1, 0.15, 0.14], [pen.x, FLOOR - 0.15, z], BEAM));
  }

  for (const x of [left, right]) {
    parts.push(box([0.14, 0.15, front - back], [x, FLOOR - 0.15, pen.z], BEAM));
  }

  for (const [dx, dz, seed] of [
    [-3, -2.5, 3],
    [2.8, -2.6, 6],
  ] as const) {
    parts.push(
      lump([1.5, 0.8, 1.1], [pen.x + dx, FLOOR + 0.12, pen.z + dz], STRAW, 0, 1, 0.12, seed),
    );
  }

  return parts;
}

function rampParts(base: Base, rng: Rng): THREE.BufferGeometry[] {
  const { front } = sidesOf(base);
  const { pen } = base;
  const parts: THREE.BufferGeometry[] = [];
  const tilt = Math.atan2(FLOOR, RAMP_LENGTH);
  const rows = 9;
  const deep = Math.hypot(FLOOR, RAMP_LENGTH) / rows;

  for (let i = 0; i < rows; i++) {
    const t = (i + 0.5) / rows;
    const at: Vec = [
      pen.x + rng.range(-0.04, 0.04),
      FLOOR * (1 - t) - 0.03,
      front + RAMP_LENGTH * t,
    ];

    parts.push(
      box([pen.gate, 0.07, deep - 0.04], at, weathered(rng, BOARD, BOARD_GREY), 0, [tilt, 0, 0]),
    );
  }

  for (const side of [-1, 1]) {
    const x = pen.x + side * (pen.gate / 2 - 0.12);
    parts.push(
      limb([x, FLOOR - 0.13, front], [x, -0.09, front + RAMP_LENGTH], 0.07, 0.07, BEAM, 0, 4),
    );
  }

  return parts;
}

// Boards that stand upright with small gaps, up to the chest. Above them the barn is open to the
// air.
function wallParts(base: Base, rng: Rng): THREE.BufferGeometry[] {
  const { left, right, back, front } = sidesOf(base);
  const { pen } = base;
  const gate = pen.gate / 2 + GATE_SPARE;

  return [
    ...boardWall([left, back], [right, back], rng),
    ...boardWall([left, back], [left, front], rng),
    ...boardWall([right, back], [right, front], rng),
    ...boardWall([left, front], [pen.x - gate, front], rng),
    ...boardWall([pen.x + gate, front], [right, front], rng),
  ];
}

function boardWall(
  from: readonly [number, number],
  to: readonly [number, number],
  rng: Rng,
): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const alongX = from[1] === to[1];
  const count = Math.round(length / 0.27);

  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const top = WALL_TOP + rng.range(-0.07, 0.05);
    const bottom = FLOOR - 0.12 - rng.next() * 0.06;
    const wide = length / count - rng.range(0.025, 0.06);

    const at: Vec = [
      from[0] + (to[0] - from[0]) * t,
      (top + bottom) / 2,
      from[1] + (to[1] - from[1]) * t,
    ];

    const size: Vec = alongX ? [wide, top - bottom, 0.045] : [0.045, top - bottom, wide];
    const lean = rng.range(-0.018, 0.018);

    parts.push(
      box(size, at, weathered(rng, BOARD, BOARD_GREY), 0, alongX ? [0, 0, lean] : [lean, 0, 0]),
    );
  }

  for (const y of [FLOOR + 0.18, WALL_TOP - 0.14]) {
    parts.push(limb([from[0], y, from[1]], [to[0], y, to[1]], 0.05, 0.05, BEAM, 0, 4));
  }

  return parts;
}

// The open leaf of the gate: boards that lie across, held by two uprights and a slanted brace. It
// hangs a little crooked.
function gateParts(base: Base, rng: Rng): THREE.BufferGeometry[] {
  const { hinge, end } = gateLeaf(base);
  const long = Math.hypot(end.x - hinge.x, end.z - hinge.z);
  const turn = -Math.atan2(end.z - hinge.z, end.x - hinge.x);
  const sag = 0.05;

  const at = (t: number, y: number): Vec => [
    lerp(hinge.x, end.x, t),
    y - sag * t,
    lerp(hinge.z, end.z, t),
  ];

  const low = FLOOR + 0.1;
  const high = WALL_TOP - 0.02;
  const parts: THREE.BufferGeometry[] = [];
  const rows = 4;

  for (let i = 0; i < rows; i++) {
    const y = lerp(low + 0.07, high - 0.07, i / (rows - 1));
    parts.push(
      box([long - 0.06, 0.13, 0.035], at(0.5, y), weathered(rng, BOARD, BOARD_GREY), 0, [
        0,
        turn,
        -sag / long,
      ]),
    );
  }

  for (const t of [0.06, 0.94]) {
    parts.push(limb(at(t, low - 0.04), at(t, high + 0.05), 0.05, 0.05, BEAM, 0, 4));
  }

  parts.push(limb(at(0.08, low), at(0.92, high), 0.035, 0.035, BEAM, 0, 4));
  return parts;
}

function postParts(base: Base): THREE.BufferGeometry[] {
  const { left, right, back, front } = sidesOf(base);
  const { pen } = base;
  const gate = pen.gate / 2 + GATE_SPARE;
  const parts: THREE.BufferGeometry[] = [];

  for (const [i, x] of [left, pen.x - gate, pen.x + gate, right].entries()) {
    const crook = (i % 2) * 0.05 - 0.025;
    for (const z of [back, front]) {
      parts.push(limb([x, -0.1, z], [x + crook, EAVE, z], 0.105, 0.085, BEAM, 0, 6));
      parts.push(limb([x + crook, EAVE, z], [x, RIDGE - 0.08, pen.z], 0.055, 0.05, BEAM, 0, 4));
    }
  }

  for (const x of [left, right]) {
    parts.push(limb([x, -0.1, pen.z], [x, RIDGE - 0.1, pen.z], 0.1, 0.08, BEAM, 0, 6));
    parts.push(limb([x, EAVE, back], [x, EAVE, front], 0.06, 0.06, BEAM, 0, 4));
  }

  for (const z of [back, front]) {
    parts.push(limb([left - 0.3, EAVE, z], [right + 0.3, EAVE, z], 0.065, 0.065, BEAM, 0, 4));
  }

  parts.push(
    limb(
      [left - 0.3, RIDGE - 0.08, pen.z],
      [right + 0.3, RIDGE - 0.08, pen.z],
      0.07,
      0.07,
      BEAM,
      0,
      4,
    ),
  );

  return parts;
}

// The lantern hangs from an arm on the corner post, in front of the edge of the roof, so the roof
// never covers it.
function lanternParts(base: Base): THREE.BufferGeometry[] {
  const { left, front } = sidesOf(base);
  const [x, y, z] = lampPlace(base);

  return [
    limb([left, y + 0.22, front], [x, y + 0.36, z + 0.06], 0.045, 0.035, BEAM, 0, 4),
    limb([x, y + 0.36, z], [x, y + 0.16, z], 0.012, 0.012, BEAM, 0, 4),
    box([0.2, 0.26, 0.2], [x, y, z], GLOW),
    box([0.26, 0.05, 0.26], [x, y + 0.16, z], BEAM),
    box([0.26, 0.05, 0.26], [x, y - 0.15, z], BEAM),
  ];
}

// STEEL
// The sheets of the roof and the boards of the gables. They open up when somebody is under them.
export function barnRoof(base: Base): THREE.BufferGeometry {
  const rng = new Rng(77);
  return merge([...sheetParts(base, rng), ...gableParts(base, rng), ...weightParts(base)]);
}

function roofHeight({ pen }: Base, z: number): number {
  return RIDGE - (Math.abs(z - pen.z) / pen.halfDepth) * (RIDGE - EAVE);
}

// Every side has two rows of sheets, and the upper row lies on the lower one.
function sheetParts(base: Base, rng: Rng): THREE.BufferGeometry[] {
  const { pen } = base;
  const parts: THREE.BufferGeometry[] = [];
  const wide = (pen.halfWidth + OVERHANG) * 2;
  const count = Math.round(wide / 0.86);
  const reach = pen.halfDepth + OVERHANG;
  const tilt = Math.atan2(RIDGE - EAVE, pen.halfDepth);

  for (const side of [-1, 1]) {
    for (let row = 0; row < 2; row++) {
      const middle = reach * (row === 0 ? 0.26 : 0.75);
      const long = (reach * 0.54) / Math.cos(tilt);
      for (let i = 0; i < count; i++) {
        const x = pen.x - wide / 2 + ((i + 0.5) / count) * wide;
        const z = pen.z + side * (middle + (row === 1 ? rng.range(-0.05, 0.07) : 0));
        const y = roofHeight(base, z) + 0.09 - row * 0.035 + (i % 2) * 0.012;

        const turn: Vec = [
          side * tilt + rng.range(-0.012, 0.012),
          rng.range(-0.012, 0.012),
          rng.range(-0.01, 0.01),
        ];

        const rusty = rng.chance(0.35) ? rng.range(0.7, 1) : rng.range(0, 0.25);
        const color = shaded(mixed(STEEL, RUST, rusty), rng.range(0.75, 1.15));

        parts.push(box([wide / count + 0.03, 0.025, long], [x, y, z], color, 0, turn));
      }
    }
  }

  parts.push(box([wide, 0.05, 0.34], [pen.x, RIDGE + 0.12, pen.z], RUST));
  return parts;
}

function gableParts(base: Base, rng: Rng): THREE.BufferGeometry[] {
  const { left, right, back, front } = sidesOf(base);
  const parts: THREE.BufferGeometry[] = [];
  const count = 22;

  for (const x of [left, right]) {
    for (let i = 0; i < count; i++) {
      const z = back + ((i + 0.5) / count) * (front - back);
      const high = roofHeight(base, z) - EAVE;
      if (high < 0.12) continue;

      parts.push(
        box(
          [0.04, high, (front - back) / count - 0.04],
          [x, EAVE + high / 2, z],
          weathered(rng, BOARD, BOARD_GREY),
        ),
      );
    }
  }

  return parts;
}

// Old tyres and a few stones keep the sheets down in a storm.
function weightParts(base: Base): THREE.BufferGeometry[] {
  const { pen } = base;
  const parts: THREE.BufferGeometry[] = [];
  const slope = (RIDGE - EAVE) / pen.halfDepth;

  for (const [dx, dz] of [
    [-2.7, 1.7],
    [1.9, 2.5],
  ] as const) {
    const ring = Array.from({ length: 11 }, (_, i): Vec => {
      const turn = (i / 10) * Math.PI * 2;
      const away = dz + Math.cos(turn) * 0.27;
      return [pen.x + dx + Math.sin(turn) * 0.27, RIDGE - away * slope + 0.2, pen.z + away];
    });

    parts.push(...curve(ring, 0.095, 0.095, TYRE, 0, 5));
  }

  for (const [dx, dz, seed] of [
    [-0.6, 2.9, 4],
    [3.6, 1.2, 9],
    [-3.9, 3, 5],
  ] as const) {
    parts.push(
      lump(
        [0.36, 0.24, 0.3],
        [pen.x + dx, RIDGE - dz * slope + 0.18, pen.z + dz],
        [0.2, 0.2, 0.2],
        0,
        1,
        0.18,
        seed,
      ),
    );
  }

  return parts;
}
