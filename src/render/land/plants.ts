// PLANTS
// The trees in the field, and what grows around it: bamboo in thick clumps, mango trees, bananas,
// young coconut palms and bushes. Every kind has a few variants, so copies standing side by side do
// not look the same.

import type * as THREE from 'three';
import { Rng } from '../../sim/rng.ts';
import { bough, curve, leaf, limb, lump, merge, type Rgb, shaded, type Vec } from '../shapes.ts';

const TURN = Math.PI * 2;
const BARK: Rgb = [0.17, 0.14, 0.11];
const CANE: Rgb = [0.27, 0.29, 0.13];
const BAMBOO_LEAF: Rgb = [0.18, 0.225, 0.09];
const MANGO_LEAF: Rgb = [0.085, 0.13, 0.055];
const BANANA_STEM: Rgb = [0.23, 0.22, 0.12];
const BANANA_LEAF: Rgb = [0.15, 0.22, 0.08];
const PALM_LEAF: Rgb = [0.15, 0.19, 0.075];
const BUSH: Rgb = [0.075, 0.105, 0.045];
const BUSH_LEAF: Rgb = [0.12, 0.17, 0.065];
const DRY: Rgb = [0.24, 0.18, 0.09];

// A round mass of leaves. Every face gets its own brightness, or it would look like a rock.
function foliage(size: Vec, at: Vec, color: Rgb, seed: number): THREE.BufferGeometry {
  const rng = new Rng(seed);
  const geometry = lump(size, at, color, 0, 0, 0.17, seed);
  const colors = geometry.getAttribute('color');

  for (let i = 0; i < colors.count; i += 3) {
    const amount = rng.range(0.45, 1.35);
    for (let k = i; k < i + 3; k++) {
      colors.setXYZ(k, color[0] * amount, color[1] * amount, color[2] * amount);
    }
  }

  return geometry;
}

// TREES IN THE FIELD
// A crooked tree with a thin crown. The wood and the leaves are kept apart, because the leaves are
// drawn see-through where they would hide something.
export function treeGeometry(variant: number): {
  wood: THREE.BufferGeometry;
  leaves: THREE.BufferGeometry;
} {
  const rng = new Rng(31 + variant * 9);
  const trunk: Vec[] = [
    [0, -0.1, 0],
    [0.08, 1, 0.05],
    [-0.06, 2.1, 0.12],
    [0.1, 3.1, 0],
  ];

  // The trunk gets wider at the ground, and has a few thick places where branches broke off.
  const knots = (t: number) =>
    1 +
    0.5 * Math.max(0, 1 - t * 7) ** 2 +
    0.09 * Math.sin(t * 19 + variant) +
    0.06 * Math.sin(t * 43);

  const wood = [bough(trunk, 0.27, 0.1, BARK, 9, 14, knots)];
  const leaves: THREE.BufferGeometry[] = [];

  for (let i = 0; i < 5; i++) {
    const [x, y, z] = rootEnd(i, rng);
    wood.push(
      bough(
        [
          [x * 0.1, 0.42, z * 0.1],
          [x * 0.5, 0.13, z * 0.5],
          [x, y, z],
        ],
        0.13,
        0.03,
        BARK,
        5,
        4,
      ),
    );
  }

  for (let i = 0; i < 7; i++) {
    const from = trunk[1 + (i % 3)]!;
    const angle = i * 2.4 + rng.range(-0.4, 0.4);
    const reach = rng.range(0.8, 1.5);

    const mid: Vec = [
      from[0] + Math.sin(angle) * reach * 0.6,
      from[1] + rng.range(0.4, 0.8),
      from[2] + Math.cos(angle) * reach * 0.6,
    ];

    const end: Vec = [
      mid[0] + Math.sin(angle + 0.5) * reach * 0.7,
      mid[1] + rng.range(0.1, 0.7),
      mid[2] + Math.cos(angle + 0.5) * reach * 0.7,
    ];

    const twig: Vec = [
      mid[0] + Math.sin(angle - 0.9) * reach * 0.5,
      mid[1] + rng.range(0.2, 0.6),
      mid[2] + Math.cos(angle - 0.9) * reach * 0.5,
    ];

    const side: Vec = [
      mid[0] + Math.sin(angle + 1.5) * reach * 0.45,
      mid[1] + rng.range(0.1, 0.45),
      mid[2] + Math.cos(angle + 1.5) * reach * 0.45,
    ];

    wood.push(bough([from, mid, end], 0.08, 0.014, BARK, 5, 5));
    wood.push(
      bough([mid, midway(mid, twig, 0.06), twig], 0.033, 0.009, BARK, 4, 2),
      bough([mid, midway(mid, side, 0.06), side], 0.03, 0.009, BARK, 4, 2),
    );

    for (const [at, radius, count] of [
      [end, 0.46, 10],
      [twig, 0.38, 7],
      [side, 0.36, 6],
      [mid, 0.28, 3],
    ] as const) {
      for (let k = 0; k < count; k++) leaves.push(...whorl(at, radius, rng, 0.62));
    }
  }

  return { wood: merge(wood), leaves: merge(leaves) };
}

