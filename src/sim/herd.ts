// GOATS AND HERDS
// Every goat belongs to a herd, and a lone goat is a herd of one. The light bar belongs to the herd, so a herd
// always wakes, walks, strays and freezes together. Joining is never undone.

import { CONFIG } from '../config.ts';
import { MUD } from './field.ts';
import { angleDelta, clamp, DEG, distance, headingOf, lerp, smoothstep, turnTowards } from './maths.ts';
import type { Simulation } from './simulation.ts';
import { HOOF } from './tracks.ts';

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
  bleatIn: number;
  bellIn: number;
}

const way = { x: 0, z: 0 };

export class Herd {
  goats: Goat[];
  bar = 0;
  state: HerdState = 'frozen';
  awake = false;
  leading = false;
  waiting = false;
  private sinceLit = 99;
  private waited = 0;
  private ignoring = 0;
  private boltLeft = 0;
  private boltHeading = 0;
  private boltCooldown = 0;
  private strayPhase = 0;
  private straySide = 1;
  private sideChosen = false;

  constructor(goat: Goat) {
    this.goats = [goat];
  }

  get lit(): boolean {
    return this.sinceLit < CONFIG.goat.litGrace;
  }

  // Finds out which goats the beam is on. This runs less often than the rest because it traces lines of sight.
  checkLight(sim: Simulation): void {
    let any = false;
    for (const goat of this.goats) {
      goat.lit = !goat.home && sim.beamHits(goat.x, goat.z, CONFIG.goat.radius);
      const byLantern = this.awake && !goat.home && sim.baseDistance(goat.x, goat.z) < CONFIG.base.goatLight;
      any ||= goat.lit || byLantern;
    }
    if (any) this.sinceLit = 0;
  }

  update(sim: Simulation, dt: number): void {
    for (const goat of this.goats) {
      rememberPlace(goat);
      if (goat.home) settle(sim, goat, dt);
    }
    if (this.state === 'home') return;
    this.sinceLit += dt;
    this.boltCooldown -= dt;
    this.ignoring -= dt;
    this.updateBar(sim, dt);
    if (this.awake) this.walk(sim, dt);
    else this.waiting = this.leading = false;
    this.state = this.currentState();
    for (const goat of this.goats) this.makeSounds(sim, goat, dt);
    if (this.goats.every((goat) => goat.home)) this.state = 'home';
  }

  private currentState(): HerdState {
    if (this.boltLeft > 0) return 'bolting';
    if (!this.awake) return this.lit ? 'waking' : 'frozen';
    return this.lit ? 'walking' : 'lost';
  }

  // THE LIGHT BAR

