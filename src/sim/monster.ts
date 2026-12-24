// THE MONSTER
// It hunts the shepherd by light, sound and sight. It cannot be fought or stopped, only avoided. Choices are made
// a few times per second in think, and the body moves every step in move.

import { CONFIG } from '../config.ts';
import { MUD, TALL } from './field.ts';
import { angleDelta, clamp, DEG, distance, headingOf, lerp, smoothstep, turnTowards } from './maths.ts';
import { shepherdSees } from './sight.ts';
import type { Simulation } from './simulation.ts';
import { HAND } from './tracks.ts';

export type MonsterState = 'wander' | 'mimic' | 'investigate' | 'chase' | 'search';

const TURNS = [0, 25, -25, 50, -50, 80, -80, 115, -115];

export class Monster {
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  heading = 0;
  prevHeading = 0;
  speed = 0;
  walked = 0;
  state: MonsterState = 'wander';
  // How sure it is that there is light somewhere, from 0 to 1. It goes to look at 1.
  alert = 0;
  // Where it is in the rise and drop of the chase, counted in full cycles.
  bobPhase = 0;
  prevBobPhase = 0;
  // Seconds left of the roar. It stands still for that long.
  roar = 0;
  seesPlayer = false;
  // How well the beam works on it, from 0 to 1.
  light = 0;
  targetX: number;
  targetZ: number;
  private lastSeenX = 0;
  private lastSeenZ = 0;
  private sinceSeen = 0;
  private stateTime = 0;
  private lookLeft = 0;
  private calm = 0;
  private stuck = 0;
  private sinceStep = 0;
  private searchLeft = 0;
  private sinceChase = 99;
  private sinceRoar = 99;
  // How long the player has been looking at it, and whether they know it by now.
  private watched = 0;
  private known = false;
  // Seconds left of a warning, with the pause after the roar.
  private warning = 0;
  private suspicion = 0;
  private wantsToMimic = false;
  private leaving = false;
  private mimicLeft = 0;
  private litFor = 0;
  private trackTime = 0;

  constructor(x: number, z: number) {
    this.x = this.prevX = this.targetX = x;
    this.z = this.prevZ = this.targetZ = z;
  }

  // A mimic shows an empty light bar while it is lit, and the bar never fills.
  get lit(): boolean {
    return this.light > 0;
  }

  // True while it roars to warn a player it has not noticed.
  get warns(): boolean {
    return this.roar > 0 && this.warning > 0;
  }

  // THINKING

  think(sim: Simulation, dt: number): void {
    this.stateTime += dt;
    this.sinceChase += dt;
    this.sinceRoar += dt;
    this.warning = Math.max(0, this.warning - dt);
    this.calm = Math.max(0, this.calm - dt);
    this.light = sim.beamOn(this.x, this.z, CONFIG.monster.radius);
    if (this.state === 'mimic') {
      this.mimic(sim, dt);
      return;
    }
    if (this.warns) return;
    this.senseHidden(sim, dt);
    this.seesPlayer = this.canSee(sim);
    if (this.seesPlayer) this.rememberPlayer(sim);
    else this.sinceSeen += dt;
    if (this.warnPlayer(sim, dt)) return;
    if (this.seesPlayer && this.state !== 'chase' && this.warning <= 0) this.startChase(sim);
    this.noticeLight(sim, dt);
    this.followTracks(sim);
    if (this.state === 'wander') this.wander(sim);
    else if (this.state === 'investigate') this.investigate(sim, dt);
    else if (this.state === 'chase') this.chase(sim);
    else this.search(sim, dt);
    if (this.state === 'chase' || this.speed > 1) this.scareGoats(sim);
  }

  private rememberPlayer(sim: Simulation): void {
    this.lastSeenX = sim.player.x;
    this.lastSeenZ = sim.player.z;
    this.sinceSeen = 0;
  }

