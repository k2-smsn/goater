// SCENERY
// Rocks, dead trees, the hut, the pen and the wall around the field. Everything of one kind is drawn at once.

import * as THREE from 'three';
import type { Field, Obstacle } from '../sim/field.ts';
import { fencePosts, type Base } from '../sim/layout.ts';
import { Rng } from '../sim/rng.ts';
import { createSceneryMaterial, type SharedUniforms } from './materials.ts';
import { box, curve, limb, lump, merge, type Rgb, type Vec } from './shapes.ts';

const STONE: Rgb = [0.27, 0.28, 0.29];
const STONE_DARK: Rgb = [0.19, 0.2, 0.2];
const BARK: Rgb = [0.16, 0.13, 0.11];
const PLANK: Rgb = [0.25, 0.17, 0.11];
const PLANK_DARK: Rgb = [0.16, 0.11, 0.075];
const THATCH: Rgb = [0.31, 0.25, 0.14];
const GLOW: Rgb = [3.4, 1.9, 0.75];

// Pieces further than this from the middle of the screen are not sent to the graphics card.
const DRAW_RADIUS = 34;
const REFRESH_EVERY = 2;

export class Scenery {
  readonly group = new THREE.Group();
  private readonly scatters: Scatter[] = [];
  private lastX = Infinity;
  private lastZ = Infinity;

  constructor(field: Field, base: Base, shared: SharedUniforms) {
    const material = createSceneryMaterial(shared, 1.1);
    const rocks = field.obstacles.filter((o) => o.kind === 'rock').map(placeOf);
    const trees = field.obstacles.filter((o) => o.kind === 'tree').map(placeOf);
    for (let variant = 0; variant < 2; variant++) {
      const pick = (_: Place, i: number) => i % 2 === variant;
      this.scatters.push(new Scatter(rockGeometry(variant), rocks.filter(pick), material));
      this.scatters.push(new Scatter(treeGeometry(variant), trees.filter(pick), material));
    }
    this.scatters.push(new Scatter(wallGeometry(), wallPlaces(field.size), material));
    this.scatters.push(new Scatter(treeGeometry(0), outsideTrees(field.size), material));
    const home = new THREE.Mesh(baseGeometry(base), material);
    home.geometry.computeBoundingSphere();
    this.group.add(home, ...this.scatters.map((scatter) => scatter.mesh));
  }

  // The choice of pieces is only made again after the camera has moved a little.
  update(x: number, z: number): void {
    if (Math.hypot(x - this.lastX, z - this.lastZ) < REFRESH_EVERY) return;
    this.lastX = x;
    this.lastZ = z;
    for (const scatter of this.scatters) scatter.choose(x, z);
  }
}

interface Place {
  x: number;
  z: number;
  turn: number;
  scale: THREE.Vector3;
}

function placeOf(o: Obstacle): Place {
  return { x: o.x, z: o.z, turn: o.turn, scale: new THREE.Vector3(o.scale, o.scale, o.scale) };
}

// Many copies of one shape, of which only the near ones are drawn.
class Scatter {
  readonly mesh: THREE.InstancedMesh;
  private readonly places: Place[];
  private readonly matrices: THREE.Matrix4[];

