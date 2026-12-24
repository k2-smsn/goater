// THE FLICKER OF THE FLASHLIGHT
// Two things make the light unsteady. A weak battery dims it and lets it waver without a pause. And as long as the light is
// aimed at the monster, it fails like a bad contact and leaves the shepherd in the dark again and again. Both are only in
// the picture. A lit goat stays lit, the battery drains as before, and the monster sees the same.

import { CONFIG } from '../config.ts';
import { angleDelta, approach, DEG, distance, headingOf, lerp, smoothstep } from '../sim/maths.ts';
import { Rng } from '../sim/rng.ts';
import type { Simulation } from '../sim/simulation.ts';

// SAFE FOR THE EYES
// Light that flashes more than three times in a second can cause seizures. With this many seconds from the start of one
// failure to the start of the next, no second ever holds more than three.
const LEAST_GAP = 0.4;

// THE BAD CONTACT
// It stutters a few times and then stays away for longer, again and again. These are the seconds the light is gone, for a
// stutter and for a long failure. The first one is always long, so it is clear at once that something is wrong.
const STUTTER = { from: 0.16, to: 0.26 };
const LONG = { from: 0.42, to: 0.7 };
const FIRST = 0.5;
const LONG_CHANCE = 0.35;
// How long the light stays on in between, in seconds. When the monster is far away, up to the last number is added.
const LIGHT_FROM = 0.14;
const LIGHT_TO = 0.26;
const FAR_MORE = 0.25;
// The light comes back with a different strength every time, and this is the weakest one.
const WEAKEST = 0.65;
// The pauses are shortest when the monster is this close, and longest from the second distance on, in metres.
const CLOSE = 5;
const FAR = 18;
// The light also fails at a monster that it does not reach, as long as the shepherd can see the eyes it is aimed at. That
// ends a little outside the screen for red eyes. White ones are too faint to be noticed before that.
const SEEN_RED = 20;
const SEEN_WHITE = 14;
// How fast the waver of a weak battery makes room for it, and how fast the light gets steady again when it no longer points
// at the monster, as a share per second.
const SETS_IN = 30;
const RECOVERS = 3;

// With reduced motion, the light slowly sinks to about this share instead and stays there, moving by the second number.
const GENTLE = 0.2;
const GENTLE_SWAY = 0.08;
// How fast it sinks, as a share per second.
const SINKS = 1.2;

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
    const aimed = sim.status === 'playing' && pointsAtMonster(sim);
    if (aimed && !this.aimed) {
      this.first = true;
      this.until = 0;
    }
    this.aimed = aimed;
    this.level = approach(this.level, aimed ? 1 : 0, dt * (gentle ? SINKS : aimed ? SETS_IN : RECOVERS));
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
    const kind = rng.chance(LONG_CHANCE) ? LONG : STUTTER;
    this.since = 0;
    this.length = this.first ? FIRST : rng.range(kind.from, kind.to);
    this.strength = rng.range(WEAKEST, 1);
    this.until = Math.max(LEAST_GAP, this.length + rng.range(LIGHT_FROM, LIGHT_TO) + rng.range(0, FAR_MORE) * (1 - closeness));
    this.first = false;
  }
}

// Whether the flashlight points at a monster whose eyes can be seen. A light that fails at a goat would give the mimic away.
export function pointsAtMonster(sim: Simulation): boolean {
  const { monster, player, field } = sim;
  if (!player.lightOn || monster.state === 'mimic') return false;
  const away = distance(player.x, player.z, monster.x, monster.z);
  if (away > (monster.hunts ? SEEN_RED : SEEN_WHITE)) return false;
  const half = CONFIG.light.halfAngle * DEG + Math.atan2(CONFIG.monster.radius, Math.max(away, 0.1));
  const turn = angleDelta(player.facing, headingOf(monster.x - player.x, monster.z - player.z));
  return Math.abs(turn) <= half && field.lightBetween(player.x, player.z, monster.x, monster.z) > 0;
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
