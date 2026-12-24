// THE CAMERA
// Looks down at a tilt and follows the shepherd, leaning a little towards wherever they are
// looking. Near the edge of the field the picture stops, and the shepherd walks towards the side of
// the screen instead.

import * as THREE from 'three';
import { CONFIG } from '../config.ts';
import { EDGE } from '../sim/field.ts';
import { clamp, DEG, lerp } from '../sim/maths.ts';
import type { Clock, Stance } from './moment.ts';

// How steeply the camera looks down in degrees, where 90 is straight down, and how many metres it
// is away from the middle of the picture.
const TILT = 45;
const DISTANCE = 18.3;
const FOV = 36;

// Less ground fits below the middle of the picture than above it. The middle therefore lies this
// far on the near side of the shepherd, or the end of the beam would be cut off when it is aimed
// down.
const NEARER = 1.8;

// When the camera moves in, this share of its distance is left, and the middle of the picture is
// this far on the near side.
const CLOSE_DISTANCE = 0.42;
const CLOSE_NEARER = 0.2;

// How far the picture moves towards where the shepherd looks, with the flashlight off and on.
const LEAN_DARK = 2.2;
const LEAN_LIT = 4.6;

// Behind the title, the picture moves this far to the left and up, so the barn stands beside the
// text.
const TITLE_LEFT = 1.3;
const TITLE_UP = 6;

// A screen narrower than the first shape slowly changes to a steeper view from further away. At the
// second shape, which is a phone held upright, the change is complete.
const WIDE = 1.45;
const NARROW = 0.5;
const NARROW_TILT = 57;
const NARROW_DISTANCE = 27.5;

// The picture stops when this many metres of ground outside the field show at its lower edge and
// lower corners.
const OUTSIDE_NEAR = 0.8;
const OUTSIDE_SIDE = 1.2;

// At the far edge of the field, the plants are shown up to this height. A tall screen would have to
// stop very early for that, so it never stops further from the edge than the second number.
const FAR_HEIGHT = 3.5;
const FAR_MOST = 8;

// Beside the lower wall, the shepherd stands no lower than this share of half the screen. The
// picture gets narrower towards its lower edge, so a narrow screen stops later, where the light
// still fits when it is aimed to the side.
const LOWEST = 0.65;
const LIGHT_WIDTH = CONFIG.light.range - LEAN_LIT + 0.5;

// How far the flashlight is switched on, and how far the picture makes room for the title. Both go
// from 0 to 1.
interface Framing {
  light: number;
  title: number;
}

