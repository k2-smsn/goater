// FOOTWORK
// Where the feet of the shepherd are. A foot that carries weight stays where it is on the ground,
// whatever the body does, and only rolls from the heel to the toes. Then it lifts, swings from the
// hip as the gait says, and lands where it will be needed next. After stopping or turning, the feet
// take small steps until the body stands well again. All places are in metres in the world, and all
// heights are above the ground under the feet.

import { CONFIG } from '../../config.ts';
import { angleDelta, clamp, lerp, smoothstep } from '../../sim/maths.ts';
import { ankleAhead, ankleUp, bootDepth, Gait, heelFor, legLength, type Swing } from './gait.ts';
import { BALL as BARE_BALL, SOLE as BARE_SOLE, SCALE } from './shepherdBody.ts';

export interface Walker {
  x: number;
  z: number;

  // The direction the body faces, and the direction the hips face while walking.
  facing: number;
  heading: number;
  vx: number;
  vz: number;

  // Whether the hips face away from where the body goes.
  backwards: boolean;

  // How many steps the legs took. The left foot lands on every even number. Slips is how far this
  // just jumped, because another step fits the feet better.
  paces: number;
  slips: number;
  paceLength: number;

  // Whether they run, from 0 to 1, and whether they are about to stand still.
  runs: number;
  stops: boolean;
}

export interface Joint {
  x: number;
  y: number;
  z: number;
}

// Where a foot stands, and the direction of its toes.
interface Place {
  x: number;
  z: number;
  yaw: number;
}

const SOLE = BARE_SOLE * SCALE;
const BALL = BARE_BALL * SCALE;

// Faster than this, the feet walk. Slower, they look for a place to rest.
const WALKS = 0.3;

// From this close to the place where the body will stop, in metres, one more step is enough. A foot
// in the air finishes its step then.
const LAST_STEP = 0.8;

// A whole step takes at least this many seconds in the air, and at most the second one when it is
// the last. On its way, a foot can be led to another place by so many metres in a second, and
// turned by so many radians.
const FASTEST_SWING = 0.24;
const SLOWEST_SWING = 0.42;
const REDIRECTS = 3;
const TURNS_IN_AIR = 12;

// A step that has come further than this ends the way it began, even when the shepherd turns round
// and walks backwards now.
const DECIDED = 0.25;

// Where in the round the foot in front is when a walk begins with both feet on the ground, and
// where it can be at first and at last when the other one is in the air already.
const BEGINS = 0.1;
const FITS = [0.1, 0.35] as const;

// Backwards, this share of the height of its heel is left when it lands, and a step that has not
// come further than this is a small one instead.
const TIPTOE = 0.35;
const JUST_BEGUN = 0.5;

// The other foot comes after once the body is slower than this, in metres per second, or once its
// heel is up this far, in radians, or before it pulls its hip lower than this, in metres.
const STANDS_AT = 1.2;
const HEEL_UP = 0.75;
const LOWEST = 0.84;

// How far apart the feet are, and how far one is ahead of the other while standing.
const APART = 0.105;
const STAGGER = 0.065;
const TOES_OUT = 0.22;

// How far from the middle the feet land in a walk and in a run, and how far the toes point out
// then.
const WALKS_WIDE = 0.07;
const RUNS_WIDE = 0.04;
const TOES_OUT_WALKING = 0.09;

// In a walk to the side, the hips do not turn far enough. The feet turn this much further, in
// radians, and the whole walk becomes lighter between these two angles that are still left.
const FEET_TURN = 0.35;
const TO_THE_SIDE = [0.25, 0.65] as const;

// Standing, the feet follow once the body has turned further than this, in radians. After a calm
// moment, less is enough.
const TURNS = 0.8;
const TURNS_CALM = 0.35;
const CALM_AFTER = 0.9;

// A foot takes another step when it is this far from where it should rest, to the side and along
// the foot in metres, and turned this far in radians.
const OFF_SIDE = 0.06;
const OFF_ALONG = 0.15;
const OFF_TURN = 0.3;

// The last step of a walk only has to end in this share of these distances.
const NEAR_ENOUGH = 0.8;

