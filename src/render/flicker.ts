// THE FLICKER OF THE FLASHLIGHT
// Two things make the light unsteady. A weak battery dims it and lets it waver without a pause. A monster that attacks makes
// it fail like a bad contact. The light almost goes out with the roar, and then keeps failing with calm in between. Both are
// only in the picture. A lit goat stays lit, the battery drains as before, and the monster sees the same.

import { CONFIG } from '../config.ts';
import { approach, distance, lerp, smoothstep } from '../sim/maths.ts';
import { Rng } from '../sim/rng.ts';
import type { Simulation } from '../sim/simulation.ts';

// SAFE FOR THE EYES
// Light that flashes more than three times in a second can cause seizures. With this many seconds from the start of one dip
// to the start of the next, no second ever holds more than three.
const LEAST_GAP = 0.4;
// How long a dip lasts, in seconds. Shorter ones are over before anybody notices them.
const SHORTEST_DIP = 0.13;
const LONGEST_DIP = 0.26;
// The first dip of an attack is longer and as deep as can be from any distance, because many players switch the light off
// right after the roar and see no other one.
const FIRST_DIP = 0.34;
// The light stays on for at least this long between two dips.
const LEAST_LIGHT = 0.12;

// THE BAD CONTACT
// It is worst when the monster is this close, and weakest from the second distance on, in metres. The share is what is left
// of it there.
const CLOSE = 4;
const FAR = 26;
const FAR_SHARE = 0.75;
// How much of the light a dip takes when the monster is close.
const DEEPEST = 1;
const SHALLOWEST = 0.85;
// Dips come in small groups. This is the chance that another one follows at once, and how long the calm lasts otherwise.
const ANOTHER = 0.65;
const CALM_FROM = 0.5;
const CALM_TO = 1.1;
// How fast it sets in and calms down, as a share per second.
const SETS_IN = 40;
const CALMS_DOWN = 1.1;

// With reduced motion, the light only sinks slowly to about this share, and moves around it by the second number.
const GENTLE = 0.72;
const GENTLE_SWAY = 0.06;

export class Flicker {
  private readonly rng = new Rng(77);
  // How much of the bad contact shows, from 0 to 1.
  private level = 0;
  private attacked = false;
  // Whether the next dip is the first one of an attack.
  private first = false;
  private sinceDip = 99;
  private untilDip = 0;
  private length = 0;
  private depth = 0;

  // How much of its light the flashlight gives right now, from 0 to 1. Gentle is for players who asked for reduced motion.
  update(sim: Simulation, time: number, dt: number, gentle: boolean): number {
    const { monster, player, status } = sim;
    const attacks = status === 'playing' && monster.state === 'chase';
    // The mauling has a dying light of its own.
    if (status !== 'playing') this.level = 0;
    if (attacks !== this.attacked) this.first = attacks;
    this.attacked = attacks;
    const speed = attacks && !gentle ? SETS_IN : CALMS_DOWN;
    this.level = approach(this.level, attacks ? 1 : 0, dt * speed);
    const strength = this.level * lerp(1, FAR_SHARE, smoothstep(CLOSE, FAR, distance(monster.x, monster.z, player.x, player.z)));
    const contact = gentle ? sinkGently(strength, time) : this.fail(strength, dt);
    return contact * (sim.rules.battery ? batteryLight(player.battery, time, 1 - this.level) : 1);
  }

  private fail(strength: number, dt: number): number {
    this.sinceDip += dt;
    this.untilDip -= dt;
    // The first dip comes with the roar.
    if (strength <= 0 || this.first) this.untilDip = 0;
    if (strength <= 0) return 1;
    if (this.untilDip <= 0 && this.sinceDip >= LEAST_GAP) this.startDip(strength);
    if (this.sinceDip >= this.length) return 1;
    // It goes out at once, and comes back a little slower.
    const at = this.sinceDip / this.length;
    return 1 - this.depth * (1 - smoothstep(0.65, 1, at));
  }

  // Close to the monster, the pauses are shorter as well.
  private startDip(strength: number): void {
    const { rng } = this;
    this.sinceDip = 0;
    this.length = this.first ? FIRST_DIP : rng.range(SHORTEST_DIP, LONGEST_DIP);
    this.depth = this.first ? DEEPEST : rng.range(SHALLOWEST, DEEPEST) * strength;
    const calm = rng.chance(ANOTHER * strength) ? LEAST_GAP + rng.range(0, 0.12) : rng.range(CALM_FROM, CALM_TO) * lerp(1.6, 1, strength);
    this.untilDip = Math.max(calm, this.length + LEAST_LIGHT);
    this.first = false;
  }
}

function sinkGently(strength: number, time: number): number {
  return 1 - strength * (1 - GENTLE + GENTLE_SWAY * Math.sin(time * 1.4));
}

// A tired battery dims the beam first and makes it waver near the end. The share says how much of the wavering shows. In a
// chase it stops, so the dips of both never add up, and the player can tell one from the other.
export function batteryLight(battery: number, time: number, share = 1): number {
  const b = CONFIG.battery;
  const dim = lerp(0.42, 1, smoothstep(0, b.dimBelow, battery));
  const weak = (1 - smoothstep(0, b.flickerBelow, battery)) * share;
  const wavers = Math.sin(time * 31) * Math.sin(time * 17.3) * Math.sin(time * 7.1);
  return dim * (1 - weak * smoothstep(0.1, 0.5, wavers) * 0.8);
}