  // WARNING
  // The first time the player sees it before it has noticed them, it roars at them instead of attacking, so they know
  // that it is dangerous. Somebody who hides is left alone, because a roar at them would mean that hiding failed.
  private warnPlayer(sim: Simulation, dt: number): boolean {
    if (this.known) return false;
    this.watched = shepherdSees(sim, this.x, this.z) ? this.watched + dt : 0;
    if (this.watched < CONFIG.monster.warnAfterSeconds) return false;
    if (this.state === 'chase') this.known = true;
    const unaware = this.state === 'wander' || this.state === 'search';
    if (!unaware || this.seesPlayer || sim.player.hidden) return false;
    this.known = true;
    this.warning = CONFIG.monster.warnSeconds + CONFIG.monster.warnPauseSeconds;
    this.startRoar(sim, CONFIG.monster.warnSeconds);
    return true;
  }

  private startRoar(sim: Simulation, seconds: number): void {
    const short = this.sinceRoar < CONFIG.monster.shortRoarWithin;
    this.roar = seconds;
    this.sinceRoar = 0;
    sim.emit('roar', this.x, this.z, short ? 0.6 : 1);
  }

  // Standing close to a hidden player slowly gives them away.
  private senseHidden(sim: Simulation, dt: number): void {
    const m = CONFIG.monster;
    const { player } = sim;
    const away = distance(this.x, this.z, player.x, player.z);
    if (!player.hidden || away > m.noticeHiddenRadius) {
      this.suspicion = Math.max(0, this.suspicion - dt * 0.5);
      return;
    }
    const seconds = player.moving ? m.noticeMovingSeconds : m.noticeStillSeconds;
    const closeness = smoothstep(m.noticeHiddenRadius, m.touchRadius, away);
    this.suspicion = Math.min(1, this.suspicion + (closeness * dt) / seconds);
  }

  private canSee(sim: Simulation): boolean {
    const m = CONFIG.monster;
    const { player } = sim;
    if (sim.isPlayerSafe()) return false;
    const away = distance(this.x, this.z, player.x, player.z);
    if (away < m.touchRadius || this.suspicion >= 1) return true;
    if (player.hidden || away > this.sightRange(sim)) return false;
    const turn = Math.abs(angleDelta(this.heading, headingOf(player.x - this.x, player.z - this.z)));
    if (turn > m.sightHalfAngle * DEG && away > m.sightBehind && this.state !== 'chase') return false;
    const depth = player.lightOn ? m.sightLitGrassDepth : m.sightGrassDepth;
    return sim.field.clearLine(this.x, this.z, player.x, player.z, depth);
  }

  private sightRange(sim: Simulation): number {
    const m = CONFIG.monster;
    const { player } = sim;
    const chasing = this.state === 'chase' ? 1.35 : 1;
    if (player.lightOn) return m.sightLit * chasing;
    if (player.gait === 'run') return m.sightRun * chasing;
    return (player.crouching ? m.sightCrouch : m.sightWalk) * chasing;
  }

  private noticeLight(sim: Simulation, dt: number): void {
    const m = CONFIG.monster;
    const { player } = sim;
    const away = distance(this.x, this.z, player.x, player.z);
    if (!player.lightOn || away > m.lightRange || sim.isPlayerSafe()) {
      this.alert = Math.max(0, this.alert - dt * 0.12);
      return;
    }
    const seconds = lerp(m.lightNoticeNear, m.lightNoticeFar, away / m.lightRange);
    const senses = (this.calm > 0 ? m.calmSenses : 1) / sim.rules.calm;
    const dazzled = lerp(1, 2.5, this.light);
    this.alert = Math.min(1, this.alert + (dt / seconds) * senses * dazzled);
    if (this.alert >= 1 && this.state !== 'chase') this.goAndLook(sim, player.x, player.z);
  }

  hear(sim: Simulation, x: number, z: number, radius: number): void {
    if (this.state === 'mimic' || this.warns) return;
    const senses = (this.calm > 0 ? 0.6 : 1) / Math.sqrt(sim.rules.calm);
    const away = distance(this.x, this.z, x, z);
    if (away > radius * senses) return;
    if (this.state === 'chase') {
      this.lastSeenX = x;
      this.lastSeenZ = z;
      return;
    }
    this.goAndLook(sim, x, z);
  }