// A leg never gets straighter than this knee, in radians, and in the air it keeps the second one
// until it is about to land. A heel on the ground never comes up further than the last one.
const STRAIGHTEST = 0.05;
const STAYS_BENT = 0.28;
const STEEPEST = 1.15;
const LONGEST = legLength(STRAIGHTEST);

// A foot on the ground lifts early when the body is this much further past it than usual, or when
// it would pull the hips down this far, in metres. While it is this far ahead of the body, it
// stays.
const LATE = 0.03;
const DRAGS = 0.015;
const STILL_AHEAD = 0.15;

// It turns on its ball to where the body goes, and its heel comes up when it leaves the ground, at
// most this fast in radians per second.
const PIVOTS = 7;
const PUSHES = 15;

// A foot is lifted at least and at most this high for a small step on the spot.
const STEPS_UP = [0.03, 0.08] as const;

// The boot passes this far above the ground, and this far beside the other leg.
const CLEARS = 0.012;
const PASSES = 0.015;

// A step that should have begun less than this part of a round ago began between the last two
// frames.
const JUST_NOW = 0.12;

export class Foot {
  // 1 is the left foot and -1 the right one.
  readonly side: 1 | -1;

  // Where the ankle is when the foot lies flat, and the direction of the toes. On the ground, these
  // never change.
  x = 0;
  z = 0;
  yaw = 0;

  // Where the ankle is.
  readonly ankle: Joint = { x: 0, y: SOLE, z: 0 };

  // How far the heel is up, in radians, and how far the toes are bent up against the foot. Below 0,
  // the toes are up.
  pitch = 0;
  bend = 0;
  airborne = false;

  // How far a step has come, from 0 to 1, and how many seconds a whole one takes and how high it is
  // while standing.
  swing = 0;
  lasts = 0;
  rises = 0;

  // Whether it is in a step of a walk, and whether that step goes backwards, which stays so until
  // the foot is lifted again. The walk can end before the step does, and this is how far the step
  // had come then.
  strides = false;
  backwards = false;
  ended = 0;

  private fromBend = 0;

  // Where in the round of both legs it was lifted, and where the round was in the last picture.
  // Once the round is over, the foot is due on the ground, even when it needs a little longer.
  lifted = 0;

  private lastAt = 0;

  due = false;

  // Where its hip was in the last picture, while the foot is in the air.
  private readonly hung: Joint = { x: 0, y: 0, z: 0 };

  // How far the ankle is from the hip, seen from above, while the foot is in the air.
  private apart = 0;

  // How far the foot is from the way that it should take. It gets there before it lands.
  private readonly off = { x: 0, y: 0, z: 0, pitch: 0 };

  constructor(side: 1 | -1) {
    this.side = side;
  }

  lift(at: number, strides: boolean): void {
    this.airborne = true;
    this.strides = strides;
    this.swing = 0;
    this.lifted = at;
    this.lastAt = at;
    this.due = false;
    this.fromBend = this.bend;
  }

  // Joins a new walk while it is in the air. The round of that walk says how far its step has come.
  resume(at: number, grounded: number): void {
    this.lift(Math.min(at, grounded), true);
    this.slip(at - this.lifted);
  }

  // The round jumped by a part of itself.
  slip(by: number): void {
    const at = Math.max(0, this.lastAt + by + (this.due ? 1 : 0));
    this.due = at >= 1;
    this.lastAt = this.due ? at - 1 : at;
    if (this.due) return;

    this.lifted = Math.min(this.lifted, at);
    this.swing = (at - this.lifted) / Math.max(1 - this.lifted, 0.001);
  }

  // Goes along with its hip.
  follow(hip: Joint): void {
    const { ankle, hung } = this;
    ankle.x += hip.x - hung.x;
    ankle.y += hip.y - hung.y;
    ankle.z += hip.z - hung.z;
  }

  // Compares its place with the place where it should be on its way through the air.
  joins(way: Joint, pitch: number): void {
    const { ankle } = this;
    Object.assign(this.off, {
      x: ankle.x - way.x,
      y: ankle.y - way.y,
      z: ankle.z - way.z,
      pitch: this.pitch - pitch,
    });
  }

