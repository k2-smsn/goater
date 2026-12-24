// THE WIND
// The night is mostly still, with slow gusts that rise and fade away. The grass and the sound of
// the wind both read the same gust, so what is heard fits what is seen.

import { lerp, smoothstep } from './sim/maths.ts';
import { mixSeed, Rng } from './sim/rng.ts';

// Time is cut into equal stretches with at most one gust in each.
const STRETCH = 17;
const CHANCE = 0.85;

// How strong the wind blows at a time in seconds, from 0 to 1. The same time always gives the same
// strength.
export function gustAt(time: number): number {
  const stretch = Math.floor(time / STRETCH);
  const rng = new Rng(mixSeed(stretch, 77));
  if (!rng.chance(CHANCE)) return 0;

  const strength = lerp(0.45, 1, rng.next());
  const rise = rng.range(2, 3.2);
  const fade = rng.range(3.5, 5.5);
  const start = rng.range(0, STRETCH - rise - fade);
  const at = time - stretch * STRETCH - start;

  return strength * smoothstep(0, rise, at) * (1 - smoothstep(rise, rise + fade, at));
}
