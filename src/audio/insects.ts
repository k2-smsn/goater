// THE INSECTS
// Lets the crickets sing in turns, and a tokay gecko call once in a while. How loud all of them are
// together is decided by the soundscape.

import type { Rng } from '../sim/rng.ts';
import { Chorus, CRICKETS } from './chorus.ts';
import type { Mixer } from './mixer.ts';

// The seconds between two calls of the gecko, and before the first one.
const GECKO_EVERY = [60, 150] as const;
const GECKO_FIRST = 10;
const GECKO_LEVEL = 1.3;

// The gecko waits while the monster is nearer than this, so its call never sounds like a warning.
const GECKO_HUSH = 0.05;

export class Insects {
  private readonly mixer: Mixer;
  private readonly rng: Rng;
  private readonly chorus: Chorus | null;
  private untilGecko = GECKO_FIRST;

  // The mixer has to be ready, because the crickets need to know how long their phrases are.
  constructor(mixer: Mixer, rng: Rng) {
    this.mixer = mixer;
    this.rng = rng;
    this.chorus = createChorus(mixer, rng);
  }

  // The hush is how near the monster is, from 0 to 1.
  update(dt: number, hush: number, geckoAllowed: boolean): void {
    this.singCrickets(dt);
    if (geckoAllowed && hush <= GECKO_HUSH) this.callGecko(dt);
  }

  private singCrickets(dt: number): void {
    const next = this.chorus?.update(dt) ?? null;
    if (next === null) return;

    const { name, pan, rate, level } = CRICKETS[next.cricket]!;
    this.mixer.playInsect(this.mixer.bank.versions(name)[next.phrase]!, level, pan, rate);
  }

  private callGecko(dt: number): void {
    this.untilGecko -= dt;
    if (this.untilGecko > 0) return;

    this.untilGecko = this.rng.range(...GECKO_EVERY);

    const call = this.mixer.bank.versions('gecko')[0];
    if (call === undefined) return;

    this.mixer.playInsect(call, GECKO_LEVEL, this.rng.range(-0.8, 0.8), 1);
  }
}

// Without all of the recordings there are no crickets.
function createChorus({ bank }: Mixer, rng: Rng): Chorus | null {
  const lengths = CRICKETS.map(({ name, rate }) =>
    bank.versions(name).map((phrase) => phrase.duration / rate),
  );

  return lengths.every((phrases) => phrases.length > 0) ? new Chorus(rng, lengths) : null;
}
