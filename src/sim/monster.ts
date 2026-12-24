// THE MONSTER
// It hunts the shepherd by light, sound and sight. It cannot be fought or stopped, only avoided.
// Choices are made a few times per second in think, and the body moves every step in move.

import { CONFIG } from '../config.ts';
import { MUD, TALL } from './field.ts';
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

// When it takes a place as reached, in metres, and when it gives up on one, in seconds without
// getting ahead or since it set off.
const ROAM = { reached: 1.5, stuck: 1, seconds: 25 };
const LOOK = { reached: 1.6, stuck: 1.2, seconds: 30 };
const CHASE = { reached: 0.8, stuck: 0.8 };
const SEARCH = { reached: 0.9, stuck: 0.8 };

// How far it turns away from the shepherd at the start of a night, and how many ways it tries.
const TURN_AWAY = 18;
const WAYS_OUT = 12;

// How many places it tries before it takes the next best one.
const ROAM_TRIES = 24;
const SEARCH_TRIES = 8;

// Places it goes to are this far from the edge of the field, and this much further from the base
// than it may come.
const FROM_EDGE = 3;
const FROM_BASE = 3;

// After it has given up, it roams this much further away from the shepherd than usual.
const LEAVES_BY = 8;

// How far off a hunch about where the shepherd hides can be, in metres each way.
const HUNCH_ERROR = 4.5;

// A search after a light or a noise is this much shorter than one after a chase.
const SHORT_SEARCH = 0.65;

// Metres per second it can gain and lose in a second.
const SPEEDS_UP = 11;
const SLOWS_DOWN = 16;

// Metres between two steps that can be heard.
const STEP_LENGTH = 0.7;

