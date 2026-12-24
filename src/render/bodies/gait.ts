// THE GAIT
// How the legs of the shepherd move while they walk, jog or run. A round is one step with each
// foot. Every foot goes through it from 0, where it lands, to 1, where it lands again. The leg that
// carries the body decides how high the hips are, so its knee is only as soft as that of a real
// person, and a leg in the air swings from the hips. All lengths are in metres in the world, and
// the hips are measured above the ground.

import { clamp, DEG, lerp, smoothstep } from '../../sim/maths.ts';
import * as body from './shepherdBody.ts';

const THIGH = body.THIGH * body.SCALE;
const SHANK = body.SHANK * body.SCALE;
const SOLE = body.SOLE * body.SCALE;
const HEEL = body.HEEL * body.SCALE;
const BALL = body.BALL * body.SCALE;
const TOES = body.TOES * body.SCALE;
const BENDS_AT = body.BENDS_AT * body.SCALE;
const HIP = body.HIP * body.SCALE;
const GRAVITY = 9.8;

// Between two steps, a run flies this many times as high as it would have to, so that its spring
// can be seen from far above. It never gets higher than this, also when something stops the body in
// the middle of a leap.
const SPRINGY = 2;
const HIGHEST = 0.045;

// How a leg moves in one way of getting along. All angles are in degrees.
interface Manner {
  // How far ahead of the hip the knee is, and how far the knee bends, while the foot is in the air.
  // The first number is for the moment when it leaves the ground, the last one for the moment when
  // it lands, and the others are evenly between them.
  thigh: readonly number[];
  knee: readonly number[];

  // How far the knee bends while the leg carries the body, from landing to leaving the ground.
  carries: readonly number[];

  // How far the toes are up when the foot lands, and how far the heel is up when the foot leaves
  // the ground. The heel starts to rise after this share of the time on the ground.
  strike: number;
  push: number;
  rises: number;
}

const WALK: Manner = {
  thigh: [-20, -15, -6, 5, 15, 22, 27, 29, 28, 26, 24],
  knee: [16, 34, 50, 60, 63, 59, 49, 34, 19, 8, 4],
  carries: [4, 15, 12, 7, 6, 16],
  strike: 18,
  push: 52,
  rises: 0.55,
};

const JOG: Manner = {
  thigh: [-21, -21, -15, -4, 9, 21, 30, 34, 34, 30, 25],
  knee: [17, 32, 54, 75, 87, 88, 77, 57, 35, 18, 13],
  carries: [14, 38, 46, 45, 34, 15],
  strike: 8,
  push: 56,
  rises: 0.35,
};

const RUN: Manner = {
  thigh: [-25, -27, -21, -6, 14, 33, 46, 51, 48, 39, 29],
  knee: [15, 40, 71, 97, 112, 112, 97, 71, 42, 21, 13],
  carries: [14, 39, 50, 49, 38, 14],
  strike: 3,
  push: 60,
  rises: 0.25,
};

// The speeds in metres per second that a jog and a run belong to. Somebody who starts to run walks
// at first, between these two.
const JOGS_AT = 3;
const RUNS_AT = 5.4;
const WALKS_AT_FIRST = [1.4, 2.6] as const;

// Nobody kicks their heels up while running backwards, so only this share of the full run is left
// there.
const FAST_BACKWARDS = 0.25;

// Legs do not reach as far to the side, so such a walk is part of a jog.
const LIGHTER_ASIDE = 0.4;

// A round of this length has the full movements of a walk. Shorter ones have less of them.
const FULL_WALK = 1.55;

// A foot never lands further ahead of the body than this, and never stays further behind it than
// this.
const LONGEST_REACH = 0.49;
const LONGEST_PUSH = 0.6;

// A foot in the air hangs down a little, in radians.
const DROOP = 0.24;

// The hips are averaged over this part of a round, so they pass from one leg to the other without a
// jerk.
const SMOOTHED = 0.042;

