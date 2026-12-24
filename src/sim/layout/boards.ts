// THE BOARDS OF THE BARN
// The rules of the game are flat, but the barn has a raised floor and a ramp. This is where they
// are and how high they are, for whatever has to look or sound like it.

import { clamp } from '../maths.ts';
import type { Base } from './layout.ts';

// The height of the floor above the ground, and how far the ramp reaches out in front of the gate,
// in metres.
export const FLOOR = 0.95;
export const RAMP_LENGTH = 2.8;

// Beside the ramp, the way up is this wide. It is steep, but nobody jumps up at once.
const RAMP_SIDE = 0.4;

// How high the floor or the ramp is at a place. The ground around the barn is at zero.
export function floorAt({ pen }: Base, x: number, z: number): number {
  const aside = Math.abs(x - pen.x);
  const ahead = z - (pen.z + pen.halfDepth);
  if (ahead <= 0) return aside < pen.halfWidth && ahead > -2 * pen.halfDepth ? FLOOR : 0;

  const beside = aside - pen.gate / 2;
  return FLOOR * clamp(1 - ahead / RAMP_LENGTH, 0, 1) * clamp(1 - beside / RAMP_SIDE, 0, 1);
}
