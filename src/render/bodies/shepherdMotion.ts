// WHAT THE SHEPHERD IS DOING
// Works out from the rules how the body moves right now: how fast it goes, which step it is in, where
// the hips point and how hard it starts, stops and turns. The legs, the arms and the upper body all
// follow this, so they always agree. Only this file changes these values.

import { angleDelta, clamp, lerp, smoothstep } from '../../sim/maths.ts';
import type { Player } from '../../sim/player.ts';
import { Rng } from '../../sim/rng.ts';
import { Footwork } from './footwork.ts';
import { Spring } from './spring.ts';

// How far the upper body twists against the hips in a crouch before the feet have to step round, in
// radians. While they do, the hips turn faster the further they have to go, but never slower than
// this many radians per second.
const TWIST = 1.5;
const MOST_TWIST = 1.75;
const ROUND_RATE = 7;
const ROUND_SLOWEST = 4;

// Standing, the hips turn this share of the way that the upper body turns, and are never further
// away from it than this.
const HIPS_TURN = 0.4;
const HIPS_BEHIND = 1.2;

// Walking, they turn towards the way of the body by this much at most, and never faster than this
// in radians per second. To the side, they could face either way, and only change once the way
// agrees this much better with the other one.
const HIPS_ASIDE = 0.9;
const HIPS_ROUND = 8;
const CLEARLY = 0.2;

// The legs get back in time with the steps that are heard by so much of a step at most with every
// step. They would rather be faster than slower for that, because slow steps are long.
const CATCHES_UP = 0.25;
const WAITS = 0.08;

// The shortest and the longest time in seconds before the weight goes to the other leg while
// standing.
const SHIFTS = [2.6, 5.5] as const;

// Where the shepherd is while a picture is drawn. Paces are the steps taken so far, and grass is
// how tall the grass is there, from 0 to 1.
export interface Whereabouts {
  x: number;
  z: number;
  facing: number;
  paces: number;
  grass: number;
}

// The same step within a round of two, so that it is never further than one step away.
function halfRound(steps: number): number {
  return steps - Math.round(steps / 2) * 2;
}

export class ShepherdMotion {
  readonly footwork = new Footwork();

  // HOW MUCH OF EVERYTHING
  // All of these go from 0 to 1 and change smoothly. Moving and stride say how much of a step the
  // body makes, for walking upright and for sneaking, and fast says how fast it walks.
  crouch = 0;
  moving = 0;
  stride = 0;
  fast = 0;
  runs = 0;
  aimed = 0;
  inGrass = 0;
  hidden = 0;

  // How much out of breath the shepherd is, and where they are in a breath, which only goes up.
  tired = 0;
  breath = 0;

  // Goes from 1 to 0 after something frightened them.
  fright = 0;

  // Seconds since they last walked.
  waited = 0;

  // THE STEPS
  // The step the legs are in. It stops with the last step, so nothing jumps while the body settles.
  // The body swings with it, and comes after when the legs change to another step.
  beat = 0;
  swings = 0;

  // How far the legs went and jumped since the last picture, in steps, and how long a step is.
  went = 0;
  slips = 0;
  pace = 1;

  // How many steps were heard, and how far the legs are ahead of that.
  private heard = 0;
  private shift = 0;

  // Turning round in a crouch takes steps as well, although nobody walks.
  private turnedRound = 0;

  // Whether the feet are stepping round in a crouch, and how much the steps show, from 0 to 1.
  private rounding = false;
  shuffle = 0;

  // WHERE THE BODY GOES
  // How fast it really goes, in metres per second.
  goesX = 0;
  goesZ = 0;

  // How well that way agrees with the way the shepherd faces, from 1 for ahead to -1 for backwards.
  ahead = 1;

  // How hard the shepherd starts or stops, in metres per second squared, and how fast they turn, in
  // radians per second.
  push = 0;
  turning = 0;

  // The place, the speed and the direction in the last picture. There was none before it has begun.
  private begun = false;
  private wasX = 0;
  private wasZ = 0;
  private lastX = 0;
  private lastZ = 0;
  private lastFacing = 0;

  // WHERE THE HIPS POINT
  // The direction in the world that the hips face, whether that is away from where the body goes,
  // and the direction that a crouch sits back from.
  planted = 0;
  backs = false;
  private seat = 0;

  // The directions of the hips and of the seat, measured from where the shepherd looks. Way is 1
  // for a walk ahead and -1 for one backwards.
  yaw = 0;
  seatYaw = 0;
  way: 1 | -1 = 1;

  // The chest comes round a moment after the head.
  readonly lag = new Spring(15, 0.7);