  // Goes on with the round that both legs share, from 0 to 1, but by no more than most of a step.
  // Returns whether the step is over.
  swingTo(at: number, most: number): boolean {
    if (at < this.lastAt) this.due = true;
    this.lastAt = at;

    const wanted = this.due ? 1 : (at - this.lifted) / Math.max(1 - this.lifted, 0.001);
    this.swing = Math.min(wanted, this.swing + most);

    return this.swing >= 1;
  }

  // Where in the round it is, going by how far its step has come.
  get at(): number {
    return lerp(this.lifted, 1, this.swing);
  }

  // Moves the ankle along its way through the air. What it was off at first gets less until it
  // lands. To the side and ahead, this has a limit in metres per second, and then the foot lands
  // somewhere else.
  fly(
    way: Joint,
    pitch: number,
    yaw: number,
    before: number,
    dt: number,
    hip: Joint,
    redirects = REDIRECTS,
  ): void {
    const { ankle, off, swing } = this;
    const left = (1 - smoothstep(0, 1, swing)) / Math.max(1 - smoothstep(0, 1, before), 0.0001);

    const share = Math.min(
      1,
      (redirects * dt) / Math.max(Math.hypot(off.x, off.z) * (1 - left), 0.0001),
    );

    const kept = 1 - (1 - left) * share;
    Object.assign(ankle, {
      x: way.x + off.x * kept,
      y: way.y + off.y * left,
      z: way.z + off.z * kept,
    });

    // The foot comes along when its leg gets too long.
    const reach = legLength(lerp(STAYS_BENT, STRAIGHTEST, smoothstep(0.75, 1, swing)));
    const gap = Math.hypot(ankle.x - hip.x, ankle.y - hip.y, ankle.z - hip.z);

    if (gap > reach) {
      for (const axis of ['x', 'y', 'z'] as const) {
        ankle[axis] = hip[axis] + ((ankle[axis] - hip[axis]) * reach) / gap;
      }
    }

    this.pitch = pitch + off.pitch * left;
    this.joins(way, pitch);

    const turned =
      1 - (1 - smoothstep(0.1, 0.9, swing)) / Math.max(1 - smoothstep(0.1, 0.9, before), 0.001);

    this.yaw += clamp(angleDelta(this.yaw, yaw) * turned, -TURNS_IN_AIR * dt, TURNS_IN_AIR * dt);

    // Going backwards, the toes touch the ground first and have to bend for that.
    this.bend =
      this.fromBend * (1 - smoothstep(0, 0.3, swing)) +
      Math.max(0, this.pitch) * smoothstep(0.6, 1, swing);

    ankle.y = Math.max(
      ankle.y,
      bootDepth(this.pitch, this.bend) + CLEARS * Math.sin(Math.PI * swing),
    );

    this.apart = Math.hypot(ankle.x - hip.x, ankle.z - hip.z);
    Object.assign(this.hung, hip);
  }

  // From here on, the foot stays where it is.
  land(): void {
    this.airborne = false;
    this.x = this.ankle.x - Math.sin(this.yaw) * ankleAhead(this.pitch);
    this.z = this.ankle.z - Math.cos(this.yaw) * ankleAhead(this.pitch);
  }

  // Turns on the ball of the foot, which stays where it is.
  pivot(yaw: number, most: number): void {
    const turned = this.yaw + clamp(angleDelta(this.yaw, yaw), -most, most);
    this.x += (Math.sin(this.yaw) - Math.sin(turned)) * BALL;
    this.z += (Math.cos(this.yaw) - Math.cos(turned)) * BALL;
    this.yaw = turned;
  }

  // Rolls over the ground. The heel comes up further when the leg cannot reach it any more.
  roll(pitch: number, hip: Joint): void {
    const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    const [offX, offZ] = [hip.x - this.x, hip.z - this.z];
    const [ahead, aside] = [offX * sin + offZ * cos, offX * cos - offZ * sin];

    this.pitch = pitch;
    const gap = Math.hypot(ahead - ankleAhead(pitch), aside, hip.y - ankleUp(pitch));

    if (gap > LONGEST && ahead > 0) {
      this.pitch = clamp(heelFor(ahead, aside, hip.y, LONGEST), pitch, STEEPEST);
    }

    this.bend = Math.max(0, this.pitch);
    const along = ankleAhead(this.pitch);

    this.ankle.x = this.x + sin * along;
    this.ankle.y = ankleUp(this.pitch);
    this.ankle.z = this.z + cos * along;
  }

