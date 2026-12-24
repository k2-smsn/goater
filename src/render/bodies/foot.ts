// ONE FOOT
// A foot of the shepherd is either on the ground, where it stays and rolls from the heel to the
// toes, or in the air on its way to another place. The footwork decides when it is lifted.

import { angleDelta, clamp, lerp, smoothstep } from '../../sim/maths.ts';
import { ankleAhead, ankleUp, bootDepth, heelFor, legLength } from './gait.ts';
import { BALL as BARE_BALL, SOLE as BARE_SOLE, SCALE } from './shepherdBody.ts';

export interface Joint {
  x: number;
  y: number;
  z: number;
}

// The place in the air that a foot should be at, how far its heel is up there, and the direction of
// its toes.
interface Aim {
  way: Joint;
  pitch: number;
  yaw: number;
}

export const SOLE = BARE_SOLE * SCALE;
const BALL = BARE_BALL * SCALE;

// On its way through the air, a foot can be led to another place by so many metres in a second, and
// turned by so many radians.
export const REDIRECTS = 3;
const TURNS_IN_AIR = 12;

// A leg never gets straighter than this knee, in radians, and in the air it keeps the second one
// until it is about to land. A heel on the ground never comes up further than the last one.
const STRAIGHTEST = 0.05;
const STAYS_BENT = 0.28;
const STEEPEST = 1.15;
const LONGEST = legLength(STRAIGHTEST);

// The boot passes this far above the ground.
const CLEARS = 0.012;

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

  // Where in the round of both legs it was lifted. Once the round is over, the foot is due on the
  // ground, even when it needs a little longer.
  lifted = 0;
  due = false;

  // Where the round was in the last picture, and how far the toes were bent when it was lifted.
  private lastAt = 0;
  private fromBend = 0;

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
  // Before is how far its step had come in the last picture.
  fly(
    { way, pitch, yaw }: Aim,
    hip: Joint,
    before: number,
    dt: number,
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