function rootEnd(i: number, rng: Rng): Vec {
  const angle = i * 1.26 + rng.next() * 0.8;
  const reach = rng.range(0.5, 0.8);
  return [Math.sin(angle) * reach, -0.05, Math.cos(angle) * reach];
}

function midway(a: Vec, b: Vec, lift: number): Vec {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + lift, (a[2] + b[2]) / 2];
}

// AROUND THE FIELD

// A clump of canes that arch outwards, with narrow leaves that hang in bunches from thin side
// branches.
export function bambooGeometry(variant: number): THREE.BufferGeometry {
  const rng = new Rng(401 + variant * 17);
  const parts: THREE.BufferGeometry[] = [];
  const canes = 8;

  for (let i = 0; i < canes; i++) {
    const angle = (i / canes) * TURN + rng.range(-0.3, 0.3);
    const root = rng.range(0.1, 0.45);
    const tall = rng.range(3.8, 5.4);
    const lean = rng.range(0.4, 1.5);

    const at = (t: number): Vec => {
      const out = root + lean * t ** 2.2;
      return [Math.sin(angle) * out, tall * (t - 0.14 * t ** 3) - 0.1, Math.cos(angle) * out];
    };

    parts.push(
      ...curve(
        [at(0), at(0.4), at(0.75), at(1)],
        0.06,
        0.018,
        shaded(CANE, rng.range(0.7, 1.2)),
        0,
        4,
      ),
    );

    for (let k = 0; k < 6; k++) parts.push(...bunch(at(0.16 + (k / 5) * 0.84), rng));
  }

  return merge(parts);
}

function bunch(from: Vec, rng: Rng): THREE.BufferGeometry[] {
  const angle = rng.range(0, TURN);
  const reach = rng.range(0.25, 0.6);

  const tip: Vec = [
    from[0] + Math.sin(angle) * reach,
    from[1] + rng.range(-0.05, 0.25),
    from[2] + Math.cos(angle) * reach,
  ];

  return Array.from({ length: 5 }, (_, i) => {
    const way = angle + (i - 2) * 0.6 + rng.range(-0.2, 0.2);
    const long = rng.range(0.4, 0.68);

    const to: Vec = [
      tip[0] + Math.sin(way) * long * 0.8,
      tip[1] - long * rng.range(0.25, 0.75),
      tip[2] + Math.cos(way) * long * 0.8,
    ];

    const color = rng.chance(0.1) ? DRY : shaded(BAMBOO_LEAF, rng.range(0.6, 1.15));
    return leaf(tip, to, 0.11, color, 0.06);
  });
}

// A wide dome of dark leaves on a short trunk that splits into several stems.
export function mangoGeometry(variant: number): THREE.BufferGeometry {
  const rng = new Rng(511 + variant * 13);
  const parts: THREE.BufferGeometry[] = [limb([0, -0.1, 0], [0.05, 1, 0], 0.32, 0.26, BARK, 0, 6)];

  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * TURN + rng.range(-0.3, 0.3);
    const out = i === 0 ? 0.2 : rng.range(1.1, 1.6);
    const high = i === 0 ? 3.5 : rng.range(2, 2.9);
    const at: Vec = [Math.sin(angle) * out, high, Math.cos(angle) * out];
    const wide = rng.range(2.1, 2.8);

    parts.push(
      limb([0.05, 0.8, 0], [at[0] * 0.8, high - 0.4, at[2] * 0.8], 0.15, 0.07, BARK, 0, 4),
    );

    for (let k = 0; k < 26; k++) parts.push(...whorl(at, wide * 0.42, rng));
  }

  return merge(parts);
}

// Long leaves that spread from the end of a twig on a round crown and hang down a little.
function whorl(middle: Vec, radius: number, rng: Rng, size = 1): THREE.BufferGeometry[] {
  const angle = rng.range(0, TURN);
  const up = rng.range(-0.15, 0.98);
  const flat = Math.sqrt(1 - up * up);

  const at: Vec = [
    middle[0] + Math.sin(angle) * flat * radius,
    middle[1] + up * radius * 0.78,
    middle[2] + Math.cos(angle) * flat * radius,
  ];

  const color = shaded(MANGO_LEAF, rng.range(0.75, 1.5));
  return Array.from({ length: 5 }, (_, i) => {
    const way = angle + (i / 5) * TURN + rng.range(-0.3, 0.3);
    const long = rng.range(0.38, 0.6) * size;

    // Leaves on the outer side of the crown reach further out than the ones that point back to its
    // middle.
    const out = 0.65 + 0.35 * Math.cos(way - angle) * flat;

    const to: Vec = [
      at[0] + Math.sin(way) * long * out,
      at[1] + long * (up * 0.35 - 0.3),
      at[2] + Math.cos(way) * long * out,
    ];

    return leaf(at, to, 0.21 * size, shaded(color, rng.range(0.8, 1.2)), 0.09 * size);
  });
}

