// GOATS AND HERDS
// Every goat belongs to a herd, and a lone goat is a herd of one. The light bar belongs to the
// herd, so a herd always wakes, walks and freezes together. Awake goats follow the middle of the
// flashlight, so the player can lead them to each other. Joining is never undone.

import { CONFIG } from '../config.ts';
import { MUD } from './field.ts';
import {
  angleDelta,
  clamp,
  DEG,
  distance,
  headingOf,
  lerp,
  smoothstep,
  turnTowards,
} from './maths.ts';
import type { Simulation } from './simulation.ts';
import type { Spot } from './types.ts';

export type HerdState = 'frozen' | 'waking' | 'walking' | 'lost' | 'bolting' | 'home';

export interface Goat {
  id: number;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  heading: number;
  prevHeading: number;
  speed: number;
  walked: number;
  sinceStep: number;
  lit: boolean;
  home: boolean;

  // Whether it has seen the lantern and is on its way into the barn. It stays awake for as long as
  // that.
  homing: boolean;
  bleatsLeft: number;
  bleatIn: number;
}

// Where a goat wants to go, and how much of its speed it uses for that, from 0 to 1.
interface Wish {
  heading: number;
  haste: number;
}

const way = { x: 0, z: 0 };

// Goats are pushed apart when they are closer than this, measured from middle to middle. Their
// places in the light are a little further apart, so nobody pushes there.
const ELBOW_ROOM = 1.15;
const PLACES_APART = 1.25;

// This close to its place, a goat waits behind one that stands in the way.
const QUEUE = 1.5;

// A goat only slows down this close before the middle of the light, so it stays on it while the
// light moves.
const LAST_STEP = 0.4;

// How fast a goat gives way, in metres per second, and how much room it leaves the shepherd.
const GIVES_WAY = 1.6;
const GIVES_SHEPHERD_WAY = 4;
const SHEPHERD_ROOM = 0.8;

// Metres per second a goat can gain or lose in a second, and how much faster it turns in panic.
const CHANGES_SPEED = 9;
const PANIC_TURNS = 3;

// Metres between two steps that can be heard.
const STEP_LENGTH = 0.55;

// How a goat looks for a way out: how many ways it tries, how far they may be from straight away in
// degrees, and how many metres ahead it looks.
const ESCAPE = { tries: 6, spread: 65, reach: 14 };

export class Herd {
  goats: Goat[];
  bar = 0;
  state: HerdState = 'frozen';
  awake = false;

  private sinceLit = Infinity;

  // How well the light worked when it last fell on the herd, from 0 to 1.
  private light = 1;
  private boltLeft = 0;
  private boltHeading = 0;
  private boltCooldown = 0;

  // Where each goat stands in the light. It is empty while the flashlight is off.
  private readonly places = new Map<Goat, Spot>();

  constructor(goat: Goat) {
    this.goats = [goat];
  }

  get lit(): boolean {
    return this.sinceLit < CONFIG.goat.litGrace;
  }

  // Finds out which goats the beam is on. The best lit one counts for the whole herd. This runs
  // less often than the rest because it traces lines of sight.
  checkLight(sim: Simulation): void {
    let strongest = 0;
    for (const goat of this.goats) {
      const beam = goat.home ? 0 : sim.beamOn(goat.x, goat.z, CONFIG.goat.radius);
      goat.lit = beam > 0;

      const byLantern = this.awake && !goat.home && goat.homing;
      strongest = Math.max(strongest, byLantern ? 1 : beam);
    }

    if (strongest === 0) return;

    this.sinceLit = 0;
    this.light = strongest;
  }

  update(sim: Simulation, dt: number): void {
    for (const goat of this.goats) {
      rememberPlace(goat);
      if (goat.home) settle(sim, goat, dt);
    }

    if (this.state === 'home') return;

    this.sinceLit += dt;
    this.boltCooldown -= dt;
    this.updateBar(sim, dt);

    if (this.awake) {
      this.meetOthers(sim);
      this.walk(sim, dt);
    }

    this.state = this.currentState();
    for (const goat of this.goats) this.call(sim, goat, dt);
    if (this.goats.every((goat) => goat.home)) this.state = 'home';
  }

  private currentState(): HerdState {
    if (this.boltLeft > 0) return 'bolting';
    if (!this.awake) return this.lit ? 'waking' : 'frozen';
    return this.lit ? 'walking' : 'lost';
  }

