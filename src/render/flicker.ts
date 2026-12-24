// THE FLICKER OF THE FLASHLIGHT
// Two things make the light unsteady. A weak battery dims it and lets it waver without a pause. And as long as the light is
// aimed at the monster, it fails like a bad contact and leaves the shepherd in the dark again and again. Both are only in
// the picture. A lit goat stays lit, the battery drains as before, and the monster sees the same.

import { CONFIG } from '../config.ts';
import { approach, distance, lerp, smoothstep } from '../sim/maths.ts';
import { Rng } from '../sim/rng.ts';
import type { Simulation } from '../sim/simulation.ts';

// SAFE FOR THE EYES
// Light that flashes more than three times in a second can cause seizures. With this many seconds from the start of one
// failure to the start of the next, no second ever holds more than three.
const LEAST_GAP = 0.4;

// THE BAD CONTACT
// How long the light is gone, in seconds. Anything much shorter is over before the player notices it. The first time is
// always long, so it is clear at once that the light does not like what it shows.
const SHORTEST = 0.16;
const LONGEST = 0.42;
const FIRST = 0.36;
// The light stays on for at least this long in between.
const LEAST_LIGHT = 0.12;
// It fails in groups. This is the chance that the next failure follows at once, and how long it takes otherwise.
const ANOTHER = 0.75;
const LATER_FROM = 0.5;
const LATER_TO = 0.8;
// The light comes back with a different strength every time, and this is the weakest one.
const WEAKEST = 0.55;
// The failures follow each other faster when the monster is this close, and slowest from the second distance on, in metres.
const CLOSE = 3;
const FAR = 12;
// How fast the light gets steady again when it no longer shines on the monster, as a share per second.
const RECOVERS = 3;

// With reduced motion, the light only sinks slowly to about this share, and moves around it by the second number.
const GENTLE = 0.6;
const GENTLE_SWAY = 0.06;

export class Flicker {
  // How far the light has failed right now, from 0 to 1. A weak battery does not count.
  out = 0;
  private readonly rng = new Rng(77);
  // How much the monster in the light changes, from 0 to 1.
  private level = 0;
  private aimed = false;
  private first = false;
  private since = 99;
  private until = 0;
  private length = 0;
  private strength = 1;

  // How much of its light the flashlight gives right now, from 0 to 1. Gentle is for players who asked for reduced motion.
  update(sim: Simulation, time: number, dt: number, gentle: boolean): number {
    const { monster, player } = sim;
    // The mauling has a dying light of its own.
    if (sim.status !== 'playing') this.reset();
    // A light that fails at a goat would give the mimic away.
    const aimed = sim.status === 'playing' && player.lightOn && monster.lit && monster.state !== 'mimic';
    if (aimed && !this.aimed) {
      this.first = true;
      this.until = 0;
    }
    this.aimed = aimed;
    this.level = approach(this.level, aimed ? 1 : 0, dt * RECOVERS * (aimed && !gentle ? 10 : 1));
    const closeness = 1 - smoothstep(CLOSE, FAR, distance(monster.x, monster.z, player.x, player.z));
    const contact = gentle ? sinkGently(this.level, time) : this.fail(closeness, dt);
    this.out = 1 - contact;
    return contact * (sim.rules.battery ? batteryLight(player.battery, time, 1 - this.level) : 1);
  }

  private reset(): void {
    this.level = 0;
    this.length = 0;
    this.strength = 1;
  }

  private fail(closeness: number, dt: number): number {
    this.since += dt;
    this.until -= dt;
    if (!this.aimed) this.strength = approach(this.strength, 1, dt * RECOVERS);
    else if (this.until <= 0 && this.since >= LEAST_GAP) this.start(closeness);
    if (this.since >= this.length) return this.strength;
    // It goes out at once, and comes back a little slower.
    return this.strength * smoothstep(0.75, 1, this.since / this.length);
  }

  private start(closeness: number): void {
    const { rng } = this;
    this.since = 0;
    this.length = this.first ? FIRST : rng.range(SHORTEST, LONGEST);
    this.strength = rng.range(WEAKEST, 1);
    const later = rng.range(LATER_FROM, LATER_TO) * lerp(1.25, 1, closeness);
    const next = rng.chance(ANOTHER * lerp(0.7, 1, closeness)) ? LEAST_GAP : later;
    this.until = Math.max(next, this.length + LEAST_LIGHT + rng.range(0, 0.1));
    this.first = false;
  }
}

function sinkGently(level: number, time: number): number {
  return 1 - level * (1 - GENTLE + GENTLE_SWAY * Math.sin(time * 1.4));
}

// A tired battery dims the beam first and makes it waver near the end. The share says how much of the wavering shows. With
// the monster in the light it stops, so the two never add up, and the player can tell one from the other.
export function batteryLight(battery: number, time: number, share = 1): number {
  const b = CONFIG.battery;
  const dim = lerp(0.42, 1, smoothstep(0, b.dimBelow, battery));
  const weak = (1 - smoothstep(0, b.flickerBelow, battery)) * share;
  const wavers = Math.sin(time * 31) * Math.sin(time * 17.3) * Math.sin(time * 7.1);
  return dim * (1 - weak * smoothstep(0.1, 0.5, wavers) * 0.8);
}
