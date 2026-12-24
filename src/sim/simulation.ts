// ONE NIGHT
// Holds everything that happens in a night and advances it in fixed steps. Nothing here knows about
// graphics, sound or the browser, so a whole night can be played in a test.

import { CONFIG } from '../config.ts';
import { type Field, TALL } from './field.ts';
import { createGoat, type Goat, Herd } from './herd.ts';
import { createLayout, type Layout, type Spot } from './layout/layout.ts';
import { angleDelta, DEG, distance, headingOf } from './maths.ts';
import { Monster } from './monster.ts';
import type { NightRules } from './nights.ts';
import { Player } from './player.ts';
import { mixSeed, Rng } from './rng.ts';
import type { EventKind, GameEvent, Input, Status } from './types.ts';

export class Simulation {
  readonly layout: Layout;
  readonly field: Field;
  readonly rules: NightRules;
  readonly rng: Rng;
  readonly player: Player;
  readonly monster: Monster;
  readonly goats: Goat[];
  herds: Herd[];

  // Filled during a step. Whoever drives the game reads it and empties it.
  readonly events: GameEvent[] = [];
  status: Status = 'playing';
  time = 0;

  // Where the middle of the flashlight falls on the ground, or null while it is off.
  lightMiddle: Spot | null = null;

  private stepCount = 0;

  constructor(seed: number, night: number, layout: Layout = createLayout(seed, night)) {
    this.layout = layout;
    this.field = this.layout.field;
    this.rules = this.layout.rules;
    this.rng = new Rng(mixSeed(seed, night * 7919 + 13));
    this.player = new Player(this.layout.player.x, this.layout.player.z);
    this.monster = new Monster(this.layout.monster.x, this.layout.monster.z);
    this.goats = this.layout.goats.map((spot, id) => createGoat(id, spot.x, spot.z, this));
    this.herds = this.goats.map((goat) => new Herd(goat));
  }

  step(input: Input): void {
    if (this.status !== 'playing') return;

    const dt = CONFIG.time.step;
    this.time += dt;
    this.player.update(this, input, dt);
    this.lightMiddle = this.findLightMiddle();
    if (this.stepCount % CONFIG.time.thinkEvery === 0) this.think(dt * CONFIG.time.thinkEvery);
    this.stepCount++;

    // A copy is not needed here, because a herd is only removed by the herd that is being updated.
    for (let i = 0; i < this.herds.length; i++) this.herds[i]!.update(this, dt);
    this.monster.move(this, dt);
    this.checkEnd();
  }

  private think(dt: number): void {
    for (const herd of this.herds) {
      if (herd.state !== 'home') herd.checkLight(this);
    }

    this.monster.think(this, dt);
  }

  // Something solid ends the light early. Its middle is then in front of that, because goats would
  // walk into the dark behind it otherwise.
  private findLightMiddle(): Spot | null {
    const { player, field } = this;
    if (!player.lightOn) return null;

    const spot = { x: player.x, z: player.z };
    for (let ahead = CONFIG.light.middle; ahead > 0; ahead -= 0.5) {
      const x = player.x + Math.sin(player.facing) * ahead;
      const z = player.z + Math.cos(player.facing) * ahead;
      if (field.lightBetween(player.x, player.z, x, z) === 0) continue;

      spot.x = x;
      spot.z = z;
      break;
    }

    field.resolve(spot, CONFIG.goat.radius);
    return spot;
  }

  private checkEnd(): void {
    const { player, monster } = this;
    if (monster.catches(this) && !this.isPlayerSafe()) {
      this.status = 'caught';
      this.emit('caught', player.x, player.z, 1);
    } else if (this.herds.every((herd) => herd.state === 'home') && this.isPlayerHome()) {
      this.status = 'won';
      this.emit('won', player.x, player.z, 1);
    }
  }

  // QUESTIONS THE PARTS ASK EACH OTHER

  baseDistance(x: number, z: number): number {
    return distance(x, z, this.layout.base.x, this.layout.base.z);
  }

  isPlayerHome(): boolean {
    return this.baseDistance(this.player.x, this.player.z) < CONFIG.base.radius;
  }

  // The monster does not come into the warm light around the base.
  isPlayerSafe(): boolean {
    return this.baseDistance(this.player.x, this.player.z) < CONFIG.monster.baseRadius - 0.8;
  }

  isInPen(x: number, z: number): boolean {
    const { pen } = this.layout.base;
    return Math.abs(x - pen.x) < pen.halfWidth && Math.abs(z - pen.z) < pen.halfDepth - 0.3;
  }

  // How well the beam works on something round at this place, from 0 to 1. Light that is too faint
  // counts as none.
  beamOn(x: number, z: number, radius: number): number {
    const light = this.aimedLight(x, z, radius, CONFIG.light.range + radius);
    return light < CONFIG.light.weakest ? 0 : Math.min(1, light / CONFIG.light.strong);
  }

  // How much light the way to something round leaves, from 0 to 1, when the flashlight is aimed at
  // it from within the range. The range may be longer than the beam.
  aimedLight(x: number, z: number, radius: number, range: number): number {
    const { player } = this;
    if (!player.lightOn) return 0;

    const away = distance(player.x, player.z, x, z);
    if (away > range) return 0;

    const half = CONFIG.light.halfAngle * DEG + Math.atan2(radius, Math.max(away, 0.1));
    const turn = angleDelta(player.facing, headingOf(x - player.x, z - player.z));

    return Math.abs(turn) > half ? 0 : this.field.lightBetween(player.x, player.z, x, z);
  }

  isTall(x: number, z: number): boolean {
    return this.field.terrainAt(x, z) === TALL;
  }

  // CHANGES THE PARTS REPORT

  makeNoise(x: number, z: number, radius: number): void {
    if (radius > 0 && !this.isPlayerSafe()) this.monster.hear(this, x, z, radius);
  }

  removeHerd(herd: Herd): void {
    this.herds = this.herds.filter((other) => other !== herd);
  }

  emit(kind: EventKind, x: number, z: number, amount: number): void {
    this.events.push({ kind, x, z, terrain: this.field.terrainAt(x, z), amount });
  }
}