  // THE LIGHT BAR

  private updateBar(sim: Simulation, dt: number): void {
    const change = this.lit
      ? (dt * this.light) / CONFIG.goat.fillSeconds
      : -dt / CONFIG.goat.drainSeconds;

    this.bar = clamp(this.bar + change, 0, 1);
    if (!this.awake && this.bar >= 1) this.wake(sim);
    else if (this.awake && this.bar <= 0) this.freeze(sim);
  }

  private wake(sim: Simulation): void {
    this.awake = true;

    const lead = this.goats[0]!;
    sim.emit('wake', lead.x, lead.z, 1);

    const friends = sim.herds.filter((other) => other !== this && this.isBeside(other));
    for (const other of friends) this.absorb(sim, other);
  }

  // Two awake herds become one when they meet. A frozen goat only joins when the light has woken
  // it.
  private meetOthers(sim: Simulation): void {
    if (this.boltLeft > 0) return;

    const met = sim.herds.filter(
      (other) => other !== this && other.awake && other.boltLeft <= 0 && this.isBeside(other),
    );

    for (const other of met) this.absorb(sim, other);
  }

  private freeze(sim: Simulation): void {
    this.awake = false;
    this.boltLeft = 0;

    const lead = this.goats[0]!;
    sim.emit('freeze', lead.x, lead.z, 1);
  }

  private absorb(sim: Simulation, other: Herd): void {
    this.goats.push(...other.goats);
    this.bar = 1;
    sim.removeHerd(other);

    const lead = this.goats[0]!;
    sim.emit('join', lead.x, lead.z, 1);
  }

  private isBeside(other: Herd): boolean {
    if (other.state === 'home') return false;
    return this.goats.some(
      (a) => !a.home && other.goats.some((b) => !b.home && nearby(a, b, CONFIG.goat.joinRadius)),
    );
  }

  // WALKING

  private walk(sim: Simulation, dt: number): void {
    if (this.boltLeft > 0) this.boltLeft -= dt;
    this.shareLight(sim);
    for (const goat of this.goats) {
      if (!goat.home) this.walkGoat(sim, goat, dt);
    }
  }

  // A lone goat stands on the middle of the light. More of them stand in a ring around it, so the
  // herd is over the middle.
  private shareLight(sim: Simulation): void {
    this.places.clear();
    const { lightMiddle, player } = sim;
    if (lightMiddle === null) return;

    const goats = this.goats.filter((goat) => !goat.home && !goat.homing);
    const ring = goats.length > 1 ? PLACES_APART / (2 * Math.sin(Math.PI / goats.length)) : 0;

    const places = goats.map((_, i) => {
      const turn = player.facing + Math.PI * (0.5 + (2 * i) / goats.length);
      const place = {
        x: lightMiddle.x + Math.sin(turn) * ring,
        z: lightMiddle.z + Math.cos(turn) * ring,
      };

      sim.field.resolve(place, CONFIG.goat.radius);
      return place;
    });

    untangle(goats, places);
    goats.forEach((goat, i) => {
      this.places.set(goat, places[i]!);
    });
  }

  private walkGoat(sim: Simulation, goat: Goat, dt: number): void {
    const g = CONFIG.goat;
    goat.homing =
      sim.baseDistance(goat.x, goat.z) <
      (goat.homing ? CONFIG.base.goatGivesUp : CONFIG.base.goatLight);

    const wish = this.wish(sim, goat);
    const wanted = wish === null ? 0 : this.wantedSpeed(sim, goat, wish);
    const turn = g.turnSpeed * (this.boltLeft > 0 ? PANIC_TURNS : 1);

    if (wish !== null) goat.heading = turnTowards(goat.heading, wish.heading, turn * DEG * dt);

    goat.speed += clamp(wanted - goat.speed, -CHANGES_SPEED * dt, CHANGES_SPEED * dt);
    goat.x += Math.sin(goat.heading) * goat.speed * dt;
    goat.z += Math.cos(goat.heading) * goat.speed * dt;

    this.keepApart(sim, goat, dt);
    sim.field.resolve(goat, g.radius);
    this.countSteps(sim, goat);
    if (sim.isInPen(goat.x, goat.z)) this.arrive(sim, goat);
  }