  private goAndLook(sim: Simulation, x: number, z: number): void {
    if (this.state !== 'investigate') {
      this.enter('investigate');
      sim.emit('notice', this.x, this.z, 1);
    }
    const error = distance(this.x, this.z, x, z) * CONFIG.monster.guessError;
    this.lookLeft = CONFIG.monster.lookSeconds;
    this.aimAt(sim, x + sim.rng.range(-error, error), z + sim.rng.range(-error, error));
  }

  private enter(state: MonsterState): void {
    this.state = state;
    this.stateTime = 0;
    this.stuck = 0;
  }

  private aimAt(sim: Simulation, x: number, z: number): void {
    this.targetX = clamp(x, 2, sim.field.size - 2);
    this.targetZ = clamp(z, 2, sim.field.size - 2);
  }

  private atTarget(gap: number): boolean {
    return distance(this.x, this.z, this.targetX, this.targetZ) < gap;
  }

  // WANDER
  // It roams in a wide ring around the shepherd, so the field never feels empty and it never starts on screen.
  private wander(sim: Simulation): void {
    this.leaving = sim.time < sim.rules.quietStart && this.keepAway(sim);
    if (this.leaving) return;
    const arrived = this.atTarget(1.5);
    if (!arrived && this.stuck < 1 && this.stateTime < 25) return;
    if (arrived && this.wantsToMimic && this.canStartMimic(sim)) {
      this.startMimic(sim);
      return;
    }
    this.stateTime = 0;
    this.stuck = 0;
    this.wantsToMimic = sim.rules.smartMonster && this.calm <= 0 && sim.rng.chance(CONFIG.smart.mimicChance);
    const { smart, monster } = CONFIG;
    if (this.wantsToMimic) this.pickRoamPoint(sim, smart.mimicNear, smart.mimicFar);
    else this.pickRoamPoint(sim, monster.roamNear, monster.roamFar);
  }

  // At the start of a night it turns away before it meets the shepherd by chance.
  private keepAway(sim: Simulation): boolean {
    const { player, field } = sim;
    const gap = CONFIG.nights.quietGap;
    if (distance(this.x, this.z, player.x, player.z) > gap) return false;
    // The way it is going is fine when it leads away from the shepherd.
    const outward = (this.targetX - this.x) * (this.x - player.x) + (this.targetZ - this.z) * (this.z - player.z) > 0;
    if (this.leaving && outward && !this.atTarget(1.5) && this.stuck < 1) return true;
    let best = 0;
    const away = headingOf(this.x - player.x, this.z - player.z);
    for (let i = 0; i < 12; i++) {
      const heading = away + (i / 12) * Math.PI * 2;
      const x = clamp(this.x + Math.sin(heading) * 18, 3, field.size - 3);
      const z = clamp(this.z + Math.cos(heading) * 18, 3, field.size - 3);
      const reach = distance(x, z, player.x, player.z);
      if (reach <= best || field.isBlocked(x, z, 0.6)) continue;
      best = reach;
      this.aimAt(sim, x, z);
    }
    this.stateTime = 0;
    this.stuck = 0;
    return true;
  }

  // MIMIC
  // It stands in the open like a frozen goat and waits for the shepherd to come closer.
  private canStartMimic(sim: Simulation): boolean {
    const away = distance(this.x, this.z, sim.player.x, sim.player.z);
    return !this.lit && away > CONFIG.smart.mimicBreakRadius * 2 && !sim.isTall(this.x, this.z);
  }

  private startMimic(sim: Simulation): void {
    this.enter('mimic');
    this.wantsToMimic = false;
    this.litFor = 0;
    this.mimicLeft = sim.rng.range(CONFIG.smart.mimicSecondsMin, CONFIG.smart.mimicSecondsMax);
  }

