// THE SIGHT FAN
// Works out how well the eyes and the flashlight reach every place around the shepherd. The result
// is a small table with one column for each direction and one row for each half metre, which the
// shaders read as a picture. Nothing in this file needs a graphics card, so it can be tested alone.

import { CONFIG } from '../../config.ts';
import { type Field, lightAfterGrass, type Obstacle, SIGHT_STEP, TALL } from '../../sim/field.ts';
import { smoothstep } from '../../sim/maths.ts';
import type { Spot } from '../../sim/types.ts';
import type { Stance } from '../moment.ts';

export const RAYS = 512;
export const ROWS = 40;
export const FAN_LENGTH = ROWS * SIGHT_STEP;

// The heights of shadows are stored as a share of this many metres.
export const SHADOW_SCALE = 2;

const TURN = Math.PI * 2;

// Things block over this many metres instead of at once, which gives shadows a soft end.
const SOFT = 0.9;

// Where the eyes are, and the arc that is looked at: its middle, half its angle in radians, and how
// far it reaches. All other directions are only traced up to the near distance.
export interface View extends Stance {
  halfAngle: number;
  far: number;
  near: number;
}

export class SightFan {
  // Four values for each place: the light that is left, how open it is to the eyes, how high the
  // shadow of a low rock reaches, and one that is not used.
  readonly cells = new Uint8Array(RAYS * ROWS * 4);

  private readonly eyeReach = new Float32Array(RAYS);
  private readonly lightReach = new Float32Array(RAYS);
  private readonly rowsOf = new Uint8Array(RAYS);
  private readonly light = new Float32Array(RAYS * ROWS);
  private readonly eyes = new Float32Array(RAYS * ROWS);
  private readonly shadow = new Float32Array(RAYS * ROWS);

  // Traces every direction around the eyes.
  trace(field: Field, view: View): void {
    const { x, z, heading, halfAngle, far, near } = view;
    const cosLimit = Math.cos(halfAngle);
    const hx = Math.sin(heading);
    const hz = Math.cos(heading);

    this.eyeReach.fill(Infinity);
    this.lightReach.fill(Infinity);
    this.shadow.fill(0);

    for (let ray = 0; ray < RAYS; ray++) {
      const ux = Math.sin((ray / RAYS) * TURN);
      const uz = Math.cos((ray / RAYS) * TURN);
      const limit = ux * hx + uz * hz > cosLimit ? far : near;

      this.rowsOf[ray] = Math.min(ROWS, Math.ceil(limit / SIGHT_STEP) + 1);
      this.traceGrass(field, view, ray, ux, uz);
    }

    for (const o of field.sightBlockers) {
      const away = Math.hypot(o.x - x, o.z - z);
      if (away <= far + o.r && away > o.r) this.addObstacle(o, x, z);
    }
  }

  private traceGrass(field: Field, { x, z }: Spot, ray: number, ux: number, uz: number): void {
    const kept = lightAfterGrass(SIGHT_STEP);
    let depth = 0;
    let light = 1;

    for (let row = 0; row < this.rowsOf[ray]!; row++) {
      const t = (row + 0.5) * SIGHT_STEP;
      if (field.terrainAt(x + ux * t, z + uz * t) === TALL) {
        depth += SIGHT_STEP;
        light *= kept;
        if (depth > CONFIG.vision.grassDepth) this.eyeReach[ray] = Math.min(this.eyeReach[ray]!, t);
      }

      this.light[row * RAYS + ray] = light;
    }
  }

  // Low rocks block the eyes but not the light.
  private addObstacle(o: Obstacle, x: number, z: number): void {
    const low = o.height < CONFIG.light.lowRock;
    eachRay(o.x - x, o.z - z, o.r, (ray, along, half) => {
      this.eyeReach[ray] = Math.min(this.eyeReach[ray]!, along - half);
      if (low) this.addLowShadow(ray, along, o.height * (half / o.r));
      else this.lightReach[ray] = Math.min(this.lightReach[ray]!, along - half);
    });
  }

  // The light passes over the rock from the hand of the shepherd, so its shadow gets lower with the
  // distance.
  private addLowShadow(ray: number, along: number, height: number): void {
    const hand = CONFIG.light.handHeight;
    for (let row = Math.ceil(along / SIGHT_STEP - 0.5); row < this.rowsOf[ray]!; row++) {
      const top = hand - ((hand - height) * (row + 0.5) * SIGHT_STEP) / along;
      if (top <= 0) return;

      const at = row * RAYS + ray;
      this.shadow[at] = Math.max(this.shadow[at]!, top);
    }
  }

  // Lets an animal throw a shadow in the beam. The radius also decides how far behind it the shadow
  // starts.
  addAnimal(dx: number, dz: number, radius: number): void {
    const away = Math.hypot(dx, dz);
    if (away < radius + 0.6) return;

    eachRay(dx, dz, radius, (ray) => {
      this.eyeReach[ray] = Math.min(this.eyeReach[ray]!, away + radius * 0.5);
      this.lightReach[ray] = Math.min(this.lightReach[ray]!, away + radius * 0.5);
    });
  }

  // Fills the table. Each direction is mixed with the two beside it, so shadows have soft sides.
  finish(): void {
    for (let ray = 0; ray < RAYS; ray++) this.blockBeyondReach(ray);
    for (let ray = 0; ray < RAYS; ray++) {
      const before = (ray + RAYS - 1) % RAYS;
      const after = (ray + 1) % RAYS;
      const rows = Math.min(this.rowsOf[before]!, this.rowsOf[ray]!, this.rowsOf[after]!);

      for (let row = 0; row < rows; row++) {
        const at = row * RAYS;
        const cell = (at + ray) * 4;

        this.cells[cell] =
          85 * (this.light[at + before]! + this.light[at + ray]! + this.light[at + after]!);
        this.cells[cell + 1] =
          85 * (this.eyes[at + before]! + this.eyes[at + ray]! + this.eyes[at + after]!);
        this.cells[cell + 2] = (255 * this.shadow[at + ray]!) / SHADOW_SCALE;
      }
    }
  }

  private blockBeyondReach(ray: number): void {
    const eyeReach = this.eyeReach[ray]!;
    const lightReach = this.lightReach[ray]!;
    for (let row = 0; row < this.rowsOf[ray]!; row++) {
      const t = (row + 0.5) * SIGHT_STEP;
      const at = row * RAYS + ray;

      this.eyes[at] = t <= eyeReach ? 1 : 1 - smoothstep(0, SOFT, t - eyeReach);
      if (t > lightReach) this.light[at]! *= 1 - smoothstep(0, SOFT, t - lightReach);
    }
  }
}

// Visits every direction that meets something round. It is told how far away the middle of the
// thing is along that direction, and half the length of the way through it.
function eachRay(
  dx: number,
  dz: number,
  radius: number,
  visit: (ray: number, along: number, half: number) => void,
): void {
  const away = Math.hypot(dx, dz);
  const centre = Math.atan2(dx, dz);
  const spread = Math.asin(Math.min(1, radius / away));
  const perRay = TURN / RAYS;

  for (let i = Math.ceil((centre - spread) / perRay); i <= (centre + spread) / perRay; i++) {
    const off = Math.sin(i * perRay - centre) * away;
    visit(
      ((i % RAYS) + RAYS) % RAYS,
      Math.cos(i * perRay - centre) * away,
      Math.sqrt(Math.max(0, radius * radius - off * off)),
    );
  }
}
