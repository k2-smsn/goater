// A SHEPHERD THAT PLAYS BY ITSELF
// Used to play whole nights in tests and in a real browser. It searches with limited hearing,
// lights the goat, leads it home with the light, and goes dark in tall grass when the monster comes
// near. It is careful but not perfect.

import { CONFIG } from '../src/config.ts';
import { type Field, TALL } from '../src/sim/field.ts';
import type { Layout } from '../src/sim/layout/layout.ts';
import { angleDelta, clamp, DEG, distance, headingOf } from '../src/sim/maths.ts';
import { type Input, idleInput } from '../src/sim/types.ts';

export interface BotView {
  time: number;
  field: Field;
  layout: Pick<Layout, 'base' | 'home'>;
  rules: { battery: boolean };
  player: {
    x: number;
    z: number;
    facing: number;
    lightOn: boolean;
    hidden: boolean;
    battery: number;
  };
  monster: { x: number; z: number; state: string; speed: number };
  herds: {
    bar: number;
    awake: boolean;
    state: string;
    goats: { x: number; z: number; home: boolean }[];
  }[];
}

export interface BotSkill {
  // How far away the monster is noticed when it comes looking.
  caution: number;

  // Seconds between noticing and acting.
  reaction: number;

  // A bot that never hides shows what happens to a careless player.
  hides: boolean;
}

export const CAREFUL: BotSkill = { caution: 17, reaction: 0.35, hides: true };
export const SLOPPY: BotSkill = { caution: 10, reaction: 0.8, hides: true };
export const RECKLESS: BotSkill = { caution: 0, reaction: 0, hides: false };

type Goal = 'search' | 'light' | 'hide' | 'home';

// It keeps this far behind a goat that it leads, so the middle of the light is ahead of the goat.
const BEHIND = 3.5;

// The monster searches around the last place where it saw the light, so the bot goes at least this
// far from there to hide.
const FROM_LIGHT = 11;
const way = { x: 0, z: 0 };

export class Bot {
  goal: Goal = 'search';

  private readonly skill: BotSkill;
  private recharging = false;
  private lastGoat: { x: number; z: number } | null = null;
  private lastLight = { x: -99, z: -99 };
  private dangerFor = 0;
  private safeFor = 0;
  private hideSpot: { x: number; z: number } | null = null;
  private crawlUntil = 0;
  private sawAttack = false;
  private sweep: { x: number; z: number }[] = [];
  private stuckFor = 0;
  private lastX = 0;
  private lastZ = 0;
  private dodge = 1;

  constructor(skill: BotSkill = CAREFUL) {
    this.skill = skill;
  }

  decide(view: BotView, dt: number): Input {
    const input = idleInput();
    input.aim = view.player.facing;
    this.watchMonster(view, dt);
    if (this.goal === 'hide') this.hide(view, input);
    else this.work(view, input);

    this.unstick(view, input, dt);
    return input;
  }

  // DANGER

  private watchMonster(view: BotView, dt: number): void {
    if (!this.skill.hides) return;

    const { monster, player } = view;
    if (player.lightOn) this.lastLight = { x: player.x, z: player.z };

    const away = distance(monster.x, monster.z, player.x, player.z);
    const hunting = monster.state !== 'wander';
    const attacks = monster.state === 'stare' || monster.state === 'chase';
    const near = away < this.skill.caution * (attacks ? 1.6 : 1) && (hunting || away < 11);

    this.dangerFor = near ? this.dangerFor + dt : 0;
    this.safeFor = near ? 0 : this.safeFor + dt;

    const atBase = distance(player.x, player.z, view.layout.base.x, view.layout.base.z) < 9;
    if (this.goal !== 'hide' && this.dangerFor > this.skill.reaction && !atBase) {
      this.goal = 'hide';
      this.hideSpot = pickHidingPlace(view, this.lastLight);
      this.crawlUntil = 0;
    }

    // Being found again means the hiding place is no good any more.
    const found = attacks && !this.sawAttack && this.goal === 'hide';

    this.sawAttack = attacks;
    if (found) {
      this.hideSpot = pickHidingPlace(view, this.lastLight);
      this.crawlUntil = 0;
    }

    const clear = this.safeFor > 1.6 && away > 15;
    if (this.goal === 'hide' && (clear || atBase)) this.goal = 'search';
  }

