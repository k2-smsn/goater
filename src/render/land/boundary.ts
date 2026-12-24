// THE EDGE OF THE FIELD
// An old wall of large blocks covered in vines, with thick bamboo and trees behind it and no gap to
// look through. Only low plants grow behind the wall at the lower edge of the picture, because tall
// ones would stand between the camera and the shepherd.

import * as THREE from 'three';
import { Rng } from '../../sim/rng.ts';
import type { SharedUniforms } from '../light/materials.ts';
import { createSceneryMaterial } from '../light/materials.ts';
import { box, leaf, merge, mixed, type Rgb, shaded, type Vec } from '../shapes.ts';
import {
  bambooGeometry,
  bananaGeometry,
  bushGeometry,
  mangoGeometry,
  palmGeometry,
} from './plants.ts';
import { type Place, type Scatter, shareOut } from './scatter.ts';

const BLOCK: Rgb = [0.23, 0.225, 0.2];
const MOSS: Rgb = [0.13, 0.155, 0.095];
const VINE: Rgb = [0.13, 0.2, 0.07];

// The wall is built from pieces of this length. Its middle stands this far inside the edge of the
// field.
const PIECE = 1.6;
const WALL_IN = 0.32;

// How much is left of the two upper blocks in each variant of a piece.
const UPPER_BLOCKS = [
  [1, 1],
  [1, 0.55],
  [0, 0.8],
  [0.7, 0],
];

// The wall at the lower edge is lower, because it hides the ground behind it from the camera.
const LOWER_WALL = 0.68;
const WALL_VARIANTS = 4;

// The rows at the upper and the lower side go on this far past the corners of the field.
const CORNER = 18;

type Side = 'top' | 'left' | 'right' | 'bottom';

const TALL_SIDES: Side[] = ['top', 'left', 'right'];

// Thick bamboo takes turns with groves of mango trees, bananas and young palms.
type Growth = 'bamboo' | 'grove';

// One line of plants along some sides of the field, everywhere or only where one kind of growth is.
// Loose says how far a plant may stand off the line.
interface Row {
  sides: Side[];
  only?: Growth;
  out: number;
  gap: number;
  loose: number;
  smallest: number;
  largest: number;
}

const BAMBOO_ROWS: Row[] = [
  {
    sides: TALL_SIDES,
    only: 'bamboo',
    out: 1.5,
    gap: 1.5,
    loose: 0.3,
    smallest: 0.8,
    largest: 1.1,
  },
  { sides: TALL_SIDES, out: 3.6, gap: 1.8, loose: 0.4, smallest: 0.9, largest: 1.2 },
];

// A tall screen shows more ground beyond the far wall, so the trees go on for a while.
const MANGO_ROWS: Row[] = [
  { sides: TALL_SIDES, only: 'grove', out: 2, gap: 3.4, loose: 0.3, smallest: 0.85, largest: 1.05 },
  ...[6.4, 9.8, 13.2, 16.6].map(
    (out): Row => ({ sides: TALL_SIDES, out, gap: 3.3, loose: 0.8, smallest: 0.95, largest: 1.35 }),
  ),
];

const BUSH_ROWS: Row[] = [
  { sides: TALL_SIDES, out: 0.7, gap: 1.5, loose: 0.2, smallest: 0.8, largest: 1.2 },
  { sides: ['bottom'], out: 0.75, gap: 1.25, loose: 0.2, smallest: 0.9, largest: 1.2 },
  { sides: ['bottom'], out: 2, gap: 1.5, loose: 0.3, smallest: 1.2, largest: 1.5 },
  { sides: ['bottom'], out: 3.7, gap: 1.8, loose: 0.4, smallest: 1.4, largest: 1.9 },
  ...[5.8, 8, 10.4, 12.8, 15.2].map(
    (out): Row => ({ sides: ['bottom'], out, gap: 2.4, loose: 0.5, smallest: 1.7, largest: 2.3 }),
  ),
];