  // The highest place for its hip where the leg still gets to the foot.
  highest(hip: Joint): number {
    if (this.airborne) return this.ankle.y + Math.sqrt(Math.max(0, LONGEST ** 2 - this.apart ** 2));

    const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    const [offX, offZ] = [hip.x - this.x, hip.z - this.z];
    const [ahead, aside] = [offX * sin + offZ * cos, offX * cos - offZ * sin];
    const pitch = ahead > 0 ? STEEPEST : this.pitch;
    const gap = ahead > 0 ? Math.max(0, ahead - ankleAhead(pitch)) : ahead - ankleAhead(pitch);

    return ankleUp(pitch) + Math.sqrt(Math.max(0, LONGEST ** 2 - gap ** 2 - aside ** 2));
  }
}

// How far the body still goes in one direction while it slows down, in metres. It can be asked for
// the next few seconds only.
function slides(speed: number, seconds = Infinity): number {
  const { acceleration } = CONFIG.player;
  const time = Math.min(seconds, Math.abs(speed) / acceleration);
  return Math.sign(speed) * (Math.abs(speed) - (acceleration * time) / 2) * time;
}

// How much of a distance is left after a part of it that does not matter.
function beyond(distance: number, allowed: number): number {
  return Math.sign(distance) * Math.max(0, Math.abs(distance) - allowed);
}

// Where a foot is in the round that both legs share, from 0 to 1. It lands at 0.
export function roundOf(side: 1 | -1, paces: number): number {
  return wrap((paces + (side < 0 ? 1 : 0)) / 2);
}

function wrap(turns: number): number {
  return turns - Math.floor(turns);
}

export class Footwork {
  readonly feet = [new Foot(1), new Foot(-1)] as const;
  readonly gait = new Gait();

  // The direction that the feet stand in.
  stands = 0;

  // Whether they walk, and whether that began or ended with this picture.
  walks = false;

  private changed = false;

  // The foot that is in front while standing. After a walk, it is the one that took the last step.
  private leads: 1 | -1 = 1;

  // Whether the shepherd walks backwards. Then the whole round is run the other way.
  private backwards = false;

  // The speed of the walk and its direction.
  private speed = 0;
  private goesX = 0;
  private goesZ = 1;

  // The direction the feet point in while walking.
  private toes = 0;
  private known = false;
  private lastPaces = 0;
  private lastX = 0;
  private lastZ = 0;
  private calm = 0;

  // Whether the feet are coming round after the body. They keep on until they caught up with it.
  private follows = false;
  private readonly way: Joint = { x: 0, y: 0, z: 0 };
  private readonly hip: Joint = { x: 0, y: 0, z: 0 };
  private readonly swing: Swing = { ahead: 0, up: 0, pitch: 0 };

  // The feet are put down in place with the next update.
  forget(): void {
    this.known = false;
  }

  // Puts a foot down at a place, for as long as something else moves it.
  put(foot: Foot, x: number, z: number, yaw: number): void {
    Object.assign(foot, { x, z, yaw, pitch: 0, bend: 0, airborne: false });
    Object.assign(foot.ankle, { x, y: SOLE, z });
  }

  // Finds out how the shepherd gets along. The hips need that before the feet can follow them.
  begin(body: Walker): void {
    const jumped = Math.hypot(body.x - this.lastX, body.z - this.lastZ) > 1.5;
    this.lastX = body.x;
    this.lastZ = body.z;
    if (!this.known || jumped) this.start(body);

    const speed = Math.hypot(body.vx, body.vz);

    // Once a walk is about to end, only a new one makes the feet walk again.
    const walks = speed > WALKS && !(body.stops && (!this.walks || this.isLastStep(body)));

    this.changed = walks !== this.walks;
    this.walks = walks;
    if (!walks) {
      if (this.changed && speed > WALKS) this.leads = this.last(body);
      return;
    }

    this.speed = speed;
    this.goesX = body.vx / speed;
    this.goesZ = body.vz / speed;
    this.backwards = body.backwards;

    const way = Math.atan2(this.goesX, this.goesZ) + (this.backwards ? Math.PI : 0);
    const slant = angleDelta(body.heading, way);

    this.toes = body.heading + clamp(slant, -FEET_TURN, FEET_TURN);
    this.gait.set(
      speed,
      body.paceLength,
      body.runs,
      smoothstep(...TO_THE_SIDE, Math.abs(slant)),
      this.backwards,
    );
  }