  // Which leg carries the weight while standing, from 1 for the left one to -1 for the right one.
  readonly weight = new Spring(3.4, 0.75);
  private carrier = 1;
  private untilShift = 1;
  private readonly rng = new Rng(3);

  update(player: Player, place: Whereabouts, dt: number): void {
    const { facing } = place;
    const ease = 1 - Math.exp(-dt * 11);

    this.measure(player, place, dt);
    const speed = Math.hypot(this.goesX, this.goesZ);
    const walks = speed > 0.3;

    this.blend(player, place, speed, ease);
    this.tire(player, speed, dt);
    this.countSteps(player, place, walks, dt);
    this.feel(player, facing, dt);

    // The hips follow the way of walking, while the upper body keeps facing the light.
    const legs = walks ? Math.atan2(this.goesX, this.goesZ) - facing : 0;
    if (walks) this.ahead = lerp(this.ahead, Math.cos(legs), ease);

    this.turnHips(player, facing, walks, legs, dt);
    this.shuffle = lerp(this.shuffle, this.rounding ? 1 : 0, ease * 1.5);

    // While walking, a crouch sits back from where the shepherd looks, or the head would move to
    // the side.
    const seat = walks ? facing : this.rounding || this.crouch < 0.05 ? this.planted : this.seat;
    this.seat += angleDelta(this.seat, seat) * (this.crouch < 0.05 ? 1 : ease);

    this.yaw = angleDelta(facing, this.planted);
    this.seatYaw = angleDelta(facing, this.seat);
    this.way = walks && this.backs ? -1 : 1;
  }

  // Lets the shepherd duck for a moment. The strength goes from 0 to 1.
  flinch(strength: number): void {
    this.fright = Math.max(this.fright, strength);
  }

  // Forgets the last pose, for a new night.
  forget(): void {
    this.begun = false;
    this.rounding = false;
    this.runs = 0;
    this.footwork.forget();
    this.lag.rest();
    this.weight.rest();
  }

  // How much of a crouch is sneaking, from 0 for keeping still to 1. Turning round takes steps as
  // well.
  get sneaks(): number {
    return Math.max(smoothstep(0, 0.35, this.stride), this.shuffle);
  }

  // Where the legs are in their step while sneaking.
  get phase(): number {
    return (this.beat + 0.5) * Math.PI + this.turnedRound;
  }

  // Finds out how fast the body really goes. With something in the way, that is less than the
  // shepherd wants.
  private measure(player: Player, { x, z }: Whereabouts, dt: number): void {
    const [wentX, wentZ] = [x - this.wasX, z - this.wasZ];
    this.wasX = x;
    this.wasZ = z;

    const jumped = !this.begun || Math.hypot(wentX, wentZ) > 1.5;
    const share = jumped ? 1 : 1 - Math.exp(-dt * 90);
    const step = Math.max(dt, 0.001);

    this.goesX = lerp(this.goesX, jumped ? player.vx : wentX / step, share);
    this.goesZ = lerp(this.goesZ, jumped ? player.vz : wentZ / step, share);
  }

  private blend(player: Player, place: Whereabouts, speed: number, ease: number): void {
    const walks = speed > 0.3;

    this.crouch = lerp(this.crouch, player.crouching ? 1 : 0, ease);
    this.stride = lerp(this.stride, clamp(speed / 2.6, 0, 1), ease);
    this.moving = lerp(this.moving, walks ? 1 : 0, ease);
    this.fast = lerp(this.fast, clamp((speed - 1.4) / 4, 0, 1), ease);
    this.aimed = lerp(this.aimed, player.lightOn ? 1 : 0, ease);
    this.inGrass = lerp(this.inGrass, place.grass > 0.5 && walks ? 1 : 0, ease * 0.5);
    this.hidden = lerp(this.hidden, player.hidden ? 1 : 0, ease * 0.4);
  }

  private tire(player: Player, speed: number, dt: number): void {
    const runs = player.gait === 'run' && player.speed > 3.2;

    this.tired = clamp(this.tired + (runs ? dt / 4 : -dt / 5), 0, 1);
    this.breath += dt * lerp(1.9, 7.5, this.tired);
    this.fright = Math.max(0, this.fright - dt * 1.6);
    this.waited = speed > 0.2 ? 0 : this.waited + dt;

    if (player.moving) {
      this.runs = lerp(this.runs, player.gait === 'run' ? 1 : 0, 1 - Math.exp(-dt * 9));
    }
  }