const BANANA_ROWS: Row[] = [
  {
    sides: TALL_SIDES,
    only: 'grove',
    out: 0.95,
    gap: 2.4,
    loose: 0.3,
    smallest: 0.8,
    largest: 1.15,
  },
  { sides: ['bottom'], out: 4.6, gap: 6, loose: 1, smallest: 0.8, largest: 1 },
];

const PALM_ROWS: Row[] = [
  { sides: TALL_SIDES, only: 'grove', out: 1.7, gap: 5.2, loose: 0.6, smallest: 1, largest: 1.3 },
  { sides: ['bottom'], out: 6.5, gap: 7, loose: 1.4, smallest: 0.9, largest: 1.1 },
];

// Holds the shapes, which are the same every night. Only their places depend on the size of the
// field.
export class Boundary {
  private readonly solid: THREE.Material;
  private readonly leafy: THREE.Material;
  private readonly walls = variants(WALL_VARIANTS, wallGeometry);
  private readonly vines = variants(WALL_VARIANTS, vineGeometry);
  private readonly plants: [THREE.BufferGeometry[], Row[]][] = [
    [variants(2, bambooGeometry), BAMBOO_ROWS],
    [variants(2, mangoGeometry), MANGO_ROWS],
    [variants(2, bushGeometry), BUSH_ROWS],
    [variants(2, bananaGeometry), BANANA_ROWS],
    [variants(1, palmGeometry), PALM_ROWS],
  ];

  constructor(shared: SharedUniforms) {
    this.solid = createSceneryMaterial(shared, 1.1);
    this.leafy = createSceneryMaterial(shared, 1.1, 'plant');
  }

  around(size: number): Scatter[] {
    const rng = new Rng(5);
    const growth = growthAround(size, rng);
    const rows = (list: Row[]) =>
      list.flatMap((row) => row.sides.flatMap((side) => plantRow(row, side, size, growth, rng)));

    return [
      ...shareOut(this.walls, wallPlaces(size, rng), this.solid),
      ...shareOut(this.vines, wallPlaces(size, new Rng(6)), this.leafy),
      ...this.plants.flatMap(([shapes, list]) => shareOut(shapes, rows(list), this.leafy)),
    ];
  }
}

function variants(
  count: number,
  make: (variant: number) => THREE.BufferGeometry,
): THREE.BufferGeometry[] {
  return Array.from({ length: count }, (_, variant) => make(variant));
}

// A place beside the field, given along one side of it and outwards from it.
function beside(side: Side, size: number, along: number, out: number): { x: number; z: number } {
  if (side === 'top') return { x: along, z: -out };
  if (side === 'bottom') return { x: along, z: size + out };
  return { x: side === 'left' ? -out : size + out, z: along };
}

type GrowthAt = (side: Side, along: number) => Growth;

// Decides for every stretch of every side what grows there.
function growthAround(size: number, rng: Rng): GrowthAt {
  const groves = new Map<Side, [number, number][]>();
  for (const side of TALL_SIDES) {
    const list: [number, number][] = [];
    for (let at = -CORNER + rng.range(4, 14); at < size + CORNER; ) {
      const end = at + rng.range(7, 11);
      list.push([at, end]);
      at = end + rng.range(9, 15);
    }

    groves.set(side, list);
  }

  return (side, along) =>
    groves.get(side)?.some(([start, end]) => along > start && along < end) ? 'grove' : 'bamboo';
}

