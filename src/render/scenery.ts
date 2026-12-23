// SCENERY
// Rocks, trees, the barn and everything around the field. All things of one kind are drawn at once.

import * as THREE from 'three';
import type { Field } from '../sim/field.ts';
import type { Base } from '../sim/layout.ts';
import { barnFrame, barnRoof } from './barn.ts';
import { createBoundary } from './boundary.ts';
import { createSceneryMaterial, type SharedUniforms } from './materials.ts';
import { treeGeometry } from './plants.ts';
import { placeOf, Scatter, type Place, type Shown } from './scatter.ts';
import { lump, merge, type Rgb } from './shapes.ts';

const STONE: Rgb = [0.27, 0.28, 0.29];
const STONE_DARK: Rgb = [0.19, 0.2, 0.2];

// The camera has to move this far before the things in the picture are chosen again.
const REFRESH_EVERY = 2;

export class Scenery {
  readonly group = new THREE.Group();
  private readonly roof: THREE.Mesh;
  private readonly roofFade: THREE.IUniform<number>;
  private readonly scatters: Scatter[] = [];
  private readonly last = { x: Infinity, z: Infinity, side: 0 };

  constructor(field: Field, base: Base, shared: SharedUniforms) {
    const material = createSceneryMaterial(shared, 1.1);
    const crowns = createSceneryMaterial(shared, 1.1, 'crown');
    const rocks = field.obstacles.filter((o) => o.kind === 'rock').map(placeOf);
    const trees = field.obstacles.filter((o) => o.kind === 'tree').map(placeOf);
    for (let variant = 0; variant < 2; variant++) {
      const pick = (_: Place, i: number) => i % 2 === variant;
      this.scatters.push(new Scatter(rockGeometry(variant), rocks.filter(pick), material));
      const tree = treeGeometry(variant);
      this.scatters.push(new Scatter(tree.wood, trees.filter(pick), material));
      this.scatters.push(new Scatter(tree.leaves, trees.filter(pick), crowns));
    }
    this.scatters.push(...createBoundary(field.size, shared));
    const sheets = createSceneryMaterial(shared, 1.1, 'roof');
    this.roofFade = sheets.uniforms.uOpen as THREE.IUniform<number>;
    // The barn covers a large part of the picture. When it is drawn first, nothing behind it has to be worked out.
    this.roof = new THREE.Mesh(barnRoof(base), sheets);
    const inside = createSceneryMaterial(shared, 1.1, 'room');
    const { pen } = base;
    (inside.uniforms.uRoom!.value as THREE.Vector4).set(pen.x, pen.z, pen.halfWidth, pen.halfDepth);
    const frame = new THREE.Mesh(barnFrame(base), inside);
    this.roof.renderOrder = -2;
    frame.renderOrder = -1;
    this.group.add(this.roof, frame, ...this.scatters.map((scatter) => scatter.mesh));
  }

  // How far the sheets on the barn have faded, from 0 to 1. The wooden frame of the roof always stays.
  get roofOpen(): number {
    return this.roofFade.value;
  }

  set roofOpen(open: number) {
    this.roofFade.value = open;
    this.roof.visible = open < 1;
  }

  // Chooses what is drawn, again after the camera has moved a little or the screen has changed its shape.
  update(x: number, z: number, shown: Shown): void {
    const { last } = this;
    if (Math.hypot(x - last.x, z - last.z) < REFRESH_EVERY && last.side === shown.side) return;
    Object.assign(last, { x, z, side: shown.side });
    for (const scatter of this.scatters) scatter.choose(x, z, shown);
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
