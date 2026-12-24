// HOW LOUD THINGS ARE
// Every recording is first brought to the same loudness, so the levels here can be compared with
// each other. The rules are kept apart from the browser's sound system, so a test can check that a
// goat is louder than the wind.

import { CONFIG } from '../config.ts';
import { clamp, lerp, smoothstep } from '../sim/maths.ts';
import { RATE } from './synth.ts';

// The loudness of the loudest quarter of a second of every recording, where 1 is the most a speaker
// can play.
const STANDARD = 0.1;
const WINDOW = RATE / 4;

export function loudnessOf(data: Float32Array): number {
  let loudest = 0;
  for (let start = 0; start === 0 || start + WINDOW <= data.length; start += WINDOW / 4) {
    const end = Math.min(data.length, start + WINDOW);
    let sum = 0;

    for (let i = start; i < end; i++) sum += data[i]! * data[i]!;
    loudest = Math.max(loudest, sum / (end - start));
  }

  return Math.sqrt(loudest);
}

export function toStandard(data: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> {
  const change = STANDARD / Math.max(loudnessOf(data), 1e-6);
  return data.map((value) => value * change);
}

// An MP3 file always begins with a moment of silence. Without it, a step is heard when the foot is
// seen to land.
export function withoutSilence(data: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> {
  const loudest = data.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
  return data.slice(
    Math.max(
      0,
      data.findIndex((value) => Math.abs(value) > loudest * 0.02),
    ),
  );
}

// CALLS
// A call loses half of its loudness over the near distance, and less and less after that. So a
// bleat still gives a direction when the goat is too far away to be seen. Near its reach it fades
// to nothing.

interface Call {
  level: number;
  near: number;
  reach: number;
}

export const CALLS = {
  bleat: { level: 2, near: 14, reach: CONFIG.goat.earshot },
  fright: { level: 2.2, near: 14, reach: CONFIG.goat.earshot },

  // The monster growls when it comes to look, and much louder when it begins a chase.
  growl: { level: 2, near: 12, reach: 60 },
  attack: { level: 4.5, near: 18, reach: 120 },
} satisfies Record<string, Call>;

export type CallName = keyof typeof CALLS;

// How much of a sound is lost behind the shepherd, from 0 to 1. Turning on the spot shows where a
// call comes from.
function behindness(turn: number, away: number): number {
  return (0.5 - 0.5 * Math.cos(turn)) * smoothstep(1, 4, away);
}

export function callLevel(name: CallName, amount: number, away: number, turn: number): number {
  const { level, near, reach } = CALLS[name];
  const distant = (near / (near + away)) * (1 - smoothstep(reach * 0.8, reach, away));
  return level * amount * distant * lerp(1, 0.6, behindness(turn, away));
}

// How dull a call sounds, as the highest frequency that is left. Distance and the back of the head
// both take some.
export function callTone(name: CallName, away: number, turn: number): number {
  const share = clamp(away / CALLS[name].reach, 0, 1);
  return lerp(12000, 2600, Math.sqrt(share)) * lerp(1, 0.55, behindness(turn, away));
}

// SURROUNDINGS
// The wind is almost silent between gusts. Wind and insects both dip for a moment when a goat calls
// or the monster growls.

const DIP = 0.5;

export function windLevel(gust: number, dip: number): number {
  return (0.06 + 0.19 * gust) * (1 - DIP * dip);
}

// Insects go silent when the monster is near. The hush is how near it is, from 0 to 1.
export function insectLevel(hush: number, dip: number): number {
  return 0.14 * (1 - hush) ** 2 * (1 - DIP * dip);
}

// The shepherd only breathes audibly while hiding with the monster near, and more quietly than an
// ordinary gust. The dread is how frightening the moment is, from 0 to 1.
export function breathLevel(dread: number): number {
  return 0.05 * smoothstep(0.15, 0.9, dread);
}