// THE LEG AND THE FOOT

// The distance from the hip to the ankle with a bent knee, which is given in radians.
export function legLength(knee: number): number {
  return Math.sqrt(THIGH ** 2 + SHANK ** 2 + 2 * THIGH * SHANK * Math.cos(knee));
}

// A foot rolls over the ground from the heel to the ball. A pitch above 0 means that the heel is
// up, and below 0 that the toes are up. These two say how far ahead of its place above the flat
// foot the ankle is then, and how high.
export function ankleAhead(pitch: number): number {
  return pitch > 0
    ? BALL * (1 - Math.cos(pitch)) + (SOLE - BENDS_AT) * Math.sin(pitch)
    : HEEL * (Math.cos(pitch) - 1) + SOLE * Math.sin(pitch);
}

export function ankleUp(pitch: number): number {
  return pitch > 0
    ? BENDS_AT + (SOLE - BENDS_AT) * Math.cos(pitch) + BALL * Math.sin(pitch)
    : SOLE * Math.cos(pitch) - HEEL * Math.sin(pitch);
}

// How far below the ankle the lowest point of the boot is. Bend is how far the toes are bent up
// against the foot.
export function bootDepth(pitch: number, bend: number): number {
  const ball = (SOLE - BENDS_AT) * Math.cos(pitch) + BALL * Math.sin(pitch) + BENDS_AT;
  const toes = ball + (TOES - BALL) * Math.sin(pitch - bend);
  const heel = SOLE * Math.cos(pitch) - HEEL * Math.sin(pitch);

  return Math.max(ball, toes, heel);
}

// How far the heel has to come up until a leg of this length gets from the hip to the ankle. The
// hip is given by how far ahead of the flat foot it is, how far to the side, and how high.
export function heelFor(ahead: number, aside: number, up: number, length: number): number {
  const lever = Math.hypot(BALL, SOLE - BENDS_AT);
  const [x, y] = [ahead - BALL, up - BENDS_AT];
  const gap = Math.hypot(x, y);
  const turned = Math.acos(
    clamp((length ** 2 - aside ** 2 - gap ** 2 - lever ** 2) / (2 * lever * gap), -1, 1),
  );

  return turned - Math.atan2(y, x) - Math.atan2(SOLE - BENDS_AT, BALL);
}

