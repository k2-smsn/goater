// THE FIELD
// A square of one metre cells, each with a terrain type, and round obstacles standing on it. The corner of the
// field is at 0, 0. The base sits at the low z edge, which is the top of the screen.

import { clamp } from './maths.ts';

export const SHORT = 0;
export const TALL = 1;
export const MUD = 2;
export type Terrain = typeof SHORT | typeof TALL | typeof MUD;

export type ObstacleKind = 'rock' | 'tree' | 'hut' | 'post' | 'lantern';

export interface Obstacle {
  kind: ObstacleKind;
  x: number;
  z: number;
  r: number;
  blocksSight: boolean;
  turn: number;
  scale: number;
}

// The stone wall around the field keeps everything this far inside the edge.
export const EDGE = 1.2;

const BUCKET = 4;
const BUCKET_MARGIN = 1;
const SIGHT_STEP = 0.5;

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

  // True when nothing solid, and no more than the given depth of tall grass, lies between two points.
  clearLine(ax: number, az: number, bx: number, bz: number, grassDepth: number): boolean {
    const dx = bx - ax;
    const dz = bz - az;
    const length = Math.hypot(dx, dz);
    if (length < 0.01) return true;
    const ux = dx / length;
    const uz = dz / length;
    for (const o of this.sightBlockers) {
      const along = (o.x - ax) * ux + (o.z - az) * uz;
      if (along < 0 || along > length) continue;
      const px = ax + ux * along - o.x;
      const pz = az + uz * along - o.z;
      if (px * px + pz * pz < o.r * o.r) return false;
    }
    let depth = 0;
    for (let t = SIGHT_STEP * 0.5; t < length; t += SIGHT_STEP) {
      if (this.terrainAt(ax + ux * t, az + uz * t) !== TALL) continue;
      depth += SIGHT_STEP;
      if (depth > grassDepth) return false;
    }
    return true;
  }
}

// SIGHT FAN
// Fills an array with how far can be seen in each direction around a point. The first entry looks along heading 0
// and the rest go round evenly. Directions outside the wanted arc are only traced up to the near distance.
export function castSightFan(
  field: Field,
  x: number,
  z: number,
  grassDepth: number,
  far: number,
  near: number,
  heading: number,
  halfAngle: number,
  out: Float32Array,
  stride: number,
): void {
  const rays = out.length / stride;
  const cosLimit = Math.cos(halfAngle);
  const hx = Math.sin(heading);
  const hz = Math.cos(heading);
  for (let i = 0; i < rays; i++) {
    const angle = (i / rays) * Math.PI * 2;
    const ux = Math.sin(angle);
    const uz = Math.cos(angle);
    const limit = ux * hx + uz * hz > cosLimit ? far : near;
    let depth = 0;
    let reach = far + 10;
    for (let t = SIGHT_STEP * 0.5; t < limit; t += SIGHT_STEP) {
      if (field.terrainAt(x + ux * t, z + uz * t) !== TALL) continue;
      depth += SIGHT_STEP;
      if (depth > grassDepth) {
        reach = t;
        break;
      }
    }
    out[i * stride] = reach;
  }
  for (const o of field.sightBlockers) shadeObstacle(o, x, z, far, out, stride, rays);
}

function shadeObstacle(
  o: Obstacle,
  x: number,
  z: number,
  far: number,
  out: Float32Array,
  stride: number,
  rays: number,
): void {
  const dx = o.x - x;
  const dz = o.z - z;
  const away = Math.hypot(dx, dz);
  if (away > far + o.r || away <= o.r) return;
  const centre = Math.atan2(dx, dz);
  const spread = Math.asin(o.r / away);
  const perRay = (Math.PI * 2) / rays;
  const first = Math.ceil((centre - spread) / perRay);
  const last = Math.floor((centre + spread) / perRay);
  for (let i = first; i <= last; i++) {
    const off = Math.sin(i * perRay - centre) * away;
    const hit = Math.cos(i * perRay - centre) * away - Math.sqrt(Math.max(0, o.r * o.r - off * off));
    const slot = (((i % rays) + rays) % rays) * stride;
    if (hit < out[slot]!) out[slot] = hit;
  }
}
