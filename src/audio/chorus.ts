// THE CRICKETS
// Three crickets take turns. One sings a phrase, all of them rest for a moment, and then another
// one answers. The rests stay short, because a longer silence is how the field warns that the
// monster is near.

import type { Rng } from '../sim/rng.ts';

// Each cricket has its own place from left to right, its own pitch, and its own distance.
export const CRICKETS = [
  { name: 'cricket1', pan: -0.7, rate: 0.94, level: 1 },
  { name: 'cricket2', pan: 0.6, rate: 1, level: 0.8 },
  { name: 'cricket3', pan: 0.15, rate: 0.86, level: 0.5 },
] as const;

export const LONGEST_REST = 1.6;
const SHORTEST_REST = 0.5;

export interface Phrase {
  cricket: number;
  phrase: number;
}

export class Chorus {
  private readonly rng: Rng;

  // How long each phrase of each cricket lasts, in seconds.
  private readonly lengths: readonly (readonly number[])[];
  private wait = 0;
  private last = -1;

  constructor(rng: Rng, lengths: readonly (readonly number[])[]) {
    this.rng = rng;
    this.lengths = lengths;
  }

  // Returns the phrase that starts now, or null while a cricket sings or all of them rest.
  update(dt: number): Phrase | null {
    this.wait -= dt;
    if (this.wait > 0) return null;

    // A step of one or two places never lands on the cricket that has just sung.
    const cricket =
      this.last < 0 ? 0 : (this.last + 1 + this.rng.int(CRICKETS.length - 1)) % CRICKETS.length;
    const phrase = this.rng.int(this.lengths[cricket]!.length);

    this.last = cricket;
    this.wait = this.lengths[cricket]![phrase]! + this.rng.range(SHORTEST_REST, LONGEST_REST);

    return { cricket, phrase };
  }
}