// A smooth line through numbers that are evenly apart, read at a place from 0 to 1.
function along(numbers: readonly number[], at: number): number {
  const last = numbers.length - 1;
  const place = clamp(at, 0, 1) * last;
  const from = Math.min(last - 1, Math.floor(place));
  const t = place - from;

  const [a, b, c, d] = [
    numbers[Math.max(0, from - 1)]!,
    numbers[from]!,
    numbers[from + 1]!,
    numbers[Math.min(last, from + 2)]!,
  ];

  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

// Where the ankle of a leg in the air is, measured from its hip, and how far its toes point down.
export interface Swing {
  ahead: number;
  up: number;
  pitch: number;
}

// THE GAIT FOR A SPEED

export class Gait {
  // How far the body moves in a round, and the share of it that a foot is on the ground.
  round = 1;
  grounded = 0.6;

  // How far the hips turn and tip with every step, in radians.
  turns = 0;
  tips = 0;

  private speed = -1;
  private runs = -1;
  private aside = -1;
  private backwards = false;

  // How far ahead of the body a foot lands in a walk that goes ahead.
  private lands = 0;
  private strike = 0;
  private push = 0;
  private rises = 0;

  // How far the heel is up at the moment when the other foot lands, and how high a run flies
  // between two steps.
  private heelAtLanding = 0;
  private flight = 0;
  private readonly thigh: number[] = [];
  private readonly knee: number[] = [];
  private readonly carries: number[] = [];
  private readonly leaves: Swing = { ahead: 0, up: 0, pitch: 0 };
  private readonly arrives: Swing = { ahead: 0, up: 0, pitch: 0 };

  constructor() {
    this.set(1.5, 0.74, 0);
  }

  // The pace is the length of one step, runs is 0 for walking and 1 for running, and aside goes
  // from 0 for a walk ahead to 1 for a walk to the side.
  set(speed: number, pace: number, runs: number, aside = 0, backwards = false): void {
    if (
      speed === this.speed &&
      pace * 2 === this.round &&
      runs === this.runs &&
      aside === this.aside &&
      backwards === this.backwards
    ) {
      return;
    }

    this.speed = speed;
    this.runs = runs;
    this.aside = aside;
    this.backwards = backwards;
    this.round = pace * 2;

    const walks = 1 - smoothstep(...WALKS_AT_FIRST, speed) * lerp(runs, 1, aside * LIGHTER_ASIDE);
    const fast =
      clamp((speed - JOGS_AT) / (RUNS_AT - JOGS_AT), 0, 1) * (backwards ? FAST_BACKWARDS : 1);
    const whole = clamp(this.round / FULL_WALK, 0.35, 1);
    const mix = (walk: number, jog: number, run: number) => lerp(lerp(jog, run, fast), walk, walks);

    for (let i = 0; i < WALK.thigh.length; i++) {
      this.thigh[i] = mix(WALK.thigh[i]! * whole, JOG.thigh[i]!, RUN.thigh[i]!) * DEG;
      this.knee[i] = mix(WALK.knee[i]! * lerp(0.5, 1, whole), JOG.knee[i]!, RUN.knee[i]!) * DEG;
    }

    for (let i = 0; i < WALK.carries.length; i++) {
      this.carries[i] =
        mix(lerp(5, WALK.carries[i]!, whole), JOG.carries[i]!, RUN.carries[i]!) * DEG;
    }

    this.grounded = lerp(
      lerp(0.385, 0.293, (speed - JOGS_AT) / (RUNS_AT - JOGS_AT)),
      Math.max(0.51, 0.66 - 0.05 * speed),
      walks,
    );

    this.lands = Math.min(LONGEST_REACH, this.round * mix(0.23, 0.13, 0.11));
    this.grounded = Math.min(this.grounded, (this.lands + LONGEST_PUSH) / this.round);
    this.strike = mix(WALK.strike * whole, JOG.strike, RUN.strike) * DEG;
    this.push = mix(WALK.push, JOG.push, RUN.push) * DEG;
    this.rises = mix(WALK.rises, JOG.rises, RUN.rises);

    const swings = clamp((speed - 1.4) / 4, 0, 1);
    this.turns = lerp(0.13, 0.25, swings) * whole;
    this.tips = lerp(0.085, 0.06, swings) * whole;

    this.flight = Math.min(
      HIGHEST,
      SPRINGY *
        (GRAVITY / 8) *
        ((Math.max(0, 0.5 - this.grounded) * this.round) / Math.max(speed, 0.1)) ** 2,
    );

    // Walking, the hips sink until the other foot can land, and the heel comes up just as far as
    // that needs.
    this.heelAtLanding =
      this.grounded > 0.5
        ? Math.max(
            0,
            heelFor(
              -this.spot(0.5),
              0,
              this.carried(0, -this.strike) + this.tip(0.5),
              legLength(this.bend(0.5)),
            ),
          )
        : 0;

    this.meet(this.leaves, this.grounded, 0);
    this.meet(this.arrives, 0, 1);
  }

  // How far the body has moved past a foot when it leaves the ground, and how far ahead of the body
  // the foot lands. Backwards, both change places.
  leavesAt(backwards: boolean): number {
    return backwards ? this.lands : this.round * this.grounded - this.lands;
  }

  landsAt(backwards: boolean): number {
    return this.leavesAt(!backwards);
  }

  // How far the heel is up, or the toes below 0, while the foot is on the ground.
  pitch(at: number): number {
    const part = at / this.grounded;
    if (part < this.rises) return -this.strike * (1 - smoothstep(0, 0.2, part));
    if (this.grounded <= 0.5) {
      return this.push * Math.min(1, (part - this.rises) / (1 - this.rises)) ** 1.5;
    }

    const before = this.rises * this.grounded;
    if (at <= 0.5) return this.heelAtLanding * ((at - before) / (0.5 - before)) ** 2;

    return Math.max(
      this.heelAtLanding,
      heelFor(-this.spot(at), 0, this.settled(at) + this.tip(at), legLength(this.bend(at))),
    );
  }

  // How high the middle of the hips is.
  height(at: number): number {
    return (this.settled(at - SMOOTHED) + 2 * this.settled(at) + this.settled(at + SMOOTHED)) / 4;
  }

  // How high the hip of one leg is, which is not the same on both sides because the hips tip.
  hipHeight(at: number): number {
    return this.height(at) + this.tip(at);
  }

  // The way of a foot through the air. Part goes from 0 to 1.
  swing(part: number, result: Swing): Swing {
    const { leaves, arrives } = this;
    const [off, on] = [1 - smoothstep(0, 0.6, part), smoothstep(0.4, 1, part)];

    this.hang(part, result);
    result.pitch +=
      leaves.pitch * (1 - smoothstep(0, 0.5, part)) +
      arrives.pitch * smoothstep(0.5, 1, part) +
      DROOP * Math.sin(Math.PI * clamp(part / 0.65, 0, 1)) ** 2;

    result.ahead += leaves.ahead * off + arrives.ahead * on;
    result.up += leaves.up * off + arrives.up * on;

    return result;
  }

  // A leg that only follows its angles, with the foot at a right angle to the shin.
  private hang(part: number, result: Swing): void {
    const thigh = along(this.thigh, part);
    const shin = thigh - along(this.knee, part);

    result.ahead = THIGH * Math.sin(thigh) + SHANK * Math.sin(shin);
    result.up = -THIGH * Math.cos(thigh) - SHANK * Math.cos(shin);
    result.pitch = -shin;
  }

  // How far a leg that follows its angles is from where it leaves the ground or lands.
  private meet(result: Swing, at: number, part: number): void {
    const pitch = this.pitch(at);
    this.hang(part, result);
    result.ahead = this.spot(at) + ankleAhead(pitch) - result.ahead;
    result.up = ankleUp(pitch) - this.hipHeight(at) - result.up;
    result.pitch = pitch - result.pitch;
  }

  // How far ahead of its hip a foot on the ground is. The hip of a leg moves ahead with it when the
  // hips turn.
  private spot(at: number): number {
    return this.lands - at * this.round - HIP * Math.sin(this.turns) * Math.cos(at * Math.PI * 2);
  }

  private tip(at: number): number {
    return HIP * Math.sin(this.tips) * Math.sin(at * Math.PI * 2);
  }

  private bend(at: number): number {
    return along(this.carries, at / this.grounded);
  }

  // How high the leg that is on the ground holds the hips.
  private carried(at: number, pitch: number): number {
    const ahead = this.spot(at) + ankleAhead(pitch);
    return (
      ankleUp(pitch) +
      Math.sqrt(Math.max(0.01, legLength(this.bend(at)) ** 2 - ahead ** 2)) -
      this.tip(at)
    );
  }

  // The same for every moment. The leg that landed last carries the hips, and between two steps of
  // a run they fly.
  private settled(at: number): number {
    const since = ((at % 0.5) + 0.5) % 0.5;
    if (since <= this.grounded) return this.carried(since, this.pitch(since));

    const part = (since - this.grounded) / (0.5 - this.grounded);
    return (
      lerp(this.carried(this.grounded, this.push), this.carried(0, -this.strike), part) +
      this.flight * 4 * part * (1 - part)
    );
  }
}
