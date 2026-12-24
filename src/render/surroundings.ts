// AROUND THE BODIES
// The parts of the picture that every body has a share in: the shadow below it, the grass it parts,
// its breath, the bar over it and the points of light on it. All bodies add to them between begin
// and end.

import type * as THREE from 'three';
import type { Field } from '../sim/field.ts';
import { FLOOR } from '../sim/layout/boards.ts';
import type { Base } from '../sim/layout/layout.ts';
import { smoothstep } from '../sim/maths.ts';
import type { Simulation } from '../sim/simulation.ts';
import { BodyShadows, type Shape } from './bodies/bodyShadows.ts';
import { Breath } from './bodies/breath.ts';
import type { Onlooker } from './bodies/eyes.ts';
import type { Mauling } from './bodies/mauling.ts';
import type { Eyesight } from './eyesight.ts';
import { Grass, type GrassQuality } from './land/grass.ts';
import type { LandUniforms } from './land/landMaps.ts';
import { TrailMap } from './land/trailMap.ts';
import { Glows } from './light/glows.ts';
import { LightBars } from './light/lightBars.ts';
import type { SharedUniforms } from './light/materials.ts';

// Everything about the picture that is being drawn.
export interface Moment {
  sim: Simulation;

  // How far time has moved from the previous step to the current one, from 0 to 1.
  alpha: number;

  // Seconds since the picture before, and since the first one.
  dt: number;
  time: number;
  onlooker: Onlooker;

  // Only there after the monster has caught the shepherd.
  mauling: Mauling | null;
}

export class Surroundings {
  readonly bars = new LightBars();
  readonly glows = new Glows();

  // The eyes in the dark, which neither the grass nor the dark edge of the picture may swallow.
  readonly eyeGlows = new Glows(true);
  readonly breath = new Breath();
  readonly trail = new TrailMap();
  readonly grass: Grass;

  private readonly shadows = new BodyShadows();
  private readonly eyesight: Eyesight;

  constructor(
    land: LandUniforms,
    eyesight: Eyesight,
    shared: SharedUniforms,
    quality: GrassQuality,
  ) {
    this.eyesight = eyesight;
    this.grass = new Grass(land, this.trail.texture, shared, quality);
  }

  get objects(): THREE.Object3D[] {
    return [
      this.grass.group,
      this.shadows.mesh,
      this.bars.mesh,
      this.glows.points,
      this.eyeGlows.points,
    ];
  }

  load(field: Field, x: number, z: number): void {
    this.grass.load(field);
    this.trail.clear(x, z);
    this.breath.clear();
  }

  resize(pixelsPerMetre: number): void {
    this.glows.resize(pixelsPerMetre);
    this.eyeGlows.resize(pixelsPerMetre);
  }

  // The place is that of the shepherd.
  begin(x: number, z: number): void {
    this.glows.begin();
    this.eyeGlows.begin();
    this.shadows.begin();
    this.bars.begin();
    this.trail.follow(x, z);
    this.grass.closeAll();
  }

  // Lays the shadow of a body on the ground. The moon throws none under the roof, and next to the
  // flashlight it is hardly noticed.
  shade(
    base: Base,
    x: number,
    z: number,
    heading: number,
    lift: number,
    shape: Shape,
    visible = 1,
  ): void {
    const moon = (1 - smoothstep(0, FLOOR, lift)) * (1 - 0.7 * this.eyesight.light);
    this.shadows.add(base, x, z, heading, lift, shape, visible, moon);
  }

  end(dt: number): void {
    this.shadows.end();
    this.bars.end();
    this.trail.settle(dt);
    this.breath.draw(this.glows, dt);
    this.glows.end();
    this.eyeGlows.end();
  }
}