  // Without any light a goat stands still, until its bar is empty and it freezes.
  private wish(sim: Simulation, goat: Goat): Wish | null {
    if (this.boltLeft > 0) return { heading: this.boltHeading, haste: 1 };
    if (goat.homing) return this.intoBarn(sim, goat);

    const place = this.places.get(goat);
    return place === undefined ? null : this.towards(sim, goat, place);
  }

  // The gate of the barn is narrow, so a goat finds it by itself once it is in the light of the
  // lantern.
  private intoBarn(sim: Simulation, goat: Goat): Wish | null {
    if (!sim.layout.home.direction(goat.x, goat.z, way)) return null;
    return { heading: headingOf(way.x, way.z), haste: 1 };
  }

  // Goes round what is in the way, slows down over the last part, and stops at the place, or behind
  // a goat that already stands there.
  private towards(sim: Simulation, goat: Goat, place: Spot): Wish | null {
    const gap = CONFIG.goat.middleGap;
    const away = distance(goat.x, goat.z, place.x, place.z);
    if (away <= gap || (away < gap + QUEUE && isBehindOther(sim, goat, place, away))) return null;

    const straight = headingOf(place.x - goat.x, place.z - goat.z);
    const heading = sim.field.openHeading(goat.x, goat.z, straight, away, CONFIG.goat.radius);

    return { heading, haste: smoothstep(gap, gap + LAST_STEP, away) };
  }

  private wantedSpeed(sim: Simulation, goat: Goat, { heading, haste }: Wish): number {
    const g = CONFIG.goat;
    if (this.boltLeft > 0) return g.boltSpeed;

    const facing = Math.max(0.25, Math.cos(angleDelta(goat.heading, heading)));
    const mud = sim.field.terrainAt(goat.x, goat.z) === MUD ? g.mudFactor : 1;

    return lerp(g.slowSpeed, g.fullSpeed, this.bar) * facing * mud * haste;
  }

  private keepApart(sim: Simulation, goat: Goat, dt: number): void {
    for (const other of sim.goats) {
      if (other === goat || other.home) continue;
      pushFrom(goat, other.x, other.z, ELBOW_ROOM, dt * GIVES_WAY);
    }

    pushFrom(goat, sim.player.x, sim.player.z, SHEPHERD_ROOM, dt * GIVES_SHEPHERD_WAY);
  }

  private countSteps(sim: Simulation, goat: Goat): void {
    const moved = Math.hypot(goat.x - goat.prevX, goat.z - goat.prevZ);
    goat.walked += moved;
    goat.sinceStep += moved;
    if (goat.sinceStep < STEP_LENGTH) return;

    goat.sinceStep = 0;
    sim.emit('goatStep', goat.x, goat.z, clamp(goat.speed / CONFIG.goat.boltSpeed, 0.2, 1));
  }

  private arrive(sim: Simulation, goat: Goat): void {
    goat.home = true;
    goat.lit = false;
    goat.speed = 0;
    sim.emit('goatHome', goat.x, goat.z, 1);
  }

  // PANIC
  // Only an awake herd bolts. A frozen goat is too paralysed to run, even from the monster.
  scare(sim: Simulation, fromX: number, fromZ: number): void {
    const g = CONFIG.goat;
    if (!this.awake || this.boltLeft > 0 || this.boltCooldown > 0) return;

    const near = this.goats.find(
      (goat) => !goat.home && distance(goat.x, goat.z, fromX, fromZ) < g.boltRadius,
    );
    if (near === undefined) return;

    this.boltLeft = sim.rng.range(g.boltSecondsMin, g.boltSecondsMax);
    this.boltHeading = this.escapeHeading(sim, near, fromX, fromZ);
    this.boltCooldown = g.boltCooldown;
    this.bar = Math.min(this.bar, g.boltBarLeft);
    this.sinceLit = Infinity;
    sim.emit('bolt', near.x, near.z, 1);
  }

  // Tries a few directions away from the danger and takes the one with the most open ground.
  private escapeHeading(sim: Simulation, goat: Goat, fromX: number, fromZ: number): number {
    const away = headingOf(goat.x - fromX, goat.z - fromZ);
    let best = away;
    let bestRoom = -1;

    for (let i = 0; i < ESCAPE.tries; i++) {
      const heading = away + sim.rng.range(-ESCAPE.spread, ESCAPE.spread) * DEG;
      const room = roomAhead(sim, goat, heading);
      if (room <= bestRoom) continue;

      bestRoom = room;
      best = heading;
    }

    return best;
  }

