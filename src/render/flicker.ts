// THE FLICKER OF THE FLASHLIGHT
// Two things make the light unsteady. A weak battery dims it and lets it sag and struggle back, more and more often until it
// is empty. And as long as the light is aimed at the monster, it fails like a bad contact and leaves the shepherd in the dark
// again and again. Both are only in the picture. A lit goat stays lit, the battery drains as before, and the monster sees the
// same.

import { CONFIG } from '../config.ts';
import { angleDelta, approach, DEG, distance, headingOf, lerp, smoothstep } from '../sim/maths.ts';
import { Rng } from '../sim/rng.ts';
import type { Simulation } from '../sim/simulation.ts';

// SAFE FOR THE EYES
// Light that flashes more than three times in a second can cause seizures. With this many seconds from the start of one dip
// to the start of the next, whatever causes them, no second ever holds more than three.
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
// How fast the light gets steady again when it no longer points at the monster, as a share per second.
const RECOVERS = 3;

// THE WEAK BATTERY
// Each pair is for a battery that has just become weak, and for one that is almost empty. The light is weaker for this many
// seconds, loses this share of its strength, and then holds for about this many seconds. It never goes out completely, so it
// cannot be mistaken for the monster.
const SAG_SECONDS = [0.3, 0.5] as const;
const SAG_DEPTH = [0.65, 0.93] as const;
const SAG_PAUSE = [1.8, 0.1] as const;
// What is left of the light just before the battery is empty.
const DIMMEST = 0.42;
// Moonlight falls on the same ground, so a weaker flashlight alone would hardly show. The shepherd also sees less, by these
// shares of what the light has lost, first in a sag and then all the time.
const SAG_BLINDS = 0.9;
const DIM_BLINDS = 0.45;

// With reduced motion, a weak battery only dims the light. At the monster, the light slowly sinks to about this share and
// stays there, moving by the second number.
const GENTLE = 0.2;
const GENTLE_SWAY = 0.08;
// How fast it sinks, as a share per second.
const SINKS = 1.2;

export class Flicker {
  // How far the monster has put the light out right now, from 0 to 1. A weak battery does not count.
  out = 0;
  // How little the shepherd sees where the light should be, from 0 to 1, whatever the reason.
  dark = 0;
  private readonly rng = new Rng(77);
  // How far the light has sunk with reduced motion, from 0 to 1.
  private sunk = 0;
  private aimed = false;
  private first = false;
  // Seconds since the last dip began, until the next one may begin, and how long this one lasts.
  private since = 99;
  private until = 0;
  private length = 0;
  // How much light this dip takes when the battery causes it, and 0 when the monster does.
  private sag = 0;
  private strength = 1;

  // How much of its light the flashlight gives right now, from 0 to 1. Gentle is for players who asked for reduced motion.
  update(sim: Simulation, time: number, dt: number, gentle: boolean): number {
    const { monster, player } = sim;
    const playing = sim.status === 'playing';
    const aimed = playing && pointsAtMonster(sim);
    if (aimed && !this.aimed) {
      this.first = true;
      this.until = 0;
    }
    this.aimed = aimed;
    const dim = sim.rules.battery ? batteryLight(player.battery) : 1;
    // The mauling has a dying light of its own.
    if (!playing) this.reset();
    if (gentle) {
      this.sunk = approach(this.sunk, aimed ? 1 : 0, dt * SINKS);
      this.out = this.sunk * (1 - GENTLE + GENTLE_SWAY * Math.sin(time * 1.4));
      this.dark = Math.max(this.out, (1 - dim) * DIM_BLINDS);
      return dim * (1 - this.out);
    }
    this.since += dt;
    this.until -= dt;
    if (!aimed) this.strength = approach(this.strength, 1, dt * RECOVERS);
    if (this.until <= 0 && this.since >= LEAST_GAP) {
      const weak = sim.rules.battery && player.lightOn ? 1 - player.battery / CONFIG.battery.flickerBelow : 0;
      if (aimed) this.fail(1 - smoothstep(CLOSE, FAR, distance(monster.x, monster.z, player.x, player.z)));
      else if (playing && weak > 0) this.sink(weak);
    }
    const left = this.left();
    this.out = this.sag > 0 ? 0 : 1 - this.strength * left;
    const sunk = this.sag > 0 ? (1 - left) * SAG_BLINDS : 0;
    this.dark = Math.max(this.out, 1 - (1 - sunk) * (1 - (1 - dim) * DIM_BLINDS));
    return dim * this.strength * left;
  }

  private reset(): void {
    this.sunk = 0;
    this.length = 0;
    this.strength = 1;
  }

  // The share of the light that is left in this dip. The bad contact cuts it off at once. A sag is softer, and the light
  // struggles to come back.
  private left(): number {
    const at = this.since / this.length;
    if (this.since >= this.length) return 1;
    if (this.sag > 0) return 1 - this.sag * smoothstep(0, 0.14, at) * (1 - smoothstep(0.5, 1, at));
    return smoothstep(0.75, 1, at);
  }

  private fail(closeness: number): void {
    const { rng } = this;
    const kind = rng.chance(LONG_CHANCE) ? LONG : STUTTER;
    this.begin(this.first ? FIRST : rng.range(kind.from, kind.to), rng.range(LIGHT_FROM, LIGHT_TO) + rng.range(0, FAR_MORE) * (1 - closeness));
    this.sag = 0;
    this.strength = rng.range(WEAKEST, 1);
    this.first = false;
  }

  private sink(weak: number): void {
    const { rng } = this;
    this.begin(lerp(...SAG_SECONDS, weak) * rng.range(0.7, 1.3), lerp(...SAG_PAUSE, weak) * rng.range(0.5, 1.4));
    this.sag = lerp(...SAG_DEPTH, weak) * rng.range(0.9, 1.02);
  }

  private begin(length: number, pause: number): void {
    this.since = 0;
    this.length = length;
    this.until = Math.max(LEAST_GAP, length + pause);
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

// A tired battery dims the light.
export function batteryLight(battery: number): number {
  return lerp(DIMMEST, 1, smoothstep(0, CONFIG.battery.dimBelow, battery));
}