export type MonsterState = 'wander' | 'mimic' | 'investigate' | 'stare' | 'chase' | 'search';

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

  // Seconds left of the growl that begins a chase. It stands still for that long.
  growl = 0;
  seesPlayer = false;

  // How well the beam works on it, from 0 to 1.
  light = 0;
  targetX: number;
  targetZ: number;

  // Where the shepherd was when it last saw them or their light.
  private lastSeenX = 0;
  private lastSeenZ = 0;
  private sinceSeen = 0;
  private stareLeft = 0;
  private stateTime = 0;
  private lookLeft = 0;
  private calm = 0;
  private stuck = 0;
  private sinceStep = 0;
  private searchLeft = 0;
  private sinceChase = Infinity;
  private suspicion = 0;
  private wantsToMimic = false;
  private leaving = false;
  private mimicLeft = 0;
  private litFor = 0;

  constructor(x: number, z: number) {
    this.x = this.prevX = this.targetX = x;
    this.z = this.prevZ = this.targetZ = z;
  }

  // A mimic shows an empty light bar while it is lit, and the bar never fills.
  get lit(): boolean {
    return this.light > 0;
  }

  // True as long as it knows of the shepherd: when it has noticed light or noise, sees them, stares
  // at them, chases them or searches for them. Otherwise it roams, or pretends to be a goat.
  get hunts(): boolean {
    return this.seesPlayer || (this.state !== 'wander' && this.state !== 'mimic');
  }

  // True once it has picked out the shepherd and stares at them or chases them. From then on it
  // goes by the flashlight.
  get isAfterPlayer(): boolean {
    return this.state === 'stare' || this.state === 'chase';
  }

  // Whether the flashlight is aimed at it. That counts for as far as its eyes can be seen, also
  // where the light has ended.
  isAimedAt(sim: Simulation): boolean {
    const { radius, aimedAtRed, aimedAtWhite } = CONFIG.monster;
    return sim.aimedLight(this.x, this.z, radius, this.hunts ? aimedAtRed : aimedAtWhite) > 0;
  }

  // Whether it gets the shepherd. It has to see them or be after them, and to face them. Somebody
  // who hides is safe from a monster that only searches, until it notices them.
  catches({ player }: Simulation): boolean {
    const { catchRadius, catchHalfAngle, touchRadius } = CONFIG.monster;
    const away = distance(this.x, this.z, player.x, player.z);
    if ((!this.seesPlayer && !this.isAfterPlayer) || away > catchRadius) return false;

    const turn = angleDelta(this.heading, headingOf(player.x - this.x, player.z - this.z));
    return Math.abs(turn) < catchHalfAngle * DEG || away < touchRadius / 2;
  }

  // THINKING

  think(sim: Simulation, dt: number): void {
    this.stateTime += dt;
    this.sinceChase += dt;
    this.calm = Math.max(0, this.calm - dt);
    this.light = sim.beamOn(this.x, this.z, CONFIG.monster.radius);

    if (this.state === 'mimic') {
      this.mimic(sim, dt);
      return;
    }

    this.senseHidden(sim, dt);
    this.seesPlayer = this.canSee(sim);

    const found = this.seesPlayer || this.isAimedAt(sim);
    if (found) this.rememberPlayer(sim);
    else this.sinceSeen += dt;

    if (found && !this.isAfterPlayer) this.startStare();
    this.noticeLight(sim, dt);
    this.act(sim, dt);

    if (this.state === 'chase' || this.speed > 1) this.scareGoats(sim);
  }

  private act(sim: Simulation, dt: number): void {
    switch (this.state) {
      case 'wander':
        this.wander(sim);
        break;
      case 'investigate':
        this.investigate(sim, dt);
        break;
      case 'stare':
        this.stare(sim, dt);
        break;
      case 'chase':
        this.chase(sim);
        break;
      case 'search':
        this.search(sim, dt);
        break;
    }
  }

  private rememberPlayer(sim: Simulation): void {
    this.lastSeenX = sim.player.x;
    this.lastSeenZ = sim.player.z;
    this.sinceSeen = 0;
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

    // Once it is after the shepherd, it follows their light through grass and around rocks.
    if (this.isAfterPlayer && player.lightOn) return away < m.lightRange;
    if (player.hidden || away > this.sightRange(sim)) return false;

    const turn = Math.abs(
      angleDelta(this.heading, headingOf(player.x - this.x, player.z - this.z)),
    );
    if (turn > m.sightHalfAngle * DEG && away > m.sightBehind) return false;

    const depth = player.lightOn ? m.sightLitGrassDepth : m.sightGrassDepth;
    return sim.field.clearLine(this.x, this.z, player.x, player.z, depth);
  }

  // Once it is after the shepherd, it goes by their light, so without one they are only seen from
  // close by. That is how they get away.
  private sightRange(sim: Simulation): number {
    const m = CONFIG.monster;
    const { player } = sim;
    if (this.isAfterPlayer) return m.sightChase;
    if (player.lightOn) return m.sightLit;

    const dark =
      player.gait === 'run' ? m.sightRun : player.crouching ? m.sightCrouch : m.sightWalk;

    return this.state === 'search' ? dark * m.searchSenses : dark;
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
    if (this.alert >= 1 && !this.isAfterPlayer) this.goAndLook(sim, player.x, player.z);
  }

  // Noise does not lead it in a chase, and draws it less while it searches, or running away in the
  // dark would be useless.
  hear(sim: Simulation, x: number, z: number, radius: number): void {
    if (this.state === 'mimic' || this.isAfterPlayer) return;

    const senses = (this.calm > 0 ? 0.6 : 1) / Math.sqrt(sim.rules.calm);
    const searching = this.state === 'search' ? CONFIG.monster.searchSenses : 1;

    if (distance(this.x, this.z, x, z) <= radius * senses * searching) this.goAndLook(sim, x, z);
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
  // It roams in a wide ring around the shepherd, so the field never feels empty and it never starts
  // on screen.
  private wander(sim: Simulation): void {
    this.leaving = sim.time < sim.rules.quietStart && this.keepAway(sim);
    if (this.leaving) return;

    const arrived = this.atTarget(ROAM.reached);
    if (!arrived && this.stuck < ROAM.stuck && this.stateTime < ROAM.seconds) return;

    if (arrived && this.wantsToMimic && this.canStartMimic(sim)) {
      this.startMimic(sim);
      return;
    }

    this.stateTime = 0;
    this.stuck = 0;
    this.wantsToMimic =
      sim.rules.smartMonster && this.calm <= 0 && sim.rng.chance(CONFIG.smart.mimicChance);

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
    const outward =
      (this.targetX - this.x) * (this.x - player.x) +
        (this.targetZ - this.z) * (this.z - player.z) >
      0;

    const onTheWay = !this.atTarget(ROAM.reached) && this.stuck < ROAM.stuck;
    if (this.leaving && outward && onTheWay) return true;

    const away = headingOf(this.x - player.x, this.z - player.z);
    const edge = field.size - FROM_EDGE;
    let best = 0;

    for (let i = 0; i < WAYS_OUT; i++) {
      const heading = away + (i / WAYS_OUT) * Math.PI * 2;
      const x = clamp(this.x + Math.sin(heading) * TURN_AWAY, FROM_EDGE, edge);
      const z = clamp(this.z + Math.cos(heading) * TURN_AWAY, FROM_EDGE, edge);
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
      this.startStare();
    } else if (this.mimicLeft <= 0) {
      this.enter('wander');
      this.pickRoamPoint(sim, CONFIG.monster.roamNear, CONFIG.monster.roamFar);
    }
  }

  private pickRoamPoint(sim: Simulation, near: number, far: number): void {
    const { player, field, rng } = sim;
    const edge = field.size - FROM_EDGE;
    const nearBase = CONFIG.monster.baseRadius + FROM_BASE;

    for (let i = 0; i < ROAM_TRIES; i++) {
      const angle = rng.range(0, Math.PI * 2);
      const reach = rng.range(near, far);
      const x = player.x + Math.sin(angle) * reach;
      const z = player.z + Math.cos(angle) * reach;
      if (x < FROM_EDGE || z < FROM_EDGE || x > edge || z > edge) continue;
      if (field.isBlocked(x, z, 0.8) || sim.baseDistance(x, z) < nearBase) continue;

      this.aimAt(sim, x, z);
      return;
    }

    this.aimAt(sim, rng.range(4, field.size - 4), rng.range(field.size * 0.4, field.size - 4));
  }

  // INVESTIGATE
  private investigate(sim: Simulation, dt: number): void {
    const arrived = this.atTarget(LOOK.reached);
    if (!arrived && this.stuck < LOOK.stuck && this.stateTime < LOOK.seconds) return;

    this.lookLeft -= dt;
    if (this.lookLeft > 0) return;

    this.startSearch(sim, this.x, this.z, SHORT_SEARCH);
  }

  // STARE
  // Before a chase it stands up and looks at the shepherd without a sound, which gives them a
  // moment to get away.
  private startStare(): void {
    const m = CONFIG.monster;
    this.enter('stare');
    this.suspicion = 0;
    this.stareLeft = m.stareSeconds * (this.sinceChase < m.stareAgainWithin ? m.stareAgain : 1);
  }

  private stare(sim: Simulation, dt: number): void {
    this.targetX = this.lastSeenX;
    this.targetZ = this.lastSeenZ;
    this.stareLeft -= dt;
    if (this.stareLeft > 0) return;

    if (!sim.isPlayerSafe()) {
      this.startChase(sim);
      return;
    }

    // It cannot come into the light of the base, so it looks at the shepherd from outside for as
    // long as they light it up.
    if (!this.isAimedAt(sim)) this.giveUp(sim);
  }

  // CHASE
  // It runs to the light of the shepherd. When that goes out, it runs to where it last saw it and
  // searches around there.
  private startChase(sim: Simulation): void {
    this.enter('chase');
    this.bobPhase = 0;
    this.prevBobPhase = 0;
    this.growl = CONFIG.monster.growlSeconds;
    sim.emit('growl', this.x, this.z, 1);
  }

  private chase(sim: Simulation): void {
    this.sinceChase = 0;
    this.targetX = this.lastSeenX;
    this.targetZ = this.lastSeenZ;

    if (sim.isPlayerSafe()) {
      this.giveUp(sim);
      return;
    }

    const { sinceSeen } = this;
    const arrived = sinceSeen > 0 && this.atTarget(CHASE.reached);
    const stopped = sinceSeen > 0 && this.stuck > CHASE.stuck;
    const lost = sinceSeen > CONFIG.monster.loseSightSeconds;

    if (arrived || stopped || lost) this.startSearch(sim, this.lastSeenX, this.lastSeenZ, 1);
  }

  // SEARCH
  private startSearch(sim: Simulation, x: number, z: number, effort: number): void {
    this.enter('search');
    this.lastSeenX = x;
    this.lastSeenZ = z;

    const seconds = sim.rules.smartMonster
      ? CONFIG.smart.searchSeconds
      : CONFIG.monster.searchSeconds;

    this.searchLeft = seconds * effort;
    this.pickSearchPoint(sim);
  }

  private search(sim: Simulation, dt: number): void {
    this.searchLeft -= dt;
    if (this.searchLeft <= 0) {
      this.giveUp(sim);
      return;
    }

    if (!this.atTarget(SEARCH.reached) && this.stuck < SEARCH.stuck) return;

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
    for (let i = 0; i < SEARCH_TRIES; i++) {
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
    const x = sim.player.x + sim.rng.range(-HUNCH_ERROR, HUNCH_ERROR);
    const z = sim.player.z + sim.rng.range(-HUNCH_ERROR, HUNCH_ERROR);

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
    this.pickRoamPoint(sim, CONFIG.monster.roamNear + LEAVES_BY, CONFIG.monster.roamFar);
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

    this.growl = Math.max(0, this.growl - dt);
    if (this.state === 'chase' && this.growl <= 0) this.bobPhase += dt / CONFIG.monster.bobSeconds;

    this.steer(sim, dt);
    this.x += Math.sin(this.heading) * this.speed * dt;
    this.z += Math.cos(this.heading) * this.speed * dt;

    sim.field.resolve(this, CONFIG.monster.radius);
    this.keepOutOfBase(sim);
    this.countSteps(sim, dt);
  }

  private steer(sim: Simulation, dt: number): void {
    const away = distance(this.x, this.z, this.targetX, this.targetZ);
    const wanted = this.wantedSpeed(sim, away);

    this.speed += clamp(wanted - this.speed, -SLOWS_DOWN * dt, SPEEDS_UP * dt);
    if (away < 0.05 || this.state === 'mimic') return;

    const wish = headingOf(this.targetX - this.x, this.targetZ - this.z);
    const heading =
      this.state === 'stare'
        ? wish
        : sim.field.openHeading(this.x, this.z, wish, away, CONFIG.monster.radius);

    this.heading = turnTowards(this.heading, heading, CONFIG.monster.turnSpeed * DEG * dt);
  }

  private wantedSpeed(sim: Simulation, away: number): number {
    const m = CONFIG.monster;
    if (this.growl > 0 || this.state === 'stare' || this.state === 'mimic') return 0;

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

    this.stuck =
      moved < this.speed * dt * 0.25 && this.speed > 0.5
        ? this.stuck + dt
        : Math.max(0, this.stuck - dt);

    this.sinceStep += moved;
    if (this.sinceStep < STEP_LENGTH) return;

    this.sinceStep = 0;
    sim.emit('monsterStep', this.x, this.z, clamp(this.speed / CONFIG.monster.chaseSpeed, 0.15, 1));
  }
}

// How high the monster has risen, from 0 when flat in the grass to 1 when fully up.
export function bobHeight(phase: number): number {
  return 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
}