  // The last step of a walk already goes to the place where the body will stand. It is taken once
  // the other foot is close enough to that place to carry the body there. With both feet in the
  // air, it is the one that would go too far otherwise.
  private isLastStep(body: Walker): boolean {
    const [stopX, stopZ] = [body.x + slides(body.vx), body.z + slides(body.vz)];
    if (
      this.feet.some(
        (foot) => !foot.airborne && Math.hypot(foot.x - stopX, foot.z - stopZ) < LAST_STEP,
      )
    ) {
      return true;
    }

    const [left, right] = this.feet;
    if (!left.strides || !right.strides || !left.airborne || !right.airborne) return false;

    const next = left.swing > right.swing ? left : right;
    const { x, z } = this.lands(next, body, (1 - next.swing) * this.swingTime(next));

    return (x - stopX) * this.goesX + (z - stopZ) * this.goesZ > 0;
  }

  // How many seconds a whole step of a foot takes in the air.
  private swingTime(foot: Foot): number {
    return Math.min(SLOWEST_SWING, ((1 - foot.lifted) * this.gait.round) / this.speed);
  }

  // Where a step of the walk ends by itself, if it goes on for some seconds while the body slows
  // down.
  private lands(foot: Foot, body: Walker, seconds: number): { x: number; z: number } {
    const reach = this.gait.landsAt(foot.backwards);
    const wide = foot.side * this.wide;

    return {
      x: body.x + slides(body.vx, seconds) + this.goesX * reach + Math.cos(body.heading) * wide,
      z: body.z + slides(body.vz, seconds) + this.goesZ * reach - Math.sin(body.heading) * wide,
    };
  }

  // The foot that is behind the other one on the way that the body goes. It takes the first step.
  private behind(vx: number, vz: number): 1 | -1 {
    const [left, right] = this.feet;
    return (left.ankle.x - right.ankle.x) * vx + (left.ankle.z - right.ankle.z) * vz < 0 ? 1 : -1;
  }

  // The step that a new walk should begin in, so that both feet can go on from where they are. The
  // left foot lands at 0 and the right one at 1.
  fits(x: number, z: number, vx: number, vz: number): number {
    const { gait } = this;
    const [left, right] = this.feet;

    if (left.airborne === right.airborne) {
      const front = this.behind(vx, vz) > 0 ? 1 : 0;
      return front + (left.airborne ? 1 - BEGINS : BEGINS) * 2;
    }

    const stands = left.airborne ? right : left;
    const passed =
      ((x - stands.x) * vx + (z - stands.z) * vz) / Math.max(Math.hypot(vx, vz), 0.001);

    return (
      (stands === left ? 0 : 1) + clamp((passed + gait.landsAt(false)) / gait.round, ...FITS) * 2
    );
  }

  // How many steps further a walk is when its way has turned. A foot on the ground that was behind
  // the body can be ahead of it then, as if it had just landed.
  turned(x: number, z: number, vx: number, vz: number): number {
    const { gait, lastPaces } = this;
    const speed = Math.hypot(vx, vz);
    if (speed < WALKS) return 0;

    let [closest, further] = [Infinity, 0];
    for (const foot of this.feet) {
      const middle = Math.abs(roundOf(foot.side, lastPaces) - gait.grounded / 2);
      if (foot.airborne || middle > closest) continue;

      closest = middle;
      further = (x - foot.x) * (vx / speed - this.goesX) + (z - foot.z) * (vz / speed - this.goesZ);
    }

    return (further * 2) / gait.round;
  }

