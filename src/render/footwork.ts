// FOOTWORK
// Where the feet of the shepherd are. A foot that carries weight stays where it is on the ground, whatever the body does.
// Then it lifts, swings to the place where it will be needed next, and lands there. After stopping or turning, the feet take
// small steps until the body stands well again. All places are in metres in the world.

import { angleDelta, clamp, lerp, smoothstep } from '../sim/maths.ts';

export interface Walker {
  x: number;
  z: number;
  // The direction the body faces, and the direction the hips face while walking.
  facing: number;
  heading: number;
  vx: number;
  vz: number;
  // How many steps were taken, as they are heard. The left foot lands on every even number.
  paces: number;
  paceLength: number;
}

// Faster than this, the feet walk. Slower, they look for a place to rest.
const WALKS = 0.3;
// How far apart the feet are, and how far one is ahead of the other while standing.
const APART = 0.105;
const STAGGER = 0.06;
const TOES_OUT = 0.22;
// Standing, the feet follow once the body has turned further than this, in radians. After a calm moment, less is enough.
const TURNS = 0.8;
const TURNS_CALM = 0.35;
const CALM_AFTER = 0.9;
// A foot takes another step when it is this far from where it should rest, in metres and radians.
const OFF_PLACE = 0.07;
const OFF_TURN = 0.3;
// How far a foot on the ground can be from the middle of the body before it lifts early, in metres, behind the body and in
// front of it. A foot in the air never gets further away than the second one.
const LEFT_BEHIND = 0.58;
const OUT_OF_REACH = 0.72;

export class Foot {
  // 1 is the left foot and -1 the right one.
  readonly side: 1 | -1;
  x = 0;
  z = 0;
  yaw = 0;
  // How far the sole is above the ground, and how far the toes point down, in radians. Below 0 they point up.
  height = 0;
  pitch = 0;
  airborne = false;
  // How far a step has come, from 0 to 1.
  swing = 0;
  private fromX = 0;
  private fromZ = 0;
  private fromYaw = 0;
  private fromPitch = 0;
  // Where in the round of both legs it was lifted, and where it was in the last frame.
  private lifted = 0;
  private lastAt = 0;

  constructor(side: 1 | -1) {
    this.side = side;
  }

  // How much of the weight it carries, from 0 to 1. A foot that is about to land already counts.
  get carries(): number {
    return this.airborne ? smoothstep(0.7, 1, this.swing) : 1;
  }

  lift(at: number): void {
    this.airborne = true;
    this.swing = 0;
    this.lifted = at;
    this.lastAt = at;
    this.fromX = this.x;
    this.fromZ = this.z;
    this.fromYaw = this.yaw;
    this.fromPitch = this.pitch;
  }

  // Walks on with a part of the round that both legs share, from 0 to 1. Returns whether the step is over.
  swingTo(at: number): boolean {
    if (at < this.lastAt) return true;
    this.lastAt = at;
    this.swing = (at - this.lifted) / Math.max(1 - this.lifted, 0.001);
    return false;
  }

  // Moves the foot along its step. High is the highest point, and kick is how far the heel comes up behind the body. The foot
  // never gets further than most, also when the plan of the step changes on the way.
  fly(x: number, z: number, yaw: number, high: number, kick: number, heelFirst: number, most: number, dt: number): void {
    const { swing } = this;
    const share = smoothstep(0, 1, swing);
    const [wayX, wayZ] = [lerp(this.fromX, x, share) - this.x, lerp(this.fromZ, z, share) - this.z];
    const part = Math.min(1, most / Math.max(Math.hypot(wayX, wayZ), 0.0001));
    this.x += wayX * part;
    this.z += wayZ * part;
    this.yaw = this.fromYaw + angleDelta(this.fromYaw, yaw) * share;
    this.settle(high * Math.sin(Math.PI * swing ** 0.75), dt);
    this.pitch = this.fromPitch * (1 - smoothstep(0.05, 0.6, swing)) + kick * Math.sin(Math.PI * clamp(swing / 0.7, 0, 1)) - heelFirst * smoothstep(0.55, 0.95, swing);
  }

  // A foot never jumps up or down, also when a step ends early.
  settle(height: number, dt: number): void {
    this.height = lerp(this.height, height, 1 - Math.exp(-dt * 45));
  }
}

// The share of a round that a foot is on the ground. In a walk both feet are down for a moment, in a run neither is.
function groundedShare(speed: number): number {
  return speed < 3 ? lerp(0.62, 0.42, clamp((speed - 1.2) / 1.8, 0, 1)) : lerp(0.42, 0.31, clamp((speed - 3) / 2.4, 0, 1));
}

// Where a foot is in the round that both legs share, from 0 to 1. It lands at 0.
function roundOf(foot: Foot, paces: number): number {
  const turns = (paces + (foot.side < 0 ? 1 : 0)) / 2;
  return turns - Math.floor(turns);
}

export class Footwork {
  readonly feet = [new Foot(1), new Foot(-1)] as const;
  // The direction that the feet stand in.
  stands = 0;
  private known = false;
  private walked = false;
  private lastX = 0;
  private lastZ = 0;
  private calm = 0;
  // Whether the feet are coming round after the body. They keep on until they caught up with it.
  private follows = false;

  // The feet are put down in place with the next update.
  forget(): void {
    this.known = false;
  }

  // Puts a foot down at a place, for as long as something else moves it.
  put(foot: Foot, x: number, z: number, yaw: number): void {
    Object.assign(foot, { x, z, yaw, height: 0, pitch: 0, airborne: false });
  }