  private mimic(sim: Simulation, dt: number): void {
    const { smart } = CONFIG;
    const { player } = sim;
    this.seesPlayer = false;
    this.mimicLeft -= dt;
    this.litFor = this.lit ? this.litFor + dt * this.light : Math.max(0, this.litFor - dt * 0.5);
    const close = distance(this.x, this.z, player.x, player.z) < smart.mimicBreakRadius;
    const exposed = this.litFor > smart.mimicLitSeconds || (close && !player.hidden);
    if (exposed && !sim.isPlayerSafe()) {
      this.rememberPlayer(sim);
      this.startChase(sim);
      this.roar = smart.mimicBreakSeconds;
    } else if (this.mimicLeft <= 0) {
      this.enter('wander');
      this.pickRoamPoint(sim, CONFIG.monster.roamNear, CONFIG.monster.roamFar);
    }
  }

  // MUD TRACKS
  // The smarter monster goes from print to print, always towards the newest one it can see.
  private followTracks(sim: Simulation): void {
    if (!sim.rules.smartMonster || this.state === 'chase' || this.calm > 0) return;
    const after = Math.max(this.trackTime, sim.time - CONFIG.smart.trackMaxAge);
    const print = sim.tracks.newestBoot(this.x, this.z, CONFIG.smart.trackRadius, after);
    if (print < 0) return;
    this.trackTime = sim.tracks.time[print]!;
    this.goAndLook(sim, sim.tracks.x[print]!, sim.tracks.z[print]!);
  }

  private pickRoamPoint(sim: Simulation, near: number, far: number): void {
    const { player, field, rng } = sim;
    for (let i = 0; i < 24; i++) {
      const angle = rng.range(0, Math.PI * 2);
      const reach = rng.range(near, far);
      const x = player.x + Math.sin(angle) * reach;
      const z = player.z + Math.cos(angle) * reach;
      if (x < 3 || z < 3 || x > field.size - 3 || z > field.size - 3) continue;
      if (field.isBlocked(x, z, 0.8) || sim.baseDistance(x, z) < CONFIG.monster.baseRadius + 3) continue;
      this.aimAt(sim, x, z);
      return;
    }
    this.aimAt(sim, rng.range(4, field.size - 4), rng.range(field.size * 0.4, field.size - 4));
  }

  // INVESTIGATE
  private investigate(sim: Simulation, dt: number): void {
    if (!this.atTarget(1.6) && this.stuck < 1.2 && this.stateTime < 30) return;
    this.lookLeft -= dt;
    if (this.lookLeft > 0) return;
    this.startSearch(sim, this.x, this.z, 0.65);
  }

  // CHASE
  private startChase(sim: Simulation): void {
    const m = CONFIG.monster;
    const again = this.sinceChase < m.shortRoarWithin;
    const found = this.suspicion >= 1 || sim.player.hidden;
    this.enter('chase');
    this.suspicion = 0;
    this.bobPhase = 0;
    this.prevBobPhase = 0;
    this.startRoar(sim, found ? m.foundSeconds : m.roarSeconds * (again ? m.roarAgain : 1));
  }

  private chase(sim: Simulation): void {
    this.sinceChase = 0;
    this.targetX = this.lastSeenX;
    this.targetZ = this.lastSeenZ;
    if (sim.isPlayerSafe()) {
      this.giveUp(sim);
      return;
    }
    // Somebody who hides is lost much sooner than somebody who only got out of sight.
    if (sim.player.hidden && this.sinceSeen > CONFIG.monster.loseHiddenSeconds) {
      this.loseTrack(sim);
      return;
    }
    const lost = this.sinceSeen > CONFIG.monster.loseSightSeconds;
    const arrived = this.sinceSeen > 0.6 && this.atTarget(0.8);
    if (lost || arrived) this.startSearch(sim, this.lastSeenX, this.lastSeenZ, 1);
  }