  // The foot that will be in front when the body has stopped. The one in the air takes the last
  // step.
  private last(body: Walker): 1 | -1 {
    const flies = this.feet.find((foot) => foot.airborne);
    const side = flies ? flies.side : -this.behind(body.vx, body.vz);
    return (this.backwards ? -side : side) as 1 | -1;
  }

  // Where a foot is in the round of the gait. Backwards, it lands where it would leave the ground
  // otherwise.
  at(side: 1 | -1, paces: number): number {
    const at = roundOf(side, paces);
    return this.backwards ? wrap(this.gait.grounded - at) : at;
  }

  // How far the body has moved past a foot.
  private passed(foot: Foot, body: { x: number; z: number }): number {
    return (body.x - foot.x) * this.goesX + (body.z - foot.z) * this.goesZ;
  }

  // Whether a foot stays on the ground until the next picture.
  stays(foot: Foot, body: { x: number; z: number }, paces: number): boolean {
    return (
      !foot.airborne &&
      (!this.walks ||
        roundOf(foot.side, paces) < this.gait.grounded ||
        this.passed(foot, body) < -STILL_AHEAD)
    );
  }

  // Moves the feet, once the place of both hips is known.
  update(body: Walker, hips: readonly [Joint, Joint], dt: number): void {
    if (this.walks) this.walk(body, hips, dt);
    else this.rest(body, hips, dt);

    this.lastPaces = body.paces;
  }

  private start(body: Walker): void {
    this.known = true;
    this.stands = body.facing;
    for (const foot of this.feet) {
      const { x, z, yaw } = this.restingPlace(foot, body);
      this.put(foot, x, z, yaw);
    }
  }

  private walk(body: Walker, hips: readonly [Joint, Joint], dt: number): void {
    const { gait, hip, goesX, goesZ, toes } = this;
    this.stands = body.heading;
    this.calm = 0;
    this.lastPaces = this.changed ? body.paces : this.lastPaces + body.slips;

    this.feet.forEach((foot, i) => {
      const at = roundOf(foot.side, body.paces);

      // Where the hip was when the body was some metres back. Steps begin and end between two
      // frames.
      const back = (metres: number) =>
        Object.assign(hip, {
          x: hips[i]!.x - goesX * metres,
          y: hips[i]!.y,
          z: hips[i]!.z - goesZ * metres,
        });

      if (foot.airborne) {
        // When the walk turns or gets faster, the foot has another way than before. It goes over to
        // that little by little.
        if (this.changed) foot.resume(at, gait.grounded);
        else foot.slip(body.slips / 2);

        if (this.changed || foot.swing < DECIDED) foot.backwards = this.backwards;
        foot.follow(back(0));
      } else {
        // After a start or a turn, a foot does not stand where the gait has it, so it can be left
        // behind before its time.
        if (this.changed) foot.backwards = this.backwards;

        const passed = this.passed(foot, body);
        const drags =
          passed > 0.2 &&
          foot.highest(hips[i]!) < gait.hipHeight(this.at(foot.side, body.paces)) - DRAGS;

        if (
          !this.stays(foot, body, body.paces) ||
          passed > gait.leavesAt(foot.backwards) + LATE ||
          drags
        ) {
          const since = at - gait.grounded;
          const began = since > 0 && since < JUST_NOW ? gait.grounded : at;

          back((at - began) * gait.round);
          foot.roll(
            clamp(
              this.rolls(foot, began),
              foot.pitch - PUSHES * dt,
              Math.max(0, foot.pitch) + PUSHES * dt,
            ),
            hip,
          );

          foot.lift(began, true);
          foot.backwards = this.backwards;
        }
      }

      if (foot.airborne) {
        this.findWay(foot, body);
        foot.joins(this.way, this.swing.pitch);

        const before = foot.swing;
        const late = foot.due;
        const lands = foot.swingTo(at, dt / FASTEST_SWING);

        back(lands && !late ? at * gait.round : 0);
        this.findWay(foot, body);
        foot.fly(this.way, this.swing.pitch, toes + foot.side * TOES_OUT_WALKING, before, dt, hip);
        if (!lands) return;

        foot.land();
        if (!late) this.lastPaces = body.paces - at * 2;
      }

      foot.pivot(toes + foot.side * TOES_OUT_WALKING, PIVOTS * dt);
      const off = foot.pitch - this.rolls(foot, roundOf(foot.side, this.lastPaces));
      const pitch = this.rolls(foot, at) + off * Math.exp(-dt * 20);

      // A foot that stood flat before the walk began does not roll as if it had just landed.
      foot.roll(
        foot.backwards
          ? Math.min(pitch, Math.max(0, foot.pitch))
          : Math.max(pitch, Math.min(0, foot.pitch)),
        hips[i]!,
      );
    });
  }