// The upper and the lower rows also fill the corners. The rows at the sides end where the lower
// ones begin.
function plantRow(row: Row, side: Side, size: number, growth: GrowthAt, rng: Rng): Place[] {
  const beyond = side === 'top' || side === 'bottom' ? CORNER : 0;
  const count = Math.round((size + beyond * 2) / row.gap);

  const places = Array.from({ length: count }, (_, i) => {
    const along = -beyond + (i + 0.5) * row.gap + rng.range(-row.loose, row.loose);
    const out = row.out + rng.range(-row.loose, row.loose);
    const scale = rng.range(row.smallest, row.largest);
    const tall = scale * rng.range(0.92, 1.08);

    return {
      along,
      ...beside(side, size, along, out),
      turn: rng.range(0, 6.28),
      scale: new THREE.Vector3(scale, tall, scale),
    };
  });

  return places.filter((place) => row.only === undefined || growth(side, place.along) === row.only);
}

// THE WALL

function wallPlaces(size: number, rng: Rng): Place[] {
  const perSide = Math.round(size / PIECE);

  // The side with the vines faces the camera, which is outwards at the lower edge and inwards
  // everywhere else.
  const turns: Record<Side, number> = { top: 0, bottom: 0, left: Math.PI / 2, right: -Math.PI / 2 };

  return (['top', 'left', 'right', 'bottom'] as const).flatMap((side) =>
    Array.from({ length: perSide }, (_, i) => {
      const along = (i + 0.5) * (size / perSide);
      const high = (side === 'bottom' ? LOWER_WALL : 1) * rng.range(0.9, 1.08);

      return {
        ...beside(side, size, along, -WALL_IN),
        turn: turns[side] + rng.range(-0.02, 0.02),
        scale: new THREE.Vector3(size / perSide / PIECE, high, 1),
      };
    }),
  );
}

// Three layers of large blocks. Some have sunk or shifted, and the upper layer has lost many of its
// blocks.
function wallGeometry(variant: number): THREE.BufferGeometry {
  const rng = new Rng(21 + variant * 3);
  const parts: THREE.BufferGeometry[] = [];

  for (let layer = 0; layer < 3; layer++) {
    const shift = layer % 2 === 0 ? 0 : 0.4;
    for (let i = 0; i < 2; i++) {
      const top = layer === 2;
      if (top && UPPER_BLOCKS[variant]![i] === 0) continue;

      const color = mixed(BLOCK, MOSS, rng.range(0, 0.85));
      const high = 0.47 * (top ? UPPER_BLOCKS[variant]![i]! : 1);
      const loose = top ? 0.05 : 0.02;

      const at: Vec = [
        -0.4 + i * 0.8 - shift + 0.2,
        layer * 0.48 + high / 2,
        rng.range(-loose, loose),
      ];

      parts.push(
        box([0.78, high, 0.32], at, color, 0, [
          0,
          rng.range(-loose, loose) * 1.5,
          rng.range(-loose, loose),
        ]),
      );
    }
  }

  return merge(parts);
}

// Leaves cover most of the front of the wall and lie in heaps on its top.
function vineGeometry(variant: number): THREE.BufferGeometry {
  const rng = new Rng(41 + variant * 3);
  const parts: THREE.BufferGeometry[] = [];
  const top = 1.42;
  const heap = rng.range(-0.5, 0.5);
  const count = [104, 76, 90, 70][variant]!;

  for (let i = 0; i < count; i++) {
    const over = i % 5 < 2;
    const x = over ? heap + rng.range(-0.5, 0.5) + rng.range(-0.4, 0.4) : rng.range(-0.88, 0.88);
    const y = over
      ? top - 0.12 + Math.max(0, 0.34 - Math.abs(x - heap) * 0.5) * rng.next()
      : top * (1 - rng.next() ** 1.25 * 0.95);
    const from: Vec = [x, y, over ? rng.range(-0.2, 0.2) : rng.range(0.17, 0.26)];

    const to: Vec = [
      x + rng.range(-0.12, 0.12),
      over ? y + rng.range(-0.06, 0.1) : y - rng.range(0.2, 0.32),
      from[2] + rng.range(0.08, 0.2),
    ];

    const light = rng.range(0.55, 1.2);
    parts.push(leaf(from, to, rng.range(0.18, 0.27), shaded(VINE, light), 0.04));
  }

  return merge(parts);
}