export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 4, 140);
  readonly focus = new THREE.Vector3();

  // How many metres of ground the picture shows to each side at its widest, and beyond and before
  // its middle.
  readonly shows = { side: 0, far: 0, near: 0 };

  // The closest the middle of the picture gets to the edges of the field.
  private readonly stop = { side: 0, far: 0, near: 0 };

  // 1 brings the camera close to the shepherd, wherever they are on the field.
  close = 0;

  // With reduced motion, the picture neither shakes nor moves in, and the flashlight does not
  // flicker at the monster.
  still = false;

  private size = Infinity;
  private height = 0;
  private back = 0;
  private shake = 0;
  private readonly ray = new THREE.Vector3();

  // Keeps the picture inside a field of this size.
  keepInside(size: number): void {
    this.size = size;
  }

  jumpTo(x: number, z: number): void {
    this.focus.set(this.insideX(x), 0, this.insideZ(z + NEARER));
  }

  resize(width: number, height: number): void {
    const aspect = width / height;
    this.camera.aspect = aspect;

    // Narrow screens also get a wider lens, so the beam still fits on them.
    this.camera.fov = aspect < WIDE ? clamp(FOV * (WIDE / aspect) ** 0.7, FOV, 62) : FOV;

    const narrow = clamp((WIDE - aspect) / (WIDE - NARROW), 0, 1);
    const tilt = lerp(TILT, NARROW_TILT, narrow) * DEG;
    const distance = lerp(DISTANCE, NARROW_DISTANCE, narrow);

    this.height = Math.sin(tilt) * distance;
    this.back = Math.cos(tilt) * distance;
    this.camera.updateProjectionMatrix();
    this.measure(tilt);
  }

  // Works out how much ground the picture shows, and where it has to stop because of that.
  private measure(tilt: number): void {
    const { shows, stop, height, back } = this;
    const half = Math.tan((this.camera.fov / 2) * DEG);

    // How steeply the camera looks down at a height on the screen, given from -1 to 1.
    const steepness = (y: number) => tilt - Math.atan(y * half);
    const ground = (y: number) => back - height / Math.tan(steepness(y));
    const halfWidth = (z: number) =>
      (height * Math.sin(tilt) + (back - z) * Math.cos(tilt)) * half * this.camera.aspect;

    shows.near = ground(-1);
    shows.far = -ground(1);
    shows.side = halfWidth(-shows.far);

    const wideEnough =
      back - (LIGHT_WIDTH / (half * this.camera.aspect) - height * Math.sin(tilt)) / Math.cos(tilt);

    stop.near = Math.min(shows.near - OUTSIDE_NEAR, ground(-LOWEST) + EDGE, wideEnough + EDGE);
    stop.far = Math.min((height - FAR_HEIGHT) / Math.tan(steepness(1)) - back, FAR_MOST);
    stop.side = halfWidth(shows.near) - OUTSIDE_SIDE;
  }

  private insideX(x: number): number {
    return clamp(x, this.stop.side, this.size - this.stop.side);
  }

  private insideZ(z: number): number {
    return clamp(z, this.stop.far, this.size - this.stop.near);
  }

  bump(amount: number): void {
    if (!this.still) this.shake = Math.max(this.shake, amount);
  }

  update({ x, z, heading }: Stance, { light, title }: Framing, { time, dt }: Clock): void {
    const close = this.still ? 0 : this.close;
    const ease = 1 - Math.exp(-dt * lerp(3.2, 7, close));
    const lean = lerp(LEAN_DARK, LEAN_LIT, light);
    const wantedX = this.insideX(x + Math.sin(heading) * lean - title * TITLE_LEFT);
    const wantedZ = this.insideZ(z + Math.cos(heading) * lean + NEARER - title * TITLE_UP);

    this.focus.x = lerp(this.focus.x, lerp(wantedX, x, close), ease);
    this.focus.z = lerp(this.focus.z, lerp(wantedZ, z + CLOSE_NEARER, close), ease);
    this.shake *= Math.exp(-dt * 3.5);

    const sx = Math.sin(time * 47) * this.shake * 0.25;
    const sz = Math.sin(time * 39 + 2) * this.shake * 0.25;
    const away = lerp(1, CLOSE_DISTANCE, close);

    this.camera.position.set(
      this.focus.x + sx,
      this.height * away,
      this.focus.z + this.back * away + sz,
    );

    this.camera.lookAt(this.focus.x + sx, 0, this.focus.z + sz);
    this.camera.updateMatrixWorld();
  }

  // How many pixels something covers that is one metre high and one metre away, on a picture of
  // this height. Points of light need it to work out their size.
  pixelsPerMetre(pictureHeight: number): number {
    return pictureHeight / (2 * Math.tan((this.camera.fov * DEG) / 2));
  }

  // The place on the screen, from -1 to 1 in both directions, of a point on the ground.
  screenPoint(x: number, z: number): { x: number; y: number } {
    this.ray.set(x, 0.5, z).project(this.camera);
    return { x: this.ray.x, y: this.ray.y };
  }

  // Finds the point at chest height under a place on the screen, given from -1 to 1 in both
  // directions.
  groundPoint(sx: number, sy: number, out: { x: number; z: number }): void {
    this.ray.set(sx, sy, 0.5).unproject(this.camera).sub(this.camera.position);
    const t = (1 - this.camera.position.y) / Math.min(this.ray.y, -0.001);

    out.x = this.camera.position.x + this.ray.x * t;
    out.z = this.camera.position.z + this.ray.z * t;
  }
}