// A few soft stems with broad leaves that rise, bend over and are torn into strips by the wind.
export function bananaGeometry(variant: number): THREE.BufferGeometry {
  const rng = new Rng(601 + variant * 11);
  const parts: THREE.BufferGeometry[] = [];

  for (const [x, z, tall] of [
    [0, 0, 1.7],
    [0.7, 0.3, 1.1],
    [-0.4, 0.6, 0.8],
  ] as const) {
    parts.push(limb([x, -0.1, z], [x, tall, z], 0.15, 0.09, BANANA_STEM, 0, 5));
    const leaves = tall > 1.5 ? 7 : 5;
    for (let i = 0; i < leaves; i++) {
      const angle = (i / leaves) * TURN + rng.range(-0.3, 0.3);
      const color = shaded(rng.chance(0.15) ? DRY : BANANA_LEAF, rng.range(0.75, 1.2));
      parts.push(...tornLeaf([x, tall - 0.05, z], angle, tall * rng.range(0.8, 1.05), color, rng));
    }
  }

  return merge(parts);
}

function tornLeaf(
  from: Vec,
  angle: number,
  long: number,
  color: Rgb,
  rng: Rng,
): THREE.BufferGeometry[] {
  const drop = rng.range(0.9, 1.4);
  const at = (t: number): Vec => {
    const out = t * long * 0.95;
    return [
      from[0] + Math.sin(angle) * out,
      from[1] + long * (t * 1.05 - t * t * drop),
      from[2] + Math.cos(angle) * out,
    ];
  };

  const parts = curve([at(0), at(0.5), at(1)], 0.035, 0.012, shaded(color, 1.3), 0, 3);
  const strips = 6;

  for (let k = 0; k < strips; k++) {
    const rib = at(0.2 + (k / strips) * 0.8);
    const wide = long * 0.27 * (1 - Math.abs(k - 2) * 0.14);
    for (const side of [-1, 1]) {
      const way = angle + side * 1.15;
      const to: Vec = [
        rib[0] + Math.sin(way) * wide,
        rib[1] - wide * rng.range(0.1, 0.6),
        rib[2] + Math.cos(way) * wide,
      ];

      parts.push(leaf(rib, to, long * 0.17, shaded(color, rng.range(0.85, 1.15)), 0.03));
    }
  }

  return parts;
}

// A coconut palm that is still young, so its leaves start close to the ground. The crown of a grown
// one would be higher than the picture ever shows.
export function palmGeometry(variant: number): THREE.BufferGeometry {
  const rng = new Rng(701 + variant * 7);
  const parts: THREE.BufferGeometry[] = [
    limb([0, -0.1, 0], [0.06, 0.8, 0], 0.17, 0.12, BARK, 0, 6),
  ];

  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * TURN * 1.6 + rng.range(-0.2, 0.2);
    const steep = 1 - i / 12;

    const at = (t: number): Vec => {
      const out = t * (1.1 + (1 - steep) * 1.1);
      return [
        Math.sin(angle) * out,
        0.75 + t * (0.6 + steep * 2.2) - t * t * 1.3,
        Math.cos(angle) * out,
      ];
    };

    const color = shaded(PALM_LEAF, rng.range(0.75, 1.15));
    parts.push(...curve([at(0), at(0.5), at(1)], 0.03, 0.01, CANE, 0, 3));

    // Narrow leaflets hang from both sides of the rib.
    for (let k = 0; k < 7; k++) {
      const rib = at(0.22 + k * 0.125);
      const long = 0.62 * (1 - Math.abs(k - 2.5) * 0.13);
      for (const side of [-1, 1]) {
        const way = angle + side * 1.05;
        parts.push(
          leaf(
            rib,
            [rib[0] + Math.sin(way) * long, rib[1] - long * 0.45, rib[2] + Math.cos(way) * long],
            0.1,
            color,
            0.05,
          ),
        );
      }
    }
  }

  return merge(parts);
}

// Low thick growth with long leaves that arch to all sides.
export function bushGeometry(variant: number): THREE.BufferGeometry {
  const rng = new Rng(801 + variant * 5);
  const parts: THREE.BufferGeometry[] = [];

  for (let i = 0; i < 3; i++) {
    const at: Vec = [(i - 1) * 0.55, rng.range(0.18, 0.32), rng.range(-0.25, 0.25)];
    const wide = rng.range(0.85, 1.1);

    parts.push(foliage([wide, wide * 0.7, wide], at, BUSH, 90 + variant * 10 + i));
    for (let k = 0; k < 17; k++) {
      const angle = k * 2.4 + rng.range(-0.3, 0.3);
      const out = rng.range(0.35, 0.75);

      const from: Vec = [
        at[0] + Math.sin(angle) * 0.1,
        at[1] + wide * 0.22,
        at[2] + Math.cos(angle) * 0.1,
      ];

      const to: Vec = [
        at[0] + Math.sin(angle) * out,
        at[1] + wide * 0.3 + 0.3 - out * 0.55,
        at[2] + Math.cos(angle) * out,
      ];

      parts.push(
        leaf(from, to, rng.range(0.11, 0.17), shaded(BUSH_LEAF, rng.range(0.55, 1.15)), 0.14),
      );
    }
  }

  return merge(parts);
}
