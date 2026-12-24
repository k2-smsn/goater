// RANDOM LAYOUTS
// Places grass, mud, rocks, trees, goats and the monster for one night. A layout comes from a seed
// and a night number. One that fails the checks is thrown away and made again from the next seed in
// line.

import { CONFIG } from '../../config.ts';
import { EDGE, Field, MUD, SHORT, TALL } from '../field.ts';
import { DEG, distance, lerp } from '../maths.ts';
import { type NightRules, nightRules } from '../nights.ts';
import { mixSeed, Rng } from '../rng.ts';
import { HomeMap } from './homeMap.ts';
import { checkLayout, grassGaps, mostGap } from './layoutChecks.ts';
import { pathGap, pathsFrom } from './paths.ts';

export interface Spot {
  x: number;
  z: number;
}

export interface Base extends Spot {
  // The gate is as wide as the free space between its posts.
  pen: Spot & { halfWidth: number; halfDepth: number; gate: number };
  lantern: Spot;
}

// The posts of the walls are this thick for whoever bumps into them.
const POST = 0.3;

// The gate has one leaf, which stands open to the outside. It is turned this far from the wall.
const LEAF_TURN = 62 * DEG;
const LEAF_POST = 0.16;

export interface Layout {
  seed: number;
  rules: NightRules;
  attempts: number;
  field: Field;
  home: HomeMap;
  base: Base;
  player: Spot;
  goats: Spot[];
  monster: Spot;
}

export function createLayout(seed: number, night: number): Layout {
  const rules = nightRules(night);
  let last: Layout | null = null;

  for (let attempt = 0; attempt < CONFIG.layout.maxAttempts; attempt++) {
    const layout = buildLayout(seed, rules, attempt);
    if (layout === null) continue;

    last = layout;
    if (checkLayout(layout).length === 0) return layout;
  }

  if (last !== null) return last;

  throw new Error(`No layout could be made for seed ${seed} on night ${night}`);
}

function buildLayout(seed: number, rules: NightRules, attempt: number): Layout | null {
  const rng = new Rng(mixSeed(mixSeed(seed, rules.night), attempt));
  const field = new Field(rules.size);
  const base = placeBase(field);
  const staysOpen = openGround(base);

  scatterObstacles(field, base, rng);
  growTallGrass(field, staysOpen, rng);
  growMud(field, base, rng);

  const open = new HomeMap(field, base.pen.x, base.pen.z);
  const goats = placeGoats(field, open, base, rules, rng);
  if (goats === null) return null;

  for (const goat of goats) stamp(field, goat.x, goat.z, 1.6, SHORT);
  for (const goat of goats) muddyWayHome(field, open, base, goat, rng);
  fillGrassGaps(field, base, staysOpen, rng);

  const player = { x: base.x, z: base.z + 3 };
  const monster = placeMonster(field, open, player, goats, rng);
  if (monster === null) return null;

  const home = new HomeMap(field, base.pen.x, base.pen.z);
  return { seed, rules, attempts: attempt + 1, field, home, base, player, goats, monster };
}

// THE BASE
// The barn always stands in the same place, so the base is recognised every night. The pen is the
// inside of the barn, and the lantern hangs from its corner.
function placeBase(field: Field): Base {
  const x = field.size / 2;
  const z = 11;

  const base: Base = {
    x,
    z,
    pen: { x: x + 4.6, z: z - 2.6, halfWidth: 4.2, halfDepth: 3.5, gate: 1.8 },
    lantern: { x: x + 0.05, z: z + 1.65 },
  };

  for (const post of wallPosts(base)) addPost(field, post, POST);
  const { hinge, end } = gateLeaf(base);

  for (const t of [0.35, 0.65, 0.95])
    addPost(field, { x: lerp(hinge.x, end.x, t), z: lerp(hinge.z, end.z, t) }, LEAF_POST);

  return base;
}

function addPost(field: Field, { x, z }: Spot, r: number): void {
  field.addObstacle({ kind: 'post', x, z, r, height: 1, blocksSight: false, turn: 0, scale: 1 });
}

