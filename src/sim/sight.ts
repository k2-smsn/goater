// WHAT THE SHEPHERD SEES
// The picture fades animals in and out softly. The rules need a plain yes or no from the same numbers, so that the
// monster knows when it has been seen.

import { CONFIG } from '../config.ts';
import { angleDelta, DEG, distance, headingOf } from './maths.ts';
import type { Simulation } from './simulation.ts';

// Grass counts twice for the monster, because it keeps low.
export function shepherdSees({ player, field }: Simulation, x: number, z: number): boolean {
  const v = CONFIG.vision;
  const away = distance(player.x, player.z, x, z);
  const range = player.lightOn ? v.lightRange : v.darkRange * (player.crouching ? v.crouchFactor : 1);
  if (away > range) return false;
  const half = (player.lightOn ? v.lightHalfAngle : v.darkHalfAngle) * DEG;
  const turn = Math.abs(angleDelta(player.facing, headingOf(x - player.x, z - player.z)));
  if (turn > half && away > v.nearRadius) return false;
  return field.clearLine(player.x, player.z, x, z, v.animalGrassDepth / 2);
}