  // It no longer knows where the shepherd is, and runs past them on one side to search there.
  private loseTrack(sim: Simulation): void {
    const { hiddenGuess } = CONFIG.monster;
    const side = sim.rng.chance(0.5) ? 1 : -1;
    const way = headingOf(this.lastSeenX - this.x, this.lastSeenZ - this.z) + side * sim.rng.range(0.9, 1.7);
    const off = sim.rng.range(0.8, 1.2) * hiddenGuess;
    this.startSearch(sim, this.lastSeenX + Math.sin(way) * off, this.lastSeenZ + Math.cos(way) * off, 1);
  }

  // SEARCH
  private startSearch(sim: Simulation, x: number, z: number, effort: number): void {
    this.enter('search');
    this.lastSeenX = x;
    this.lastSeenZ = z;
    const seconds = sim.rules.smartMonster ? CONFIG.smart.searchSeconds : CONFIG.monster.searchSeconds;
    this.searchLeft = seconds * effort;
    this.pickSearchPoint(sim);
  }

  private search(sim: Simulation, dt: number): void {
    this.searchLeft -= dt;
    if (this.searchLeft <= 0) {
      this.giveUp(sim);
      return;
    }
    if (!this.atTarget(0.9) && this.stuck < 0.8) return;
    this.lookLeft -= dt;
    if (this.lookLeft <= 0) this.pickSearchPoint(sim);
  }

  // A smarter monster checks tall grass first, because that is where a shepherd would hide.
  private pickSearchPoint(sim: Simulation): void {
    const { rng, field } = sim;
    const smart = sim.rules.smartMonster;
    const radius = smart ? CONFIG.smart.searchRadius : CONFIG.monster.searchRadius;
    if (smart && rng.chance(CONFIG.smart.searchHunch) && this.followHunch(sim)) return;
    this.lookLeft = CONFIG.monster.searchPointSeconds;
    this.stuck = 0;
    let bestScore = -1;
    for (let i = 0; i < 8; i++) {
      const angle = rng.range(0, Math.PI * 2);
      const reach = Math.sqrt(rng.next()) * radius;
      const x = this.lastSeenX + Math.sin(angle) * reach;
      const z = this.lastSeenZ + Math.cos(angle) * reach;
      if (field.isBlocked(x, z, 0.6)) continue;
      const cover = smart && field.terrainAt(x, z) === TALL ? CONFIG.smart.grassPreference : 0;
      const score = cover + rng.next() * 0.9;
      if (score <= bestScore) continue;
      bestScore = score;
      this.aimAt(sim, x, z);
    }
  }

  // Sometimes it guesses roughly where the player is hiding. The guess is off by a few metres.
  private followHunch(sim: Simulation): boolean {
    const x = sim.player.x + sim.rng.range(-4.5, 4.5);
    const z = sim.player.z + sim.rng.range(-4.5, 4.5);
    this.lookLeft = CONFIG.monster.searchPointSeconds;
    this.stuck = 0;
    const near = distance(x, z, this.lastSeenX, this.lastSeenZ) < CONFIG.smart.searchRadius;
    if (!near || !sim.isTall(x, z) || sim.field.isBlocked(x, z, 0.6)) return false;
    this.aimAt(sim, x, z);
    return true;
  }

  private giveUp(sim: Simulation): void {
    this.enter('wander');
    this.alert = 0;
    this.calm = CONFIG.monster.calmSeconds;
    this.pickRoamPoint(sim, CONFIG.monster.roamNear + 8, CONFIG.monster.roamFar);
    sim.emit('giveUp', this.x, this.z, 1);
  }

  private scareGoats(sim: Simulation): void {
    for (const herd of sim.herds) herd.scare(sim, this.x, this.z);
  }

  // MOVING

  move(sim: Simulation, dt: number): void {
    this.prevX = this.x;
    this.prevZ = this.z;
    this.prevHeading = this.heading;
    this.prevBobPhase = this.bobPhase;
    this.roar = Math.max(0, this.roar - dt);
    if (this.state === 'chase' && this.roar <= 0) this.bobPhase += dt / CONFIG.monster.bobSeconds;
    this.steer(sim, dt);
    this.x += Math.sin(this.heading) * this.speed * dt;
    this.z += Math.cos(this.heading) * this.speed * dt;
    sim.field.resolve(this, CONFIG.monster.radius);
    this.keepOutOfBase(sim);
    this.countSteps(sim, dt);
  }