// Where the leaf of the gate hangs and where it ends. It is as long as the gate is wide.
export function gateLeaf({ pen }: Base): { hinge: Spot; end: Spot } {
  const hinge = { x: pen.x + pen.gate / 2 + 0.1, z: pen.z + pen.halfDepth };
  return {
    hinge,

    end: {
      x: hinge.x + Math.cos(LEAF_TURN) * pen.gate,
      z: hinge.z + Math.sin(LEAF_TURN) * pen.gate,
    },
  };
}

// The walls of the barn are rows of posts that stand so close together that nothing walks between
// them. The gate faces the field.
function wallPosts(base: Base): Spot[] {
  const { x, z, halfWidth, halfDepth, gate } = base.pen;
  const posts: Spot[] = [];
  const across = Math.round((halfWidth * 2) / 0.7);
  const along = Math.round((halfDepth * 2) / 0.7);

  for (let i = 0; i <= across; i++) {
    const px = x - halfWidth + (i / across) * halfWidth * 2;
    posts.push({ x: px, z: z - halfDepth });
  }

  const beside = gate / 2 + POST;
  const front = Math.ceil((halfWidth - beside) / 0.7);

  for (let i = 0; i <= front; i++) {
    const aside = lerp(beside, halfWidth, i / front);
    posts.push({ x: x - aside, z: z + halfDepth }, { x: x + aside, z: z + halfDepth });
  }

  for (let i = 1; i < along; i++) {
    const pz = z - halfDepth + (i / along) * halfDepth * 2;
    posts.push({ x: x - halfWidth, z: pz }, { x: x + halfWidth, z: pz });
  }

  return posts;
}

function scatterObstacles(field: Field, base: Base, rng: Rng): void {
  const area = field.size * field.size;
  const rocks = Math.round((area / 1000) * CONFIG.layout.rocksPer1000);
  const trees = Math.round((area / 1000) * CONFIG.layout.treesPer1000);

  for (let i = 0; i < rocks + trees; i++) {
    const kind = i < rocks ? 'rock' : 'tree';
    const scale = kind === 'rock' ? 0.55 + rng.next() * rng.next() * 1.3 : rng.range(0.8, 1.3);
    const r = kind === 'rock' ? scale * 0.95 : scale * 0.34;

    // These match the models, which are drawn at the same scale.
    const height = scale * (kind === 'rock' ? 1.1 : 3);
    const x = rng.range(EDGE + r + 1, field.size - EDGE - r - 1);
    const z = rng.range(EDGE + r + 1, field.size - EDGE - r - 1);
    const turn = rng.range(0, Math.PI * 2);

    // The space round the base stays open, and obstacles keep a walkable gap between them.
    if (distance(x, z, base.x, base.z) < 16) continue;
    if (field.obstacles.some((o) => distance(o.x, o.z, x, z) < o.r + r + 1.8)) continue;

    field.addObstacle({ kind, x, z, r, height, blocksSight: true, turn, scale });
  }
}

type Where = (x: number, z: number) => boolean;

// Where no tall grass may grow, so that the barn and the way into it can always be seen.
function openGround(base: Base): Where {
  const { yard, nearBase, besideBarn, besidePath } = CONFIG.layout;
  const { pen } = base;
  const paths = pathsFrom(base);

  return (x, z) => {
    const away = distance(x, z, base.x, base.z);
    if (away < yard) return true;
    if (away > nearBase) return false;

    const beside = Math.max(
      Math.abs(x - pen.x) - pen.halfWidth,
      Math.abs(z - pen.z) - pen.halfDepth,
    );

    return beside < besideBarn || pathGap(paths, x, z) < besidePath;
  };
}

// NOISE PATCHES
class PatchNoise {
  private readonly values: Float32Array;
  private readonly side = 64;

  constructor(rng: Rng) {
    this.values = Float32Array.from({ length: this.side * this.side }, () => rng.next());
  }

  at(x: number, z: number): number {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = smooth(x - ix);
    const fz = smooth(z - iz);
    const top = this.value(ix, iz) * (1 - fx) + this.value(ix + 1, iz) * fx;
    const bottom = this.value(ix, iz + 1) * (1 - fx) + this.value(ix + 1, iz + 1) * fx;

    return top * (1 - fz) + bottom * fz;
  }