  constructor(geometry: THREE.BufferGeometry, places: Place[], material: THREE.Material) {
    const up = new THREE.Vector3(0, 1, 0);
    this.places = places;
    this.matrices = places.map((place) => {
      const turn = new THREE.Quaternion().setFromAxisAngle(up, place.turn);
      return new THREE.Matrix4().compose(new THREE.Vector3(place.x, 0, place.z), turn, place.scale);
    });
    this.mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, places.length));
    this.mesh.frustumCulled = false;
  }

  choose(x: number, z: number): void {
    let used = 0;
    this.places.forEach((place, i) => {
      if (Math.hypot(place.x - x, place.z - z) > DRAW_RADIUS) return;
      this.mesh.setMatrixAt(used++, this.matrices[i]!);
    });
    this.mesh.count = used;
    this.mesh.visible = used > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

function rockGeometry(variant: number): THREE.BufferGeometry {
  const seed = 11 + variant * 5;
  return merge([
    lump([2.1, 1.5, 1.9], [0, 0.35, 0], STONE, 0, 1, 0.16, seed),
    lump([1, 0.8, 0.9], [0.7, 0.12, 0.45], STONE_DARK, 0, 1, 0.2, seed + 1),
    lump([0.6, 0.4, 0.6], [-0.8, 0.05, 0.4], STONE, 0, 0, 0.1, seed + 2),
  ]);
}

// Bare trees, so nothing hides the shepherd from the camera above.
function treeGeometry(variant: number): THREE.BufferGeometry {
  const rng = new Rng(31 + variant * 9);
  const trunk: Vec[] = [[0, -0.1, 0], [0.08, 1, 0.05], [-0.06, 2.1, 0.12], [0.1, 3.1, 0]];
  const parts = curve(trunk, 0.3, 0.13, BARK, 0, 6);
  for (let i = 0; i < 3; i++) parts.push(limb([0, 0.25, 0], rootEnd(i, rng), 0.12, 0.03, BARK, 0, 4));
  for (let i = 0; i < 7; i++) {
    const from = trunk[1 + (i % 3)]!;
    const angle = i * 2.4 + rng.range(-0.4, 0.4);
    const reach = rng.range(0.8, 1.5);
    const mid: Vec = [from[0] + Math.sin(angle) * reach * 0.6, from[1] + rng.range(0.4, 0.8), from[2] + Math.cos(angle) * reach * 0.6];
    const end: Vec = [mid[0] + Math.sin(angle + 0.5) * reach * 0.7, mid[1] + rng.range(0.1, 0.7), mid[2] + Math.cos(angle + 0.5) * reach * 0.7];
    const twig: Vec = [mid[0] + Math.sin(angle - 0.9) * reach * 0.5, mid[1] + rng.range(0.2, 0.6), mid[2] + Math.cos(angle - 0.9) * reach * 0.5];
    parts.push(...curve([from, mid, end], 0.085, 0.015, BARK, 0, 4), limb(mid, twig, 0.035, 0.01, BARK, 0, 3));
  }
  return merge(parts);
}

function rootEnd(i: number, rng: Rng): Vec {
  const angle = i * 2.1 + rng.next();
  return [Math.sin(angle) * 0.6, -0.05, Math.cos(angle) * 0.6];
}

// A dry stone wall marks where the field ends.
function wallGeometry(): THREE.BufferGeometry {
  return merge([
    lump([1, 0.55, 0.62], [0, 0.18, 0], STONE_DARK, 0, 0, 0.14, 3),
    lump([0.6, 0.42, 0.5], [-0.24, 0.52, 0.02], STONE, 0, 0, 0.16, 5),
    lump([0.52, 0.36, 0.46], [0.27, 0.5, -0.03], STONE_DARK, 0, 0, 0.16, 8),
  ]);
}

function wallPlaces(size: number): Place[] {
  const rng = new Rng(5);
  const perSide = Math.floor(size / 0.8);
  return Array.from({ length: perSide * 4 }, (_, i) => {
    const side = Math.floor(i / perSide);
    const along = ((i % perSide) + 0.5) * (size / perSide);
    const edge = 0.4 + rng.range(-0.08, 0.08);
    const scale = rng.range(0.88, 1.18);
    return {
      x: side < 2 ? along : side === 2 ? edge : size - edge,
      z: side === 0 ? edge : side === 1 ? size - edge : along,
      turn: (side < 2 ? 0 : Math.PI / 2) + rng.range(-0.12, 0.12) + (rng.chance(0.5) ? Math.PI : 0),
      scale: new THREE.Vector3(1.05, scale, scale),
    };
  });
}

// Dark trees stand outside the wall, so the field feels closed in.
function outsideTrees(size: number): Place[] {
  const rng = new Rng(77);
  return Array.from({ length: Math.round(size * 1.5) }, (_, i) => {
    const side = i % 4;
    const along = rng.range(-12, size + 12);
    const out = rng.range(2, 15);
    const scale = rng.range(1.1, 1.9);
    return {
      x: side < 2 ? along : side === 2 ? -out : size + out,
      z: side === 0 ? -out : side === 1 ? size + out : along,
      turn: rng.range(0, 6.28),
      scale: new THREE.Vector3(scale, scale, scale),
    };
  });
}

// THE BASE

function baseGeometry(base: Base): THREE.BufferGeometry {
  return merge([...hutParts(base), ...fenceParts(base), ...lanternParts(base)]);
}

function hutParts(base: Base): THREE.BufferGeometry[] {
  const { x, z, width, depth } = base.hut;
  const front = z + depth / 2;
  const parts = [
    box([width, 2, depth], [x, 1, z], PLANK),
    box([width + 0.1, 0.4, depth + 0.1], [x, 0.2, z], STONE),
    box([1, 1.65, 0.1], [x + 0.9, 0.88, front + 0.02], PLANK_DARK),
    box([0.85, 0.65, 0.06], [x - 1.15, 1.2, front + 0.03], GLOW),
    box([0.07, 0.7, 0.1], [x - 1.15, 1.2, front + 0.05], PLANK_DARK),
    box([0.95, 0.07, 0.1], [x - 1.15, 1.2, front + 0.05], PLANK_DARK),
    box([0.5, 1.1, 0.5], [x - 1.6, 3.2, z - 0.8], STONE_DARK),
  ];
  for (let i = 0; i < 6; i++) parts.push(box([0.05, 1.9, 0.05], [x - width / 2 + 0.3 + i * 0.95, 1, front + 0.01], PLANK_DARK));
  // Two leaning slabs and rows of thatch make the roof.
  for (const side of [-1, 1]) {
    for (let row = 0; row < 4; row++) {
      const t = (row + 0.5) / 4;
      const shade = 0.8 + 0.2 * ((row + (side > 0 ? 1 : 0)) % 2);
      const color: Rgb = [THATCH[0] * shade, THATCH[1] * shade, THATCH[2] * shade];
      const at: Vec = [x, 3.05 - t * 1.25, z + side * t * (depth / 2 + 0.5)];
      parts.push(box([width + 0.7, 0.16, 0.8], at, color, 0, [side * 0.48, 0, 0]));
    }
  }
  parts.push(box([width + 0.75, 0.16, 0.3], [x, 3.12, z], PLANK_DARK));
  return parts;
}

function fenceParts(base: Base): THREE.BufferGeometry[] {
  const { pen } = base;
  const posts = fencePosts(base).filter((_, i) => i % 2 === 0);
  const parts = posts.map((p, i) => limb([p.x, -0.1, p.z], [p.x + ((i % 3) - 1) * 0.03, 1.05, p.z], 0.07, 0.055, PLANK_DARK, 0, 5));
  const left = pen.x - pen.halfWidth;
  const right = pen.x + pen.halfWidth;
  const top = pen.z - pen.halfDepth;
  const front = pen.z + pen.halfDepth;
  for (const y of [0.42, 0.85]) {
    parts.push(limb([left, y, top], [right, y, top], 0.04, 0.04, PLANK, 0, 4));
    parts.push(limb([left, y, top], [left, y, front], 0.04, 0.04, PLANK, 0, 4));
    parts.push(limb([right, y, top], [right, y, front], 0.04, 0.04, PLANK, 0, 4));
    parts.push(limb([left, y, front], [pen.x - pen.gate / 2, y, front], 0.04, 0.04, PLANK, 0, 4));
    parts.push(limb([pen.x + pen.gate / 2, y, front], [right, y, front], 0.04, 0.04, PLANK, 0, 4));
  }
  for (const [dx, dz, seed] of [[-2.8, -2.4, 3], [2.6, -2.2, 6]] as const) {
    parts.push(lump([1.3, 0.7, 1], [pen.x + dx, 0.2, pen.z + dz], THATCH, 0, 1, 0.12, seed));
  }
  return parts;
}

function lanternParts(base: Base): THREE.BufferGeometry[] {
  const { x, z } = base.lantern;
  return [
    limb([x, -0.1, z], [x, 2.5, z], 0.075, 0.06, PLANK_DARK, 0, 5),
    limb([x, 2.42, z], [x + 0.5, 2.5, z + 0.1], 0.04, 0.035, PLANK_DARK, 0, 4),
    box([0.2, 0.26, 0.2], [x + 0.46, 2.2, z + 0.1], GLOW),
    box([0.26, 0.05, 0.26], [x + 0.46, 2.36, z + 0.1], PLANK_DARK),
    box([0.26, 0.05, 0.26], [x + 0.46, 2.05, z + 0.1], PLANK_DARK),
  ];
}