  private steer(sim: Simulation, dt: number): void {
    if (this.warns) {
      this.speed = Math.max(0, this.speed - 16 * dt);
      const heading = headingOf(sim.player.x - this.x, sim.player.z - this.z);
      this.heading = turnTowards(this.heading, heading, CONFIG.monster.turnSpeed * DEG * dt);
      return;
    }
    const away = distance(this.x, this.z, this.targetX, this.targetZ);
    const wanted = this.wantedSpeed(sim, away);
    this.speed += clamp(wanted - this.speed, -16 * dt, 11 * dt);
    if (away < 0.05 || this.state === 'mimic') return;
    const heading = this.openHeading(sim, headingOf(this.targetX - this.x, this.targetZ - this.z), away);
    this.heading = turnTowards(this.heading, heading, CONFIG.monster.turnSpeed * DEG * dt);
  }

  private wantedSpeed(sim: Simulation, away: number): number {
    const m = CONFIG.monster;
    if (this.roar > 0 || this.state === 'mimic') return 0;
    const terrain = sim.field.terrainAt(this.x, this.z);
    const ground = terrain === TALL ? m.grassFactor : terrain === MUD ? m.mudFactor : 1;
    const arriving = this.state === 'chase' ? 1 : smoothstep(0.2, 1.2, away);
    return this.stateSpeed(terrain !== TALL) * ground * arriving * sim.rules.monsterSpeed;
  }

  private stateSpeed(inOpen: boolean): number {
    const m = CONFIG.monster;
    if (this.state === 'chase') return m.chaseSpeed;
    if (this.state === 'investigate') return m.investigateSpeed;
    if (this.state === 'search') return m.searchSpeed;
    if (inOpen) return m.openWanderSpeed;
    return this.leaving ? m.investigateSpeed : m.wanderSpeed;
  }

  // Looks a short way ahead and turns aside when something solid is in the way.
  private openHeading(sim: Simulation, wanted: number, away: number): number {
    const look = Math.min(2.2, away);
    for (const turn of TURNS) {
      const heading = wanted + turn * DEG;
      const ux = Math.sin(heading);
      const uz = Math.cos(heading);
      const near = sim.field.isBlocked(this.x + ux * look * 0.5, this.z + uz * look * 0.5, CONFIG.monster.radius);
      if (near || sim.field.isBlocked(this.x + ux * look, this.z + uz * look, CONFIG.monster.radius)) continue;
      return heading;
    }
    return wanted;
  }

  private keepOutOfBase(sim: Simulation): void {
    const { base } = sim.layout;
    const away = distance(this.x, this.z, base.x, base.z);
    const limit = CONFIG.monster.baseRadius;
    if (away >= limit) return;
    this.x = base.x + ((this.x - base.x) / away) * limit;
    this.z = base.z + ((this.z - base.z) / away) * limit;
  }

  private countSteps(sim: Simulation, dt: number): void {
    const moved = Math.hypot(this.x - this.prevX, this.z - this.prevZ);
    this.walked += moved;
    this.stuck = moved < this.speed * dt * 0.25 && this.speed > 0.5 ? this.stuck + dt : Math.max(0, this.stuck - dt);
    this.sinceStep += moved;
    if (this.sinceStep < 0.7) return;
    this.sinceStep = 0;
    sim.emit('monsterStep', this.x, this.z, clamp(this.speed / CONFIG.monster.chaseSpeed, 0.15, 1));
    if (sim.field.terrainAt(this.x, this.z) === MUD) sim.tracks.add(HAND, this.x, this.z, this.heading, sim.time);
  }
}

// How high the monster has risen, from 0 when flat in the grass to 1 when fully up.
export function bobHeight(phase: number): number {
  return 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
}
