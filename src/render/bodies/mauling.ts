// THE MAULING
// What the picture shows after the monster has caught the shepherd. The rules of the night have
// stopped by then, so this has a clock of its own. The monster leaps and throws the shepherd on
// their back, and the flashlight and the hat roll away. It crouches beside them, strikes, claws and
// bites, slams them on the ground, and drags them off as it gets dark. There is no blood.

import type { Spot } from '../../sim/layout/layout.ts';
import { clamp, DEG, headingOf, lerp, smoothstep } from '../../sim/maths.ts';

// When each strike lands, in seconds after the catch, and which hand it is. The sound has its blows
// at the same times.
export const STRIKES = [
  [0.62, 0],
  [0.9, 1],
  [1.16, 0],
  [1.42, 1],
  [1.76, 0],
] as const;

const LEAP = 0.28;
const LIFTING = 0.13;
const FALLING = 0.06;
const HELD = 0.08;

// When its head snaps down between the strikes, in seconds after the catch.
export const BITES = [0.77, 1.04, 1.3] as const;

// Before the last strike it grabs the shepherd with both hands and lifts them, and then it slams
// them down.
const GRAB = 1.5;
const SLAM = STRIKES[STRIKES.length - 1]![0];

// The fall and every strike shake the picture this much, and the slam shakes it most.
const SHAKES = { fall: 1, strike: 0.9, slam: 1.4 };
const FALL_AT = 0.44;

// The light of the fallen flashlight goes out, and then the whole picture gets dark.
const LIGHT_OUT = 1.9;
const DARK_FROM = 2;
const DARK_AT = 2.6;

// How far the flashlight and the hat land from the shepherd, in metres.
const TORCH_AWAY = 2;
const HAT_AWAY = 1.35;

// The monster crouches beside the shepherd and turns to the chest, which is this far from their
// hips. It keeps this gap.
const CHEST_AT = 0.6;
const BESIDE = 0.7;

// How far it drags the shepherd away at the end, in metres.
const DRAG = 0.9;

// Something that leaves the body and lands on the ground. Free goes from 0, still in its place, to
// 1, on the ground.
export interface Loose {
  x: number;
  y: number;
  z: number;
  heading: number;
  roll: number;
  free: number;
}

export class Mauling {
  time = 0;

  // The direction from the feet of the shepherd to the head once they lie on the ground.
  readonly heading: number;
  readonly strikes: [number, number] = [0, 0];

  // How far each hand has dragged its claws over the shepherd in its strike, from 0 to 1.
  readonly rakes: [number, number] = [0, 0];

  // How far the head has snapped down to bite, how firmly both hands hold the shepherd, and how far
  // they are lifted.
  bite = 0;
  grip = 0;
  lifted = 0;

  // How hard the last strike still shakes the shepherd. It is negative for the right hand.
  jolt = 0;

  // The way the monster faces while it crouches beside the shepherd.
  private readonly facing: number;
  private readonly crouches: Spot;
  private readonly drags: number;

  readonly torch: Loose;
  readonly hat: Loose;

  private readonly from: Spot;
  private readonly body: Spot;
  private landed = 0;

  // Blocked tells whether something solid stands at a place, so nobody falls into a rock.
  constructor(
    body: Spot,
    monster: Spot & { heading: number },
    blocked: (x: number, z: number) => boolean,
  ) {
    this.body = { x: body.x, z: body.z };
    this.from = { x: monster.x, z: monster.z };

    const gap = Math.hypot(body.x - monster.x, body.z - monster.z);
    const away = gap > 0.05 ? headingOf(body.x - monster.x, body.z - monster.z) : monster.heading;

    const at = (heading: number, reach: number): Spot => ({
      x: body.x + Math.sin(heading) * reach,
      z: body.z + Math.cos(heading) * reach,
    });

    const open = (turns: readonly number[], start: number, reach: number): number => {
      const free = turns
        .map((turn) => start + turn * DEG)
        .find((heading) =>
          [0.5, 1].every(
            (share) => !blocked(at(heading, reach * share).x, at(heading, reach * share).z),
          ),
        );

      return free ?? start;
    };

    this.heading = open([0, 35, -35, 70, -70, 110, -110, 150, -150, 180], away, 1.1);
    const torchWay = open([95, -95, 65, -65, 130, -130, 40, -40], this.heading, TORCH_AWAY);

    // It crouches on the far side of the flashlight, so the light falls on it.
    const side = Math.sign(Math.sin(torchWay - this.heading) || 1);
    const chest = at(this.heading, CHEST_AT);

    const beside = (heading: number, reach: number): Spot => ({
      x: chest.x - Math.sin(heading) * reach,
      z: chest.z - Math.cos(heading) * reach,
    });

    const isFree = (heading: number, reach: number): boolean =>
      !blocked(beside(heading, reach).x, beside(heading, reach).z);

    this.facing =
      [70, 45, 100, 20, 0]
        .map((turn) => this.heading + side * turn * DEG)
        .find((heading) => isFree(heading, BESIDE)) ?? this.heading;

    this.crouches = beside(this.facing, BESIDE);
    this.drags =
      isFree(this.facing, BESIDE + DRAG * 0.5) && isFree(this.facing, BESIDE + DRAG) ? DRAG : 0;

    const torch = at(torchWay, TORCH_AWAY);

    // The hat lands on the side of the flashlight, beside the head, where its light reaches it.
    const hat = at(this.heading + side * 40 * DEG, HAT_AWAY);

    this.torch = { ...torch, y: 0.06, heading: torchWay + Math.PI, roll: 0, free: 0 };
    this.hat = { ...hat, y: 0.06, heading: this.heading + 0.7, roll: 0, free: 0 };
  }

