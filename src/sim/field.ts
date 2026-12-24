// THE FIELD
// A square of one metre cells, each with a terrain type, and round obstacles standing on it. The
// corner of the field is at 0, 0. The base sits at the low z edge, which is the top of the screen.

import { CONFIG } from '../config.ts';
import { clamp, DEG } from './maths.ts';

export const SHORT = 0;
export const TALL = 1;
export const MUD = 2;

export type Terrain = typeof SHORT | typeof TALL | typeof MUD;

export type ObstacleKind = 'rock' | 'tree' | 'post';

export interface Obstacle {
  kind: ObstacleKind;
  x: number;
  z: number;
  r: number;
  blocksSight: boolean;
  height: number;
  turn: number;
  scale: number;
}

// The wall around the field keeps everything this far inside the edge.
export const EDGE = 1.2;

const BUCKET = 4;
const BUCKET_MARGIN = 1;
export const SIGHT_STEP = 0.5;

// The turns an animal tries, in degrees, when something solid is in its way.
const TURNS = [0, 25, -25, 50, -50, 80, -80, 115, -115];
const LOOK_AHEAD = 2.2;

export class Field {
  readonly size: number;
  readonly terrain: Uint8Array;
  readonly obstacles: Obstacle[] = [];
  readonly sightBlockers: Obstacle[] = [];

  private readonly buckets: Obstacle[][];
  private readonly bucketCount: number;

  constructor(size: number) {
    this.size = size;
    this.terrain = new Uint8Array(size * size);
    this.bucketCount = Math.ceil(size / BUCKET);
    this.buckets = Array.from({ length: this.bucketCount * this.bucketCount }, () => []);
  }

  terrainAt(x: number, z: number): Terrain {
    const cx = clamp(Math.floor(x), 0, this.size - 1);
    const cz = clamp(Math.floor(z), 0, this.size - 1);
    return this.terrain[cz * this.size + cx] as Terrain;
  }

  addObstacle(obstacle: Obstacle): void {
    this.obstacles.push(obstacle);
    if (obstacle.blocksSight) this.sightBlockers.push(obstacle);

    const reach = obstacle.r + BUCKET_MARGIN;
    const last = this.bucketCount - 1;
    const x0 = clamp(Math.floor((obstacle.x - reach) / BUCKET), 0, last);
    const x1 = clamp(Math.floor((obstacle.x + reach) / BUCKET), 0, last);
    const z0 = clamp(Math.floor((obstacle.z - reach) / BUCKET), 0, last);
    const z1 = clamp(Math.floor((obstacle.z + reach) / BUCKET), 0, last);

    for (let bz = z0; bz <= z1; bz++) {
      for (let bx = x0; bx <= x1; bx++) this.buckets[bz * this.bucketCount + bx]!.push(obstacle);
    }
  }

  // Obstacles close enough to touch something smaller than a metre across at this point.
  obstaclesNear(x: number, z: number): readonly Obstacle[] {
    const last = this.bucketCount - 1;
    const bx = clamp(Math.floor(x / BUCKET), 0, last);
    const bz = clamp(Math.floor(z / BUCKET), 0, last);

    return this.buckets[bz * this.bucketCount + bx]!;
  }

  isBlocked(x: number, z: number, radius: number): boolean {
    if (x < EDGE || z < EDGE || x > this.size - EDGE || z > this.size - EDGE) return true;
    for (const o of this.obstaclesNear(x, z)) {
      const reach = o.r + radius;
      const dx = x - o.x;
      const dz = z - o.z;
      if (dx * dx + dz * dz < reach * reach) return true;
    }

    return false;
  }

  // Pushes a round body out of anything solid. The body is changed in place.
  resolve(body: { x: number; z: number }, radius: number): void {
    for (const o of this.obstaclesNear(body.x, body.z)) {
      const reach = o.r + radius;
      const dx = body.x - o.x;
      const dz = body.z - o.z;
      const squared = dx * dx + dz * dz;
      if (squared >= reach * reach) continue;

      const length = Math.sqrt(squared) || 0.001;
      body.x = o.x + (dx / length) * reach;
      body.z = o.z + (dz / length) * reach;
    }

    body.x = clamp(body.x, EDGE, this.size - EDGE);
    body.z = clamp(body.z, EDGE, this.size - EDGE);
  }

  // Looks a short way ahead and turns aside when something solid is in the way of an animal.
  openHeading(x: number, z: number, wanted: number, away: number, radius: number): number {
    const look = Math.min(LOOK_AHEAD, away);
    for (const turn of TURNS) {
      const heading = wanted + turn * DEG;
      const ux = Math.sin(heading);
      const uz = Math.cos(heading);
      const near = this.isBlocked(x + ux * look * 0.5, z + uz * look * 0.5, radius);
      if (near || this.isBlocked(x + ux * look, z + uz * look, radius)) continue;

      return heading;
    }

    return wanted;
  }

  // EYES
  // True when nothing solid, and no more than the given depth of tall grass, lies between two
  // points.
  clearLine(ax: number, az: number, bx: number, bz: number, grassDepth: number): boolean {
    return !this.hitsSolid(ax, az, bx, bz, 0) && this.grassBetween(ax, az, bx, bz) <= grassDepth;
  }

  // LIGHT
  // How much of the flashlight is left between two points, from 0 to 1. It shines over low rocks,
  // and tall grass only makes it weaker.
  lightBetween(ax: number, az: number, bx: number, bz: number): number {
    if (this.hitsSolid(ax, az, bx, bz, CONFIG.light.lowRock)) return 0;
    return lightAfterGrass(this.grassBetween(ax, az, bx, bz));
  }

  // Obstacles below the given height are left out.
  private hitsSolid(ax: number, az: number, bx: number, bz: number, minHeight: number): boolean {
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 0.01) return false;

    const ux = (bx - ax) / length;
    const uz = (bz - az) / length;

    for (const o of this.sightBlockers) {
      if (o.height < minHeight) continue;

      const along = (o.x - ax) * ux + (o.z - az) * uz;
      if (along < 0 || along > length) continue;

      const px = ax + ux * along - o.x;
      const pz = az + uz * along - o.z;
      if (px * px + pz * pz < o.r * o.r) return true;
    }

    return false;
  }

  // Metres of tall grass between two points.
  private grassBetween(ax: number, az: number, bx: number, bz: number): number {
    const length = Math.hypot(bx - ax, bz - az);
    let depth = 0;

    for (let t = SIGHT_STEP * 0.5; t < length; t += SIGHT_STEP) {
      if (this.terrainAt(ax + ((bx - ax) / length) * t, az + ((bz - az) / length) * t) === TALL) {
        depth += SIGHT_STEP;
      }
    }

    return depth;
  }
}

export function lightAfterGrass(metres: number): number {
  return (1 - CONFIG.light.grassLoss) ** metres;
}
