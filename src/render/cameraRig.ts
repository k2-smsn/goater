// THE CAMERA
// Looks down at a tilt and follows the shepherd, leaning a little towards wherever they are looking.

import * as THREE from 'three';
import { clamp, DEG, lerp } from '../sim/maths.ts';

// How steeply the camera looks down in degrees, where 90 is straight down, and how many metres it is away from the
// middle of the picture.
const TILT = 45;
const DISTANCE = 18.3;
const FOV = 36;
// Less ground fits below the middle of the picture than above it. The middle therefore lies this far on the near side
// of the shepherd, or the end of the beam would be cut off when it is aimed down.
const NEARER = 1.8;
// How far the picture moves towards where the shepherd looks, with the flashlight off and on.
const LEAN_DARK = 2.2;
const LEAN_LIT = 4.6;
// Behind the title, the picture moves this far to the left and up, so the base stands beside the text.
const TITLE_LEFT = 6.5;
const TITLE_UP = 6;
// A screen narrower than the first shape slowly changes to a steeper view from further away. At the second shape, which
// is a phone held upright, the change is complete.
const WIDE = 1.45;
const NARROW = 0.5;
const NARROW_TILT = 57;
const NARROW_DISTANCE = 27.5;

export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 4, 140);
  readonly focus = new THREE.Vector3();
  private height = 0;
  private back = 0;
  private shake = 0;
  private readonly ray = new THREE.Vector3();

  jumpTo(x: number, z: number): void {
    this.focus.set(x, 0, z + NEARER);
  }

  resize(width: number, height: number): void {
    const aspect = width / height;
    this.camera.aspect = aspect;
    // Narrow screens also get a wider lens, so the beam still fits on them.
    this.camera.fov = aspect < WIDE ? clamp(FOV * Math.pow(WIDE / aspect, 0.7), FOV, 62) : FOV;
    const narrow = clamp((WIDE - aspect) / (WIDE - NARROW), 0, 1);
    const tilt = lerp(TILT, NARROW_TILT, narrow) * DEG;
    const distance = lerp(DISTANCE, NARROW_DISTANCE, narrow);
    this.height = Math.sin(tilt) * distance;
    this.back = Math.cos(tilt) * distance;
    this.camera.updateProjectionMatrix();
  }

  bump(amount: number): void {
    this.shake = Math.max(this.shake, amount);
  }

  // Light says how far the flashlight is switched on, and title how far the picture makes room for the title. Both go
  // from 0 to 1.
  update(x: number, z: number, heading: number, light: number, title: number, time: number, dt: number): void {
    const ease = 1 - Math.exp(-dt * 3.2);
    const lean = lerp(LEAN_DARK, LEAN_LIT, light);
    this.focus.x = lerp(this.focus.x, x + Math.sin(heading) * lean - title * TITLE_LEFT, ease);
    this.focus.z = lerp(this.focus.z, z + Math.cos(heading) * lean + NEARER - title * TITLE_UP, ease);
    this.shake *= Math.exp(-dt * 3.5);
    const sx = Math.sin(time * 47) * this.shake * 0.25;
    const sz = Math.sin(time * 39 + 2) * this.shake * 0.25;
    this.camera.position.set(this.focus.x + sx, this.height, this.focus.z + this.back + sz);
    this.camera.lookAt(this.focus.x + sx, 0, this.focus.z + sz);
    this.camera.updateMatrixWorld();
  }

  // The place on the screen, from -1 to 1 in both directions, of a point on the ground.
  screenPoint(x: number, z: number): { x: number; y: number } {
    this.ray.set(x, 0.5, z).project(this.camera);
    return { x: this.ray.x, y: this.ray.y };
  }

  // Finds the point at chest height under a place on the screen, given from -1 to 1 in both directions.
  groundPoint(sx: number, sy: number, out: { x: number; z: number }): void {
    this.ray.set(sx, sy, 0.5).unproject(this.camera).sub(this.camera.position);
    const t = (1 - this.camera.position.y) / Math.min(this.ray.y, -0.001);
    out.x = this.camera.position.x + this.ray.x * t;
    out.z = this.camera.position.z + this.ray.z * t;
  }
}