  update(dt: number): void {
    this.time += dt;
    const { time, strikes, rakes } = this;

    strikes[0] = strikes[1] = rakes[0] = rakes[1] = this.jolt = 0;
    for (const [at, hand] of STRIKES) {
      // The slam comes down with both hands and stays down.
      const slams = at === SLAM;
      const down =
        smoothstep(at - FALLING, at, time) *
        (slams ? 1 : 1 - smoothstep(at + HELD, at + HELD + LIFTING, time));

      for (const side of [0, 1] as const) {
        if (side !== hand && !slams) continue;
        strikes[side] = Math.max(strikes[side], down);
        if (down > 0 && !slams) rakes[side] = smoothstep(at, at + HELD + LIFTING * 0.5, time);
      }

      if (time >= at) this.jolt = Math.exp((at - time) * 9) * (hand === 0 ? 1 : -1);
    }

    this.bite = Math.max(
      ...BITES.map(
        (at) => smoothstep(at - 0.07, at, time) * (1 - smoothstep(at + 0.05, at + 0.13, time)),
      ),
      smoothstep(SLAM + 0.08, SLAM + 0.16, time),
    );

    this.grip = smoothstep(GRAB, GRAB + 0.06, time) * (1 - smoothstep(SLAM - FALLING, SLAM, time));
    this.lifted =
      smoothstep(GRAB + 0.05, GRAB + 0.19, time) * (1 - smoothstep(SLAM - FALLING, SLAM, time));
    this.hat.free = smoothstep(0.1, 0.62, time);
    this.hat.y = 0.05 + Math.sin(this.hat.free * Math.PI) * 0.7;
    this.hat.roll = (1 - this.hat.free) * 2.6;
    this.torch.free = smoothstep(0.06, 0.6, time);
    this.torch.y = 0.06 + Math.sin(this.torch.free * Math.PI) * 0.45;

    // It lands beside its last place and rolls to and fro before it lies still.
    this.torch.roll = Math.sin(time * 6.5) * 0.75 * (1 - smoothstep(0.5, 1.75, time));
  }

  // How far the shepherd has fallen, from 0 for standing to 1 for lying.
  get fallen(): number {
    return clamp((this.time - 0.1) / (FALL_AT - 0.1), 0, 1) ** 1.8;
  }

  // How much the shepherd still kicks and holds the arms up.
  get struggle(): number {
    return smoothstep(0.3, 0.6, this.time) * (1 - smoothstep(1.4, 1.85, this.time));
  }

  // How much of the light of the flashlight is left.
  get light(): number {
    if (this.time >= LIGHT_OUT) return 0;

    const weak = smoothstep(0.5, LIGHT_OUT, this.time);
    const flicker =
      Math.sin(this.time * 47) * Math.sin(this.time * 29) * Math.sin(this.time * 13.7);

    return (
      1 -
      weak * 0.35 -
      (flicker > 0.3 * (1 - weak) + 0.08 ? 0.85 : 0) * smoothstep(0.3, 0.5, this.time)
    );
  }

  // How dark the whole picture is.
  get dark(): number {
    return smoothstep(DARK_FROM, DARK_AT, this.time);
  }

  // How close the camera has moved in.
  get close(): number {
    return smoothstep(0, 1, this.time);
  }

  get monster(): Spot & { y: number; heading: number } {
    const leap = smoothstep(0, LEAP, this.time);

    // It comes down beside the shepherd while they fall, and turns to them on the way.
    const beside = smoothstep(LEAP * 0.5, FALL_AT, this.time);
    const moved = this.dragged;

    const over = {
      x: this.body.x - Math.sin(this.heading) * 0.3,
      z: this.body.z - Math.cos(this.heading) * 0.3,
    };

    return {
      x:
        lerp(lerp(this.from.x, over.x, leap), this.crouches.x, beside) -
        Math.sin(this.facing) * moved,
      y: Math.sin(leap * Math.PI) * 0.45,
      z:
        lerp(lerp(this.from.z, over.z, leap), this.crouches.z, beside) -
        Math.cos(this.facing) * moved,
      heading: this.heading + (this.facing - this.heading) * beside,
    };
  }

  // Where the shepherd lies. Every strike pulls them a little closer, and in the end they are
  // dragged off.
  get shepherd(): Spot {
    const moved = this.dragged;
    return {
      x: this.body.x - Math.sin(this.facing) * moved,
      z: this.body.z - Math.cos(this.facing) * moved,
    };
  }

  // How far both have moved from where the shepherd fell, in metres. The drag at the end goes in
  // jerks.
  private get dragged(): number {
    const away = smoothstep(LIGHT_OUT, DARK_AT, this.time);
    return this.drags * (away + Math.sin(away * Math.PI * 6) * 0.05);
  }

  // How hard the picture shakes for something that has just landed: the fall or a strike. It is 0
  // when nothing has.
  hits(): number {
    const count = [FALL_AT, ...STRIKES.map(([at]) => at)].filter((at) => this.time >= at).length;
    const hit = count > this.landed;

    this.landed = count;
    if (!hit) return 0;

    return count === 1 ? SHAKES.fall : count > STRIKES.length ? SHAKES.slam : SHAKES.strike;
  }
}