  private value(ix: number, iz: number): number {
    const mask = this.side - 1;
    return this.values[(iz & mask) * this.side + (ix & mask)]!;
  }
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

function patchField(field: Field, scale: number, rng: Rng): Float32Array {
  const broad = new PatchNoise(rng);
  const fine = new PatchNoise(rng);
  const values = new Float32Array(field.size * field.size);

  for (let z = 0; z < field.size; z++) {
    for (let x = 0; x < field.size; x++) {
      const detail = fine.at((x / scale) * 2.7, (z / scale) * 2.7);
      values[z * field.size + x] = broad.at(x / scale, z / scale) * 0.72 + detail * 0.28;
    }
  }

  return values;
}

// The value that the given share of all cells lies above, so every seed gets about the same amount
// of cover.
function levelForShare(values: Float32Array, share: number): number {
  const sorted = values.slice().sort();
  return sorted[Math.floor(sorted.length * (1 - share))]!;
}

function growTallGrass(field: Field, staysOpen: Where, rng: Rng): void {
  const values = patchField(field, CONFIG.layout.grassPatchScale, rng);
  const level = levelForShare(values, CONFIG.layout.tallGrassShare);
  forEachCell(field, (x, z, cell) => {
    if (values[cell]! > level && !staysOpen(x, z)) field.terrain[cell] = TALL;
  });
}

function growMud(field: Field, base: Base, rng: Rng): void {
  const values = patchField(field, CONFIG.layout.mudPatchScale, rng);
  const level = levelForShare(values, CONFIG.layout.mudShare);

  forEachCell(field, (x, z, cell) => {
    if (values[cell]! <= level || field.terrain[cell] === TALL) return;
    if (distance(x, z, base.x, base.z) > 15) field.terrain[cell] = MUD;
  });
}

function forEachCell(field: Field, visit: (x: number, z: number, cell: number) => void): void {
  for (let z = 0; z < field.size; z++) {
    for (let x = 0; x < field.size; x++) visit(x + 0.5, z + 0.5, z * field.size + x);
  }
}

function stamp(
  field: Field,
  x: number,
  z: number,
  radius: number,
  terrain: number,
  where: Where = () => true,
): void {
  const x0 = Math.max(0, Math.floor(x - radius));
  const x1 = Math.min(field.size - 1, Math.ceil(x + radius));
  const z0 = Math.max(0, Math.floor(z - radius));
  const z1 = Math.min(field.size - 1, Math.ceil(z + radius));

  for (let cz = z0; cz <= z1; cz++) {
    for (let cx = x0; cx <= x1; cx++) {
      if (distance(cx + 0.5, cz + 0.5, x, z) > radius || !where(cx + 0.5, cz + 0.5)) continue;
      field.terrain[cz * field.size + cx] = terrain;
    }
  }
}

// Plants extra grass wherever cover would be too far away. Each round fills every gap that is far
// enough from the other gaps of that round, so only a few rounds are needed.
function fillGrassGaps(field: Field, base: Base, staysOpen: Where, rng: Rng): void {
  const canGrow: Where = (x, z) => field.terrainAt(x, z) === SHORT && !staysOpen(x, z);
  const limit = (x: number, z: number) => mostGap(distance(x, z, base.x, base.z)) * 0.9;
  for (let round = 0; round < 12; round++) {
    clearScraps(field, base);
    const gaps = grassGaps(field);
    const open: (Spot & { gap: number })[] = [];

    forEachCell(field, (x, z, cell) => {
      const gap = gaps[cell]!;
      if (gap <= limit(x, z) || !canGrow(x, z) || field.isBlocked(x, z, 0.4)) return;
      open.push({ x, z, gap });
    });

    if (open.length === 0) return;

    open.sort((a, b) => b.gap - a.gap);
    const planted: Spot[] = [];

    for (const spot of open) {
      if (
        planted.some((other) => distance(other.x, other.z, spot.x, spot.z) < limit(spot.x, spot.z))
      )
        continue;

      planted.push(spot);
      plantPatch(field, spot, canGrow, rng);
    }
  }
}

// The yard and the paths cut some patches down to a few blades, which hide nobody and look lost.
function clearScraps(field: Field, base: Base): void {
  const { nearBase, smallestPatch } = CONFIG.layout;
  const seen = new Uint8Array(field.terrain.length);

  forEachCell(field, (x, z, first) => {
    if (seen[first] || field.terrain[first] !== TALL || distance(x, z, base.x, base.z) > nearBase)
      return;

    seen[first] = 1;
    const patch = [first];

    for (const cell of patch) {
      for (const next of [cell - 1, cell + 1, cell - field.size, cell + field.size]) {
        if (seen[next] || field.terrain[next] !== TALL) continue;
        seen[next] = 1;
        patch.push(next);
      }
    }

    if (patch.length >= smallestPatch) return;

    for (const cell of patch) field.terrain[cell] = SHORT;
  });
}

function plantPatch(field: Field, spot: Spot, canGrow: Where, rng: Rng): void {
  for (let i = 0; i < 4; i++) {
    const x = spot.x + rng.range(-1.8, 1.8);
    const z = spot.z + rng.range(-1.8, 1.8);
    stamp(field, x, z, rng.range(1.6, 2.8), TALL, canGrow);
  }
}

// GOATS AND MONSTER

function placeGoats(
  field: Field,
  home: HomeMap,
  base: Base,
  rules: NightRules,
  rng: Rng,
): Spot[] | null {
  const goats: Spot[] = [];
  for (let tries = 0; tries < 900 && goats.length < rules.goats; tries++) {
    const x = rng.range(8, field.size - 8);
    const z = rng.range(8, field.size - 8);
    if (field.terrainAt(x, z) !== SHORT || field.isBlocked(x, z, 1.2)) continue;

    const away = distance(x, z, base.x, base.z);
    if (away < rules.goatNear || away > rules.goatFar || !Number.isFinite(home.costAt(x, z)))
      continue;
    if (goats.some((g) => distance(g.x, g.z, x, z) < CONFIG.layout.goatMinApart)) continue;

    goats.push({ x, z });
  }

  return goats.length === rules.goats ? goats : null;
}

function placeMonster(
  field: Field,
  home: HomeMap,
  player: Spot,
  goats: Spot[],
  rng: Rng,
): Spot | null {
  const minPlayer = field.size * CONFIG.layout.monsterMinPlayer;
  for (let tries = 0; tries < 600; tries++) {
    const x = rng.range(5, field.size - 5);
    const z = rng.range(5, field.size - 5);
    if (field.isBlocked(x, z, 0.8) || !Number.isFinite(home.costAt(x, z))) continue;
    if (distance(x, z, player.x, player.z) < minPlayer) continue;
    if (goats.some((g) => distance(g.x, g.z, x, z) < CONFIG.layout.monsterMinGoat)) continue;

    return { x, z };
  }

  return null;
}

// MUD ON THE WAY HOME
// Follows the way home from a goat and puts two muddy places on it, so bringing it home is not all
// quiet, easy ground. The ground right around the base stays clean.
function muddyWayHome(field: Field, home: HomeMap, base: Base, goat: Spot, rng: Rng): void {
  const path = tracePath(home, goat);
  for (const share of [rng.range(0.18, 0.32), rng.range(0.5, 0.68)]) {
    const spot = path[Math.floor(path.length * share)];
    if (spot === undefined || distance(spot.x, spot.z, base.x, base.z) < 16) continue;

    stamp(field, spot.x, spot.z, rng.range(1.7, 2.7), MUD);
    stamp(
      field,
      spot.x + rng.range(-1.5, 1.5),
      spot.z + rng.range(-1.5, 1.5),
      rng.range(1.2, 2),
      MUD,
    );
  }
}

function tracePath(home: HomeMap, from: Spot): Spot[] {
  const path: Spot[] = [];
  const at = { x: from.x, z: from.z };
  const way = { x: 0, z: 0 };

  for (let i = 0; i < 1200; i++) {
    path.push({ x: at.x, z: at.z });
    if (home.costAt(at.x, at.z) < 2 || !home.direction(at.x, at.z, way)) break;

    at.x += way.x * 0.38;
    at.z += way.z * 0.38;
  }

  return path;
}