  private hide(view: BotView, input: Input): void {
    const { player, monster } = view;
    if (player.lightOn) input.toggleLight = true;
    input.aim = headingOf(monster.x - player.x, monster.z - player.z);
    if (this.hideSpot === null) this.hideSpot = pickHidingPlace(view, this.lastLight);

    const spot = this.hideSpot;
    const left = distance(player.x, player.z, spot.x, spot.z);
    const inGrass = view.field.terrainAt(player.x, player.z) === TALL;

    if (left > 0.7) {
      walkTo(view, input, spot.x, spot.z);
      const deep = inGrass && left < 3 && distance(player.x, player.z, monster.x, monster.z) > 5;

      input.crouch = deep;
      input.run = !deep;

      return;
    }

    input.crouch = true;
    if (this.crawlUntil === 0) this.crawlUntil = view.time + 2.5;

    const away = distance(player.x, player.z, monster.x, monster.z);
    if (view.time < this.crawlUntil && away > 3) this.crawl(view, input);
  }

  // Creeping a little further after ducking makes the last known place wrong.
  private crawl(view: BotView, input: Input): void {
    const { player, monster, field } = view;
    const heading = headingOf(player.x - monster.x, player.z - monster.z);
    for (const turn of [60, -60, 20, -20, 100, -100]) {
      const h = heading + turn * DEG;
      const x = player.x + Math.sin(h) * 1.4;
      const z = player.z + Math.cos(h) * 1.4;
      if (field.terrainAt(x, z) !== TALL || field.isBlocked(x, z, 0.4)) continue;

      input.moveX = Math.sin(h);
      input.moveZ = Math.cos(h);

      return;
    }
  }

  // WORK

  private work(view: BotView, input: Input): void {
    const herds = view.herds.filter((herd) => herd.state !== 'home');
    const base = view.layout.base;

    if (herds.length === 0) {
      this.goal = 'home';
      this.setLight(view, input, false);
      walkTo(view, input, base.x, base.z + 2);

      return;
    }

    if (this.recharge(view, input)) return;

    const target = pickHerd(view, herds);
    const goat = target.goats.find((g) => !g.home)!;
    const away = distance(view.player.x, view.player.z, goat.x, goat.z);

    // A frozen goat only calls when the shepherd is this close.
    const known = target.awake || away < CONFIG.goat.bleatRadius;

    if (target.awake) this.lastGoat = { x: goat.x, z: goat.z };
    if (!known && this.lastGoat !== null) this.goBack(view, input, this.lastGoat);
    else if (!known) this.search(view, input);
    else this.lightGoat(view, input, goat, away, target.awake);
  }

  // Returns to where an awake goat was last seen.
  private goBack(view: BotView, input: Input, place: { x: number; z: number }): void {
    this.goal = 'search';
    this.setLight(view, input, false);
    walkTo(view, input, place.x, place.z);
    if (distance(view.player.x, view.player.z, place.x, place.z) < 3) this.lastGoat = null;
  }

  // Goes back to the base when the battery is empty, and leaves again when it is full.
  private recharge(view: BotView, input: Input): boolean {
    if (!view.rules.battery) return false;

    const { player, layout } = view;
    if (player.battery < 0.03) this.recharging = true;
    if (player.battery > 0.98) this.recharging = false;
    if (!this.recharging) return false;

    this.setLight(view, input, false);
    if (distance(player.x, player.z, layout.base.x, layout.base.z) > 4) {
      walkTo(view, input, layout.base.x, layout.base.z + 2);
    }

    return true;
  }

  // Walks a rough zigzag over the far part of the field and then looks beside the base, as a player
  // without any clue would.
  private search(view: BotView, input: Input): void {
    this.goal = 'search';
    if (this.sweep.length === 0) this.sweep = sweepPoints(view.field.size);

    const next = this.sweep[0]!;
    if (distance(view.player.x, view.player.z, next.x, next.z) < 6) this.sweep.shift();
    walkTo(view, input, next.x, next.z);
    this.setLight(view, input, false);
  }

  private lightGoat(
    view: BotView,
    input: Input,
    goat: { x: number; z: number },
    away: number,
    awake: boolean,
  ): void {
    this.goal = 'light';
    const { player, field } = view;

    // It goes closer until the light works at full strength, because light that is on for longer
    // draws the monster.
    const seen =
      field.lightBetween(player.x, player.z, goat.x, goat.z) > CONFIG.light.strong * 1.08;
    const inReach = away < CONFIG.light.range * 0.8 && seen;

    input.aim = headingOf(goat.x - player.x, goat.z - player.z);
    this.setLight(view, input, inReach);
    if (awake && seen && away < 9 && view.layout.home.direction(goat.x, goat.z, way)) {
      this.lead(view, input, goat);
      return;
    }

    if (away > 7 || !seen) walkTo(view, input, goat.x, goat.z, true);
    else if (away < 2.5) walkTo(view, input, player.x * 2 - goat.x, player.z * 2 - goat.z, true);

    if (awake && away > 9) input.run = true;
  }

