// THE BASE
// The barn with its walls, its gate and its lantern. It always stands in the same place, so the base
// is recognised every night.

import type { Field } from '../field.ts';
import { DEG, lerp } from '../maths.ts';
import type { Spot } from '../types.ts';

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

// The pen is the inside of the barn, and the lantern hangs from its corner.
export function baseOf(size: number): Base {
  const x = size / 2;
  const z = 11;

  return {
    x,
    z,
    pen: { x: x + 4.6, z: z - 2.6, halfWidth: 4.2, halfDepth: 3.5, gate: 1.8 },
    lantern: { x: x + 0.05, z: z + 1.65 },
  };
}

// Puts the walls and the open gate into the field, so nobody walks through them.
export function buildBarn(field: Field, base: Base): void {
  for (const post of wallPosts(base)) addPost(field, post, POST);

  const { hinge, end } = gateLeaf(base);
  for (const t of [0.35, 0.65, 0.95]) {
    addPost(field, { x: lerp(hinge.x, end.x, t), z: lerp(hinge.z, end.z, t) }, LEAF_POST);
  }
}

function addPost(field: Field, { x, z }: Spot, r: number): void {
  field.addObstacle({ kind: 'post', x, z, r, height: 1, blocksSight: false, turn: 0, scale: 1 });
}

// Where the leaf of the gate hangs and where it ends. It is as long as the gate is wide.
export function gateLeaf({ pen }: Base): { hinge: Spot; end: Spot } {
  const hinge = { x: pen.x + pen.gate / 2 + 0.1, z: pen.z + pen.halfDepth };
  const end = {
    x: hinge.x + Math.cos(LEAF_TURN) * pen.gate,
    z: hinge.z + Math.sin(LEAF_TURN) * pen.gate,
  };

  return { hinge, end };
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
