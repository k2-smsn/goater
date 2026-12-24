// THE POSTURES OF THE MONSTER
// A posture is a row of numbers, so two of them can be mixed. The first ones move and turn the
// body. After them come the two hands and the two feet, each with a place on the ground around the
// monster and how far it points down.

import { lerp } from '../../sim/maths.ts';

export const HIP_Y = 0;
export const HIP_Z = 1;
export const PITCH_HIPS = 2;
export const PITCH_BELLY = 3;
export const PITCH_CHEST = 4;
export const TWIST = 5;
export const ROLL = 6;
export const PITCH_NECK = 7;
export const PITCH_HEAD = 8;
export const LOOKS_TO = 9;
export const TILT = 10;
export const OPEN = 11;
export const BREATH = 12;
export const ENDS = 13;
const NUMBERS = ENDS + 16;

export type Posture = Float32Array;

// How the spine bends from the hips to the head, in radians, and where the hips are.
interface Spine {
  hipY: number;
  hipZ: number;
  hips: number;
  belly: number;
  chest: number;
  neck: number;
  head: number;
}

// Where a hand or a foot is, and how far it points down.
interface End {
  x: number;
  y: number;
  z: number;
  pitch: number;
}

export function createPosture(): Posture {
  return new Float32Array(NUMBERS);
}

export function mix(into: Posture, other: Posture, share: number): void {
  if (share <= 0) return;
  for (let i = 0; i < NUMBERS; i++) into[i] = lerp(into[i]!, other[i]!, share);
}

// Bends the spine, and takes back everything else.
export function setSpine(posture: Posture, spine: Spine): void {
  posture.fill(0);
  posture[HIP_Y] = spine.hipY;
  posture[HIP_Z] = spine.hipZ;
  posture[PITCH_HIPS] = spine.hips;
  posture[PITCH_BELLY] = spine.belly;
  posture[PITCH_CHEST] = spine.chest;
  posture[PITCH_NECK] = spine.neck;
  posture[PITCH_HEAD] = spine.head;
}

// The hands are 0 and 1, and the feet 2 and 3. The left one comes first.
export function setEnd(posture: Posture, end: number, { x, y, z, pitch }: End): void {
  posture.set([x, y, z, pitch], ENDS + end * 4);
}