  // CALLING
  // A goat is quiet, as in real life. It only calls when the shepherd is near, which tells where to
  // look.

  private call(sim: Simulation, goat: Goat, dt: number): void {
    goat.bleatIn -= dt;
    if (goat.home || goat.bleatsLeft <= 0 || goat.bleatIn > 0) return;
    if (distance(goat.x, goat.z, sim.player.x, sim.player.z) >= CONFIG.goat.bleatRadius) return;

    goat.bleatsLeft--;
    goat.bleatIn = CONFIG.goat.bleatCooldown;
    sim.emit('bleat', goat.x, goat.z, this.awake ? 0.85 : 0.7);
  }
}

export function createGoat(id: number, x: number, z: number, sim: Simulation): Goat {
  const heading = sim.rng.range(0, Math.PI * 2);
  return {
    id,
    x,
    z,
    prevX: x,
    prevZ: z,
    heading,
    prevHeading: heading,
    speed: 0,
    walked: 0,
    sinceStep: 0,
    lit: false,
    home: false,
    homing: false,
    bleatsLeft: CONFIG.goat.bleatsPerNight,
    bleatIn: 0,
  };
}

// How many metres a goat can run in a straight line before something is in the way.
function roomAhead(sim: Simulation, goat: Goat, heading: number): number {
  const wayX = Math.sin(heading);
  const wayZ = Math.cos(heading);

  for (let room = 0; room < ESCAPE.reach; room++) {
    if (sim.field.isBlocked(goat.x + wayX * room, goat.z + wayZ * room, 0.5)) return room;
  }

  return ESCAPE.reach;
}

// A goat that is home walks to its own corner of the pen, so the gate stays free for the next one.
function settle(sim: Simulation, goat: Goat, dt: number): void {
  const { pen } = sim.layout.base;
  const x = pen.x + ((goat.id % 3) - 1) * 2.2;
  const z = pen.z - 0.6 + (goat.id % 2) * 1.8;
  const away = distance(goat.x, goat.z, x, z);

  goat.speed = away > 0.2 ? 0.9 : 0;
  if (goat.speed === 0) return;

  goat.heading = turnTowards(
    goat.heading,
    headingOf(x - goat.x, z - goat.z),
    CONFIG.goat.turnSpeed * DEG * dt,
  );

  goat.x += ((x - goat.x) / away) * goat.speed * dt;
  goat.z += ((z - goat.z) / away) * goat.speed * dt;
  goat.walked += goat.speed * dt;
}

function rememberPlace(goat: Goat): void {
  goat.prevX = goat.x;
  goat.prevZ = goat.z;
  goat.prevHeading = goat.heading;
}

function nearby(a: Goat, b: Goat, radius: number): boolean {
  return distance(a.x, a.z, b.x, b.z) <= radius;
}

// Sorts the places so that the first one is for the first goat, and so on. Two goats swap when that
// is shorter for both together, so they do not get in each other's way.
function untangle(goats: readonly Goat[], places: Spot[]): void {
  const cost = (goat: number, place: number) =>
    (goats[goat]!.x - places[place]!.x) ** 2 + (goats[goat]!.z - places[place]!.z) ** 2;
  for (let round = 0; round < goats.length; round++) {
    for (let a = 0; a < goats.length; a++) {
      for (let b = a + 1; b < goats.length; b++) {
        if (cost(a, b) + cost(b, a) < cost(a, a) + cost(b, b)) {
          [places[a], places[b]] = [places[b]!, places[a]!];
        }
      }
    }
  }
}

// Whether another goat is right beside this one and nearer to the place. Without this it would walk
// on the spot there.
function isBehindOther(sim: Simulation, goat: Goat, place: Spot, away: number): boolean {
  return sim.goats.some((other) => {
    if (other === goat || other.home || !nearby(goat, other, ELBOW_ROOM + 0.15)) return false;
    return distance(other.x, other.z, place.x, place.z) < away;
  });
}

function pushFrom(goat: Goat, x: number, z: number, gap: number, amount: number): void {
  const dx = goat.x - x;
  const dz = goat.z - z;
  const away = Math.hypot(dx, dz);
  if (away >= gap || away < 0.001) return;

  const push = Math.min(amount, gap - away);
  goat.x += (dx / away) * push;
  goat.z += (dz / away) * push;
}