  // How far the heel should be up at a place in the round. Backwards, the round is run the other
  // way.
  private rolls(foot: Foot, at: number): number {
    const { gait } = this;
    const place = clamp(at, 0, gait.grounded);
    return gait.pitch(foot.backwards ? gait.grounded - place : place);
  }

  // Works out where a foot in the air should be. It hangs from the hip, but leaves the ground and
  // lands exactly on it, also when the hips are not as high as in a steady walk.
  private findWay(foot: Foot, body: Walker): void {
    const { gait, way, swing, hip, goesX, goesZ } = this;
    const part = foot.backwards ? 1 - foot.swing : foot.swing;
    const sense = foot.backwards ? -1 : 1;
    const [sideX, sideZ] = [Math.cos(body.heading), -Math.sin(body.heading)];

    gait.swing(part, swing);

    // Under the hip at first, and in the end the foot comes down closer to the middle.
    const aside = foot.side * this.wide - ((hip.x - body.x) * sideX + (hip.z - body.z) * sideZ);
    const inwards =
      aside * smoothstep(0.3, 1, foot.swing) + foot.side * PASSES * Math.sin(Math.PI * foot.swing);

    way.x = hip.x + goesX * sense * swing.ahead + sideX * inwards;
    way.z = hip.z + goesZ * sense * swing.ahead + sideZ * inwards;

    const planned = gait.hipHeight(foot.backwards ? wrap(gait.grounded - foot.at) : foot.at);
    way.y =
      hip.y +
      swing.up +
      (planned - hip.y) * (1 - smoothstep(0, 0.5, part) + smoothstep(0.5, 1, part));
  }

  // How far from the middle the feet land.
  private get wide(): number {
    return lerp(WALKS_WIDE, RUNS_WIDE, smoothstep(1.6, 4, this.speed));
  }

  // Ends the step of a foot that was in the air when the walk ended. It keeps swinging as before,
  // but is led to a place where it can stay. Shortly before landing there is no time for that, so
  // another step has to follow.
  private finish(foot: Foot, body: Walker, joint: Joint, place: Place, dt: number): void {
    const { gait, way, hip, swing } = this;
    if (this.changed) {
      foot.ended = foot.swing;
      foot.lasts = this.swingTime(foot);
    }

    const before = foot.swing;
    foot.swing = Math.min(1, before + dt / foot.lasts);

    // How far the step would end from where the foot can stay, along the foot and to the side.
    const lands = this.lands(foot, body, (1 - foot.swing) * foot.lasts);
    const [sin, cos] = [Math.sin(this.stands), Math.cos(this.stands)];
    const [offX, offZ] = [place.x - lands.x, place.z - lands.z];
    const aside = beyond(offX * cos - offZ * sin, OFF_SIDE * NEAR_ENOUGH);
    const along = beyond(offX * sin + offZ * cos, OFF_ALONG * NEAR_ENOUGH);
    const most = REDIRECTS * (1 - foot.ended) * foot.lasts;
    const done = smoothstep(foot.ended, 1, foot.swing);
    const share = Math.min(1, most / Math.max(Math.hypot(aside, along), 0.001)) * done;

    Object.assign(hip, joint);
    this.findWay(foot, body);
    way.x += (aside * cos + along * sin) * share;
    way.z += (along * cos - aside * sin) * share;

    // The step is shorter, so a foot that lands on its toes has its heel lower, unless it was about
    // to land already.
    const tip = Math.max(0, gait.pitch(foot.backwards ? gait.grounded : 0));
    const lower = tip * lerp(1, TIPTOE, Math.min(1, (1 - foot.ended) * 2));

    way.y += (ankleUp(lower) - ankleUp(tip)) * done;
    foot.fly(way, swing.pitch + (lower - tip) * done, place.yaw, before, dt, joint);
    if (foot.swing === 1) foot.land();
  }