  private updateBar(sim: Simulation, dt: number): void {
    const change = this.lit ? dt / CONFIG.goat.fillSeconds : -dt / CONFIG.goat.drainSeconds;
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

  private freeze(sim: Simulation): void {
    this.awake = false;
    this.leading = false;
    this.boltLeft = 0;
    const lead = this.goats[0]!;
    sim.emit('freeze', lead.x, lead.z, 1);
  }

  private absorb(sim: Simulation, other: Herd): void {
    this.goats.push(...other.goats);
    this.bar = 1;
    this.leading ||= other.leading;
    sim.removeHerd(other);
    const lead = this.goats[0]!;
    sim.emit('join', lead.x, lead.z, 1);
  }

  private isBeside(other: Herd): boolean {
    if (other.state === 'home') return false;
    return this.goats.some((a) => !a.home && other.goats.some((b) => !b.home && nearby(a, b, CONFIG.goat.joinRadius)));
  }

  // WALKING

  private walk(sim: Simulation, dt: number): void {
    this.leading = sim.player.whistling && this.hearsWhistle(sim) && (this.leading || this.lit);
    this.updateWaiting(sim, dt);
    if (this.boltLeft > 0) this.boltLeft -= dt;
    this.strayPhase += (dt / CONFIG.goat.strayPeriod) * Math.PI * 2;
    if (this.lit) this.sideChosen = false;
    else if (!this.sideChosen) this.chooseStraySide(sim);
    for (const goat of this.goats) {
      if (!goat.home) this.walkGoat(sim, goat, dt);
    }
  }

  private hearsWhistle(sim: Simulation): boolean {
    const { x, z } = sim.player;
    return this.goats.some((goat) => !goat.home && distance(goat.x, goat.z, x, z) < CONFIG.goat.whistleRadius);
  }

  private updateWaiting(sim: Simulation, dt: number): void {
    const beside = this.ignoring <= 0 && sim.herds.some((o) => o !== this && !o.awake && this.isBeside(o));
    this.waiting = beside && this.boltLeft <= 0;
    this.waited = this.waiting ? this.waited + dt : 0;
    if (this.waited > CONFIG.goat.waitSeconds) this.ignoring = CONFIG.goat.ignoreSeconds;
  }

  private walkGoat(sim: Simulation, goat: Goat, dt: number): void {
    const g = CONFIG.goat;
    const heading = this.wantedHeading(sim, goat);
    const wanted = this.wantedSpeed(sim, goat, heading);
    const turn = this.boltLeft > 0 ? 3 : 1;
    goat.heading = turnTowards(goat.heading, heading ?? goat.heading, g.turnSpeed * turn * DEG * dt);
    goat.speed += clamp(wanted - goat.speed, -9 * dt, 9 * dt);
    goat.x += Math.sin(goat.heading) * goat.speed * dt;
    goat.z += Math.cos(goat.heading) * goat.speed * dt;
    this.keepApart(sim, goat, dt);
    sim.field.resolve(goat, g.radius);
    this.countSteps(sim, goat);
    if (sim.isInPen(goat.x, goat.z)) this.arrive(sim, goat);
  }

  private wantedHeading(sim: Simulation, goat: Goat): number | null {
    if (this.boltLeft > 0) return this.boltHeading;
    if (this.waiting) return null;
    if (this.leading) return this.followHeading(sim, goat);
    if (!sim.layout.home.direction(goat.x, goat.z, way)) return null;
    const lead = this.goats[0]!;
    const apart = distance(goat.x, goat.z, lead.x, lead.z);
    if (goat !== lead && !lead.home && apart > 3) {
      way.x += ((lead.x - goat.x) / apart) * 0.7;
      way.z += ((lead.z - goat.z) / apart) * 0.7;
    }
    return headingOf(way.x, way.z) + this.stray();
  }

  private chooseStraySide(sim: Simulation): void {
    this.straySide = sim.rng.chance(0.5) ? 1 : -1;
    this.sideChosen = true;
  }

  // An emptier bar turns the herd further off its route. Light brings most of its sense of direction back.
  private stray(): number {
    const confusion = Math.pow(1 - this.bar, 1.2) * (this.lit ? 0.2 : 1);
    const wobble = 0.7 + 0.3 * Math.sin(this.strayPhase);
    return CONFIG.goat.strayAngle * DEG * confusion * wobble * this.straySide;
  }

  private followHeading(sim: Simulation, goat: Goat): number | null {
    const dx = sim.player.x - goat.x;
    const dz = sim.player.z - goat.z;
    return Math.hypot(dx, dz) < CONFIG.goat.followGap ? null : headingOf(dx, dz);
  }

  private wantedSpeed(sim: Simulation, goat: Goat, heading: number | null): number {
    const g = CONFIG.goat;
    if (heading === null) return 0;
    if (this.boltLeft > 0) return g.boltSpeed;
    const facing = Math.max(0.25, Math.cos(angleDelta(goat.heading, heading)));
    const mud = sim.field.terrainAt(goat.x, goat.z) === MUD ? g.mudFactor : 1;
    return lerp(g.slowSpeed, g.fullSpeed, this.bar) * facing * mud;
  }

  private keepApart(sim: Simulation, goat: Goat, dt: number): void {
    for (const other of this.goats) {
      if (other === goat || other.home) continue;
      pushFrom(goat, other.x, other.z, 1.15, dt * 1.6);
    }
    pushFrom(goat, sim.player.x, sim.player.z, 0.8, dt * 4);
  }

  private countSteps(sim: Simulation, goat: Goat): void {
    const moved = Math.hypot(goat.x - goat.prevX, goat.z - goat.prevZ);
    goat.walked += moved;
    goat.sinceStep += moved;
    if (goat.sinceStep < 0.55) return;
    goat.sinceStep = 0;
    sim.emit('goatStep', goat.x, goat.z, clamp(goat.speed / CONFIG.goat.boltSpeed, 0.2, 1));
    if (sim.field.terrainAt(goat.x, goat.z) === MUD) sim.tracks.add(HOOF, goat.x, goat.z, goat.heading, sim.time);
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
    const near = this.goats.find((goat) => !goat.home && distance(goat.x, goat.z, fromX, fromZ) < g.boltRadius);
    if (near === undefined) return;
    this.boltLeft = sim.rng.range(g.boltSecondsMin, g.boltSecondsMax);
    this.boltHeading = this.escapeHeading(sim, near, fromX, fromZ);
    this.boltCooldown = g.boltCooldown;
    this.bar = Math.min(this.bar, g.boltBarLeft);
    this.leading = false;
    this.sinceLit = 99;
    sim.emit('bolt', near.x, near.z, 1);
  }

  // Tries a few directions away from the danger and takes the one with the most open ground.
  private escapeHeading(sim: Simulation, goat: Goat, fromX: number, fromZ: number): number {
    const away = headingOf(goat.x - fromX, goat.z - fromZ);
    let best = away;
    let bestRoom = -1;
    for (let i = 0; i < 6; i++) {
      const heading = away + sim.rng.range(-65, 65) * DEG;
      let room = 0;
      while (room < 14 && !sim.field.isBlocked(goat.x + Math.sin(heading) * room, goat.z + Math.cos(heading) * room, 0.5)) {
        room += 1;
      }
      if (room <= bestRoom) continue;
      bestRoom = room;
      best = heading;
    }
    return best;
  }

  // SOUNDS THAT HELP TO FIND A GOAT

  private makeSounds(sim: Simulation, goat: Goat, dt: number): void {
    if (goat.home) return;
    goat.bleatIn -= dt * this.callRate(sim);
    goat.bellIn -= dt * (1 + goat.speed * 2.5);
    if (goat.bleatIn <= 0) {
      goat.bleatIn = sim.rng.range(CONFIG.goat.bleatEveryMin, CONFIG.goat.bleatEveryMax);
      sim.emit('bleat', goat.x, goat.z, this.awake ? 0.85 : 0.7);
    }
    if (goat.bellIn <= 0) {
      goat.bellIn = sim.rng.range(CONFIG.goat.bellEveryMin, CONFIG.goat.bellEveryMax);
      sim.emit('bell', goat.x, goat.z, clamp(0.25 + goat.speed * 0.25, 0, 1));
    }
  }

  // A frozen goat gets restless when nobody finds it, and calls more and more often.
  private callRate(sim: Simulation): number {
    const g = CONFIG.goat;
    return this.awake ? 1 : lerp(1, g.restlessRate, smoothstep(g.restlessAfter, g.restlessFull, sim.searchTime));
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
    bleatIn: sim.rng.range(CONFIG.goat.firstBleatMin, CONFIG.goat.firstBleatMax),
    bellIn: sim.rng.range(1, CONFIG.goat.bellEveryMax),
  };
}

// A goat that is home walks to its own corner of the pen, so the gate stays free for the next one.
function settle(sim: Simulation, goat: Goat, dt: number): void {
  const { pen } = sim.layout.base;
  const x = pen.x + ((goat.id % 3) - 1) * 2.2;
  const z = pen.z - 0.6 + (goat.id % 2) * 1.8;
  const away = distance(goat.x, goat.z, x, z);
  goat.speed = away > 0.2 ? 0.9 : 0;
  if (goat.speed === 0) return;
  goat.heading = turnTowards(goat.heading, headingOf(x - goat.x, z - goat.z), CONFIG.goat.turnSpeed * DEG * dt);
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

function pushFrom(goat: Goat, x: number, z: number, gap: number, amount: number): void {
  const dx = goat.x - x;
  const dz = goat.z - z;
  const away = Math.hypot(dx, dz);
  if (away >= gap || away < 0.001) return;
  const push = Math.min(amount, gap - away);
  goat.x += (dx / away) * push;
  goat.z += (dz / away) * push;
}
