// SCENERY
// Rocks, trees, the barn and everything around the field. All things of one kind are drawn at once.
// Their shapes are the same every night and take long to build, so they are built once, and a new
// night only puts them in other places.

import * as THREE from 'three';
import type { Field } from '../../sim/field.ts';
import type { Base } from '../../sim/layout/layout.ts';
import { createSceneryMaterial, type SharedUniforms } from '../light/materials.ts';
import { barnFrame, barnRoof } from './barn.ts';
import { Boundary } from './boundary.ts';
import { treeGeometry } from './plants.ts';
import { rockGeometries } from './rocks.ts';
import { placeOf, type Scatter, type Shown, shareOut } from './scatter.ts';

// The camera has to move this far before the things in the picture are chosen again.
const REFRESH_EVERY = 2;

export class Scenery {
  readonly group = new THREE.Group();

  private readonly rocks = rockGeometries();
  private readonly trees = [treeGeometry(0), treeGeometry(1)];
  private readonly boundary: Boundary;
  private readonly stone: THREE.Material;
  private readonly bark: THREE.Material;
  private readonly crowns: THREE.Material;
  private readonly roof: THREE.Mesh;
  private readonly frame: THREE.Mesh;
  private readonly roofFade: THREE.IUniform<number>;

  // The middle, the width and the depth of the room in the barn.
  private readonly room: THREE.Vector4;
  private scatters: Scatter[] = [];
  private readonly last = { x: Infinity, z: Infinity, side: 0 };

  constructor(shared: SharedUniforms) {
    this.boundary = new Boundary(shared);
    this.stone = createSceneryMaterial(shared, 1.1, 'stone');
    this.bark = createSceneryMaterial(shared, 1.1, 'bark');
    this.crowns = createSceneryMaterial(shared, 1.1, 'crown');

    const sheets = createSceneryMaterial(shared, 1.1, 'roof');
    const inside = createSceneryMaterial(shared, 1.1, 'room');

    this.roofFade = sheets.uniforms.uOpen as THREE.IUniform<number>;
    this.room = inside.uniforms.uRoom!.value as THREE.Vector4;
    this.roof = new THREE.Mesh(new THREE.BufferGeometry(), sheets);
    this.frame = new THREE.Mesh(new THREE.BufferGeometry(), inside);

    // The barn covers a large part of the picture. When it is drawn first, nothing behind it has to
    // be worked out.
    this.roof.renderOrder = -2;
    this.frame.renderOrder = -1;
    this.group.add(this.roof, this.frame);
  }

  load(field: Field, base: Base): void {
    for (const scatter of this.scatters) {
      this.group.remove(scatter.mesh);
      scatter.dispose();
    }

    const rocks = field.obstacles.filter((o) => o.kind === 'rock').map(placeOf);
    const trees = field.obstacles.filter((o) => o.kind === 'tree').map(placeOf);

    this.scatters = [
      ...shareOut(this.rocks, rocks, this.stone),
      ...shareOut(
        this.trees.map((tree) => tree.wood),
        trees,
        this.bark,
      ),
      ...shareOut(
        this.trees.map((tree) => tree.leaves),
        trees,
        this.crowns,
      ),
      ...this.boundary.around(field.size),
    ];

    this.group.add(...this.scatters.map((scatter) => scatter.mesh));
    this.buildBarn(base);
    this.roofOpen = 0;
    Object.assign(this.last, { x: Infinity, z: Infinity });
  }

  private buildBarn(base: Base): void {
    const { pen } = base;
    this.roof.geometry.dispose();
    this.frame.geometry.dispose();
    this.roof.geometry = barnRoof(base);
    this.frame.geometry = barnFrame(base);
    this.room.set(pen.x, pen.z, pen.halfWidth, pen.halfDepth);
  }

  // How far the sheets on the barn have faded, from 0 to 1. The wooden frame of the roof always
  // stays.
  get roofOpen(): number {
    return this.roofFade.value;
  }

  set roofOpen(open: number) {
    this.roofFade.value = open;
    this.roof.visible = open < 1;
  }

  // Chooses what is drawn, again after the camera has moved a little or the screen has changed its
  // shape.
  update(x: number, z: number, shown: Shown): void {
    const { last } = this;
    if (Math.hypot(x - last.x, z - last.z) < REFRESH_EVERY && last.side === shown.side) return;

    Object.assign(last, { x, z, side: shown.side });
    for (const scatter of this.scatters) scatter.choose(x, z, shown);
  }
}