  // A foot lands with every step that is heard. When a walk begins or turns, another step can fit
  // the feet better. The legs change to that at once, and get back in time with the sound over the
  // next steps.
  private countSteps(player: Player, place: Whereabouts, walks: boolean, dt: number): void {
    const { footwork, goesX, goesZ } = this;
    const heard = clamp(place.paces - this.heard, 0, 1);

    this.heard = place.paces;
    this.slips = 0;
    this.went = 0;

    if (walks) {
      if (this.crouch < 0.5 && footwork.walks) {
        this.slips = footwork.turned(place.x, place.z, goesX, goesZ);
      } else if (this.crouch < 0.5 && player.moving) {
        this.slips = halfRound(
          footwork.fits(place.x, place.z, goesX, goesZ) - place.paces - this.shift,
        );
      }

      this.shift += this.slips;
      const faster = clamp(Math.round(this.shift + 0.35) - this.shift, -WAITS, CATCHES_UP);

      this.shift += faster * heard;
      this.went = heard * (1 + faster);
      this.pace = player.paceLength / (1 + faster);
      this.beat = place.paces + this.shift;
    }

    this.swings = this.beat + halfRound(this.swings + this.went - this.beat) * Math.exp(-dt * 8);
  }

  // Finds out how hard the shepherd starts, stops and turns. All springs are pushed by that.
  private feel(player: Player, facing: number, dt: number): void {
    const [sin, cos] = [Math.sin(facing), Math.cos(facing)];
    const step = Math.max(dt, 0.001);
    const push = ((player.vx - this.lastX) * sin + (player.vz - this.lastZ) * cos) / step;

    this.push = lerp(this.push, clamp(push, -16, 16), 1 - Math.exp(-dt * 20));
    this.lastX = player.vx;
    this.lastZ = player.vz;

    const turned = this.begun ? angleDelta(this.lastFacing, facing) : 0;
    this.lastFacing = facing;
    this.turning = lerp(this.turning, clamp(turned / step, -10, 10), 1 - Math.exp(-dt * 20));

    // The chest comes round a moment after the head. The flashlight allows less of that.
    const most = lerp(0.6, 0.22, this.aimed);

    this.lag.value = clamp(this.lag.value - turned, -most, most);
    this.lag.follow(0, dt, lerp(15, 24, this.aimed));

    const standing = (1 - this.moving) * (1 - this.crouch);
    this.untilShift -= dt;
    if (this.untilShift < 0) {
      this.carrier = -this.carrier;
      this.untilShift = this.rng.range(...SHIFTS);
    }

    this.weight.follow(this.carrier * standing, dt, lerp(9, 3.4, standing));
  }

  private turnHips(player: Player, facing: number, walks: boolean, legs: number, dt: number): void {
    if (!this.begun) {
      this.planted = facing;
      this.seat = facing;
      this.begun = true;
    }

    if (walks) {
      const along = Math.cos(legs);
      if (this.moving < 0.2 || Math.abs(along) > CLEARLY) this.backs = along < 0;

      const turned = clamp(
        angleDelta(0, this.backs ? legs + Math.PI : legs),
        -HIPS_ASIDE,
        HIPS_ASIDE,
      );

      const most = HIPS_ROUND * dt;
      this.planted += clamp(
        angleDelta(this.planted, facing + turned) * (1 - Math.exp(-dt * 9)),
        -most,
        most,
      );

      this.planted = facing + clamp(angleDelta(facing, this.planted), -HIPS_BEHIND, HIPS_BEHIND);
      this.rounding = false;
    } else if (player.crouching) {
      this.turnOnTheSpot(facing, dt);
    } else {
      // Standing, the hips turn a part of the way with the upper body. The knees and the feet allow
      // that much.
      this.rounding = false;

      const { stands } = this.footwork;
      this.planted +=
        angleDelta(this.planted, stands + angleDelta(stands, facing) * HIPS_TURN) *
        (1 - Math.exp(-dt * 8));
      this.planted = facing + clamp(angleDelta(facing, this.planted), -HIPS_BEHIND, HIPS_BEHIND);
    }
  }

  // In a crouch, the feet and the hips stay while the upper body follows the aim. Once the aim is
  // further round than a body can twist, the feet step round until the whole body faces the new
  // way.
  private turnOnTheSpot(facing: number, dt: number): void {
    const behind = angleDelta(this.planted, facing);
    if (Math.abs(behind) > TWIST) this.rounding = true;
    if (!this.rounding) return;

    const least = Math.max(Math.abs(behind) * ROUND_RATE, ROUND_SLOWEST) * dt;
    const step = Math.min(Math.abs(behind), Math.max(least, Math.abs(behind) - MOST_TWIST));

    this.planted += Math.sign(behind) * step;
    this.turnedRound += step * 3;
    if (Math.abs(behind) - step < 0.02) this.rounding = false;
  }
}