  // Gets behind the goat and points the light past it on the way home, without letting the goat out
  // of the light.
  private lead(view: BotView, input: Input, goat: { x: number; z: number }): void {
    const { player } = view;
    const past = headingOf(goat.x + way.x * 2.5 - player.x, goat.z + way.z * 2.5 - player.z);
    const most = CONFIG.light.halfAngle * 0.8 * DEG;

    input.aim += clamp(angleDelta(input.aim, past), -most, most);
    const x = goat.x - way.x * BEHIND;
    const z = goat.z - way.z * BEHIND;

    if (distance(player.x, player.z, x, z) > 0.6) walkTo(view, input, x, z, true);
  }

  private setLight(view: BotView, input: Input, wanted: boolean): void {
    if (view.player.lightOn !== wanted) input.toggleLight = true;
  }

  // Slides sideways when it has been pushing against something.
  private unstick(view: BotView, input: Input, dt: number): void {
    const { x, z } = view.player;
    const pushing = Math.hypot(input.moveX, input.moveZ) > 0.5;
    const moved = distance(x, z, this.lastX, this.lastZ);

    this.stuckFor =
      pushing && moved < dt * 0.5 ? this.stuckFor + dt : Math.max(0, this.stuckFor - dt * 2);
    this.lastX = x;
    this.lastZ = z;
    if (this.stuckFor < 0.5) return;

    if (this.stuckFor > 1.5) {
      this.stuckFor = 0.5;
      this.dodge = -this.dodge;
    }

    const { moveX, moveZ } = input;
    input.moveX = moveZ * this.dodge;
    input.moveZ = -moveX * this.dodge;
  }
}

function pickHerd(view: BotView, herds: BotView['herds']): BotView['herds'][number] {
  const awake = herds.find((herd) => herd.awake);
  if (awake) return awake;

  const reach = (herd: BotView['herds'][number]) => {
    const goat = herd.goats.find((g) => !g.home)!;
    return distance(view.player.x, view.player.z, goat.x, goat.z);
  };

  return herds.reduce((best, herd) => (reach(herd) < reach(best) ? herd : best));
}

function sweepPoints(size: number): { x: number; z: number }[] {
  const points: { x: number; z: number }[] = [];
  let left = true;

  for (let z = size * 0.45; z < size - 6; z += 20) {
    points.push(
      { x: left ? size * 0.18 : size * 0.82, z },
      { x: left ? size * 0.82 : size * 0.18, z },
    );

    left = !left;
  }

  const z = size * 0.2;
  points.push(
    { x: left ? size * 0.18 : size * 0.82, z },
    { x: left ? size * 0.82 : size * 0.18, z },
  );

  return points;
}

// Prefers grass that is near and deep, not towards the monster, and away from the last light.
function pickHidingPlace(
  view: BotView,
  lastLight: { x: number; z: number },
): { x: number; z: number } {
  const { player, monster, field } = view;
  let best = { x: player.x, z: player.z };
  let bestScore = Infinity;

  for (let dz = -13; dz <= 13; dz++) {
    for (let dx = -13; dx <= 13; dx++) {
      const x = Math.floor(player.x) + dx + 0.5;
      const z = Math.floor(player.z) + dz + 0.5;
      if (field.terrainAt(x, z) !== TALL || field.isBlocked(x, z, 0.5)) continue;

      const away = distance(player.x, player.z, x, z);
      const fromMonster = distance(monster.x, monster.z, x, z);
      let depth = 0;

      for (const [ox, oz] of [
        [2, 0],
        [-2, 0],
        [0, 2],
        [0, -2],
      ] as const) {
        if (field.terrainAt(x + ox, z + oz) === TALL) depth++;
      }

      const tooNear = fromMonster < 9 ? 12 : 0;
      const searched = Math.max(0, FROM_LIGHT - distance(lastLight.x, lastLight.z, x, z)) * 1.6;
      const score = away - fromMonster * 0.55 - depth * 1.4 + tooNear + searched;
      if (score >= bestScore) continue;

      bestScore = score;
      best = { x, z };
    }
  }

  return best;
}

function walkTo(view: BotView, input: Input, x: number, z: number, keepAim = false): void {
  const { player, field } = view;
  const wanted = headingOf(x - player.x, z - player.z);
  let heading = wanted;

  for (const turn of [0, 25, -25, 50, -50, 80, -80, 110, -110]) {
    const h = wanted + turn * DEG;
    if (field.isBlocked(player.x + Math.sin(h) * 0.9, player.z + Math.cos(h) * 0.9, 0.36)) continue;
    if (field.isBlocked(player.x + Math.sin(h) * 1.7, player.z + Math.cos(h) * 1.7, 0.36)) continue;

    heading = h;
    break;
  }

  input.moveX = Math.sin(heading);
  input.moveZ = Math.cos(heading);
  if (!keepAim && Math.abs(angleDelta(input.aim, heading)) > 0.01) input.aim = heading;
}
