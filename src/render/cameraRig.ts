// THE CAMERA
// Looks down at a tilt and follows the shepherd, leaning a little towards wherever they are looking.

import * as THREE from 'three';
import { clamp, lerp } from '../sim/maths.ts';

const HEIGHT = 20.5;
const BACK = 13.2;
const FOV = 36;

export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 4, 140);
  readonly focus = new THREE.Vector3();
  private shake = 0;
  private readonly ray = new THREE.Vector3();

  jumpTo(x: number, z: number): void {
    this.focus.set(x, 0, z);
  }

  resize(width: number, height: number): void {
    const aspect = width / height;
    this.camera.aspect = aspect;
    // Narrow screens get a wider view, so the beam still fits on them.
    this.camera.fov = aspect < 1.45 ? clamp(FOV * Math.pow(1.45 / aspect, 0.7), FOV, 62) : FOV;
    this.camera.updateProjectionMatrix();
  }

  bump(amount: number): void {
    this.shake = Math.max(this.shake, amount);
  }

  update(x: number, z: number, heading: number, lean: number, shift: number, time: number, dt: number): void {
    const ease = 1 - Math.exp(-dt * 3.2);
    this.focus.x = lerp(this.focus.x, x + Math.sin(heading) * lean + shift, ease);
    this.focus.z = lerp(this.focus.z, z + Math.cos(heading) * lean, ease);
    this.shake *= Math.exp(-dt * 3.5);
    const sx = Math.sin(time * 47) * this.shake * 0.25;
    const sz = Math.sin(time * 39 + 2) * this.shake * 0.25;
    this.camera.position.set(this.focus.x + sx, HEIGHT, this.focus.z + BACK + sz);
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