  update(body: Walker, dt: number): void {
    const jumped = Math.hypot(body.x - this.lastX, body.z - this.lastZ) > 1.5;
    this.lastX = body.x;
    this.lastZ = body.z;
    if (!this.known || jumped) this.start(body);
    const speed = Math.hypot(body.vx, body.vz);
    const walks = speed > WALKS;
    // A foot in the air starts a new step from where it is when the body starts or stops.
    if (walks !== this.walked) for (const foot of this.feet) if (foot.airborne) foot.lift(walks ? roundOf(foot, body.paces) : 0);
    this.walked = walks;
    if (walks) this.walk(body, speed, dt);
    else this.rest(body, dt);
  }

  private start(body: Walker): void {
    this.known = true;
    this.stands = body.facing;
    for (const foot of this.feet) {
      const { x, z, yaw } = this.restingPlace(foot, body);
      this.put(foot, x, z, yaw);
    }
  }

  private walk(body: Walker, speed: number, dt: number): void {
    const { heading, paceLength } = body;
    const [wayX, wayZ] = [body.vx / speed, body.vz / speed];
    const grounded = groundedShare(speed);
    const round = paceLength * 2;
    const fast = clamp((speed - 1.4) / 4, 0, 1);
    // Walking backwards, the toes land first.
    const ahead = wayX * Math.sin(heading) + wayZ * Math.cos(heading);
    this.stands = heading;
    this.calm = 0;
    for (const foot of this.feet) {
      const at = roundOf(foot, body.paces);
      const [offX, offZ] = [foot.x - body.x, foot.z - body.z];
      const behind = -(offX * wayX + offZ * wayZ);
      if (!foot.airborne && (at >= grounded || Math.hypot(offX, offZ) > (behind > 0 ? LEFT_BEHIND : OUT_OF_REACH))) foot.lift(at);
      if (foot.airborne && foot.swingTo(at)) foot.airborne = false;
      if (!foot.airborne) {
        const part = at / grounded;
        foot.settle(0, dt);
        // It lands on the heel, lies flat, and pushes off with the toes once it is behind the body.
        const off = Math.max(smoothstep(0.5, 1, part), smoothstep(0.32, LEFT_BEHIND, behind));
        const wanted = Math.max(0, ahead) * (-0.32 * (1 - smoothstep(0, 0.22, part))) * (1 - off) + off * lerp(0.75, 1, fast) * Math.max(0.35, ahead);
        foot.pitch = lerp(foot.pitch, wanted, 1 - Math.exp(-dt * 40));
        continue;
      }
      // It aims at the place that will be right when it lands.
      const far = (1 - at) * round + (grounded * round) / 2 - 0.05;
      const wide = foot.side * lerp(0.085, 0.055, fast);
      const x = body.x + wayX * far + Math.cos(heading) * wide;
      const z = body.z + wayZ * far - Math.sin(heading) * wide;
      foot.fly(x, z, heading + foot.side * 0.08, lerp(0.075, 0.3, fast ** 1.4), lerp(0.1, 0.75, fast) * Math.max(0, ahead), 0.32 * Math.max(0, ahead), (speed * 3 + 5) * dt, dt);
      const gap = Math.hypot(foot.x - body.x, foot.z - body.z);
      if (gap > OUT_OF_REACH) {
        foot.x = body.x + ((foot.x - body.x) * OUT_OF_REACH) / gap;
        foot.z = body.z + ((foot.z - body.z) * OUT_OF_REACH) / gap;
      }
    }
  }

  private restingPlace(foot: Foot, body: Walker): { x: number; z: number; yaw: number } {
    const [sin, cos] = [Math.sin(this.stands), Math.cos(this.stands)];
    const [wide, ahead] = [foot.side * APART, foot.side * STAGGER];
    return { x: body.x + cos * wide + sin * ahead, z: body.z - sin * wide + cos * ahead, yaw: this.stands + foot.side * TOES_OUT };
  }

  private rest(body: Walker, dt: number): void {
    const behind = angleDelta(this.stands, body.facing);
    this.calm = Math.abs(behind) > TURNS_CALM ? this.calm + dt : 0;
    if (Math.abs(behind) > TURNS || this.calm > CALM_AFTER) this.follows = true;
    if (this.follows) this.stands = body.facing;
    const places = this.feet.map((foot) => this.restingPlace(foot, body));
    const off = this.feet.map((foot, i) => {
      const [gap, turn] = [Math.hypot(places[i]!.x - foot.x, places[i]!.z - foot.z), Math.abs(angleDelta(foot.yaw, places[i]!.yaw))];
      return gap > OFF_PLACE || turn > OFF_TURN ? gap + turn * 0.2 : 0;
    });
    // One foot after the other, the one that is further away first.
    if (this.feet.every((foot) => !foot.airborne)) {
      if (Math.max(...off) > 0) this.feet[off[0]! >= off[1]! ? 0 : 1].lift(0);
      else this.follows = false;
    }
    this.feet.forEach((foot, i) => {
      if (!foot.airborne) {
        foot.settle(0, dt);
        foot.pitch *= Math.exp(-dt * 14);
        return;
      }
      // The further it has to go, the quicker the step.
      foot.swing = Math.min(1, foot.swing + dt / lerp(0.3, 0.17, clamp(off[i]! / 0.4, 0, 1)));
      const { x, z, yaw } = places[i]!;
      foot.fly(x, z, yaw, 0.085, 0.3, 0.1, 5 * dt, dt);
      if (foot.swing < 1) return;
      foot.airborne = false;
    });
  }
}