  private restingPlace(foot: Foot, body: Walker): Place {
    const [sin, cos] = [Math.sin(this.stands), Math.cos(this.stands)];
    const [wide, ahead] = [foot.side * APART, foot.side * this.leads * STAGGER];

    // While the body slows down, this is where it will be then.
    const [x, z] = [body.x + slides(body.vx), body.z + slides(body.vz)];

    return {
      x: x + cos * wide + sin * ahead,
      z: z - sin * wide + cos * ahead,
      yaw: this.stands + foot.side * TOES_OUT,
    };
  }

  private rest(body: Walker, hips: readonly [Joint, Joint], dt: number): void {
    const { way } = this;
    const turned = angleDelta(this.stands, body.facing);

    this.calm = Math.abs(turned) > TURNS_CALM ? this.calm + dt : 0;
    if (Math.abs(turned) > TURNS || this.calm > CALM_AFTER) this.follows = true;
    if (this.follows) this.stands = body.facing;

    const speed = Math.max(Math.abs(body.vx), Math.abs(body.vz));
    const places = this.feet.map((foot) => this.restingPlace(foot, body));

    const off = this.feet.map((foot, i) => {
      const [sin, cos] = [Math.sin(this.stands), Math.cos(this.stands)];
      const [x, z] = [places[i]!.x - foot.x, places[i]!.z - foot.z];
      const turn = Math.abs(angleDelta(foot.yaw, places[i]!.yaw));

      const rests =
        Math.abs(x * cos - z * sin) < OFF_SIDE &&
        Math.abs(x * sin + z * cos) < OFF_ALONG &&
        turn < OFF_TURN;

      return rests ? 0 : Math.hypot(x, z) + turn * 0.2;
    });

    // One foot after the other, the one that is further away first. While the body still moves, the
    // second one waits as long as its leg allows it.
    const next = off[0]! >= off[1]! ? 0 : 1;
    const stand = this.feet.every((foot) => !foot.airborne);

    if (stand && off[next]! === 0) this.follows = false;
    this.feet.forEach((foot, i) => {
      if (!foot.airborne) {
        const comes = stand && i === next && (speed < STANDS_AT || foot.pitch > HEEL_UP);
        if (off[i]! > 0 && (comes || foot.highest(hips[i]!) < LOWEST)) {
          this.stepTo(foot, places[i]!, lerp(0.32, 0.22, clamp(off[i]! / 0.4, 0, 1)));
        }
      }

      if (!foot.airborne) {
        foot.roll(foot.pitch * Math.exp(-dt * 14), hips[i]!);
        return;
      }

      if (this.changed && foot.backwards && foot.swing < JUST_BEGUN) {
        this.stepTo(foot, places[i]!, 0.3);
      }

      if (foot.strides) {
        this.finish(foot, body, hips[i]!, places[i]!, dt);
        return;
      }

      const { x, z, yaw } = places[i]!;
      const before = foot.swing;

      foot.swing = Math.min(1, before + dt / foot.lasts);
      Object.assign(way, {
        x,
        y: SOLE + foot.rises * Math.sin(Math.PI * foot.swing ** 0.8) ** 2,
        z,
      });

      foot.fly(
        way,
        foot.rises * 4 * Math.sin(Math.PI * clamp(foot.swing / 0.8, 0, 1)),
        yaw,
        before,
        dt,
        hips[i]!,
        Infinity,
      );

      if (foot.swing < 1) return;

      foot.land();
      foot.roll(0, hips[i]!);
    });
  }

  // Lifts a foot for a small step to a place.
  private stepTo(foot: Foot, place: Place, seconds: number): void {
    foot.lift(0, false);
    foot.lasts = seconds;

    foot.rises = clamp(
      Math.hypot(place.x - foot.ankle.x, place.z - foot.ankle.z) * 0.3,
      ...STEPS_UP,
    );

    foot.joins(Object.assign(this.way, { x: place.x, y: SOLE, z: place.z }), 0);
  }
}
