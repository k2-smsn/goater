// THE MAULING
// What the picture shows after the monster has caught the shepherd. The rules of the night have stopped by then, so
// this has a clock of its own. The monster leaps, the shepherd falls on their back, the flashlight and the hat roll away,
// and then it gets dark. There is no blood.

import { DEG, clamp, headingOf, lerp, smoothstep } from '../sim/maths.ts';

// When each strike lands, in seconds after the catch, and which hand it is. The sound has its blows at the same times.
export const STRIKES = [[0.62, 0], [0.9, 1], [1.16, 0], [1.42, 1], [1.76, 0]] as const;
const LEAP = 0.36;
const LIFTING = 0.24;
const FALLING = 0.08;
const HELD = 0.1;
// The light of the fallen flashlight goes out, and then the whole picture gets dark.
const LIGHT_OUT = 1.9;
const DARK_FROM = 2;
const DARK_AT = 2.6;
// How far the flashlight and the hat land from the shepherd, in metres.
const TORCH_AWAY = 2;
const HAT_AWAY = 1.35;
// The monster stands this far from the hips of the shepherd, on the side of their feet.
const ASTRIDE = 0.12;

export interface Spot {
  x: number;
  z: number;
}

// Something that leaves the body and lands on the ground. Free goes from 0, still in its place, to 1, on the ground.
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
  readonly torch: Loose;
  readonly hat: Loose;
  private readonly from: Spot;
  private readonly body: Spot;
  private landed = 0;

  // Blocked tells whether something solid stands at a place, so nobody falls into a rock.
  constructor(body: Spot, monster: Spot & { heading: number }, blocked: (x: number, z: number) => boolean) {
    this.body = { x: body.x, z: body.z };
    this.from = { x: monster.x, z: monster.z };
    const gap = Math.hypot(body.x - monster.x, body.z - monster.z);
    const away = gap > 0.05 ? headingOf(body.x - monster.x, body.z - monster.z) : monster.heading;
    const at = (heading: number, reach: number): Spot => ({ x: body.x + Math.sin(heading) * reach, z: body.z + Math.cos(heading) * reach });
    const open = (turns: readonly number[], start: number, reach: number): number => {
      const free = turns.map((turn) => start + turn * DEG).find((heading) => [0.5, 1].every((share) => !blocked(at(heading, reach * share).x, at(heading, reach * share).z)));
      return free ?? start;
    };
    this.heading = open([0, 35, -35, 70, -70, 110, -110, 150, -150, 180], away, 1.1);
    const torchWay = open([95, -95, 65, -65, 130, -130, 40, -40], this.heading, TORCH_AWAY);
    const torch = at(torchWay, TORCH_AWAY);
    // The hat lands on the side of the flashlight, beside the head, where its light reaches it.
    const hat = at(this.heading + Math.sign(Math.sin(torchWay - this.heading) || 1) * 40 * DEG, HAT_AWAY);
    this.torch = { ...torch, y: 0.06, heading: torchWay + Math.PI, roll: 0, free: 0 };
    this.hat = { ...hat, y: 0.06, heading: this.heading + 0.7, roll: 0, free: 0 };
  }

  update(dt: number): void {
    this.time += dt;
    const { time, strikes } = this;
    strikes[0] = strikes[1] = 0;
    for (const [at, hand] of STRIKES) {
      const down = smoothstep(at - FALLING, at, time) * (1 - smoothstep(at + HELD, at + HELD + LIFTING, time));
      strikes[hand] = Math.max(strikes[hand], down);
    }
    // At the end it stays bent over the shepherd with both hands on them.
    const rest = smoothstep(LIGHT_OUT, LIGHT_OUT + 0.35, time);
    strikes[0] = Math.max(strikes[0], rest);
    strikes[1] = Math.max(strikes[1], rest);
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
    return clamp((this.time - 0.08) / 0.44, 0, 1) ** 1.6;
  }

  // How much the shepherd still kicks and holds the arms up.
  get struggle(): number {
    return smoothstep(0.3, 0.6, this.time) * (1 - smoothstep(1.4, 1.85, this.time));
  }

  // How much of the light of the flashlight is left.
  get light(): number {
    if (this.time >= LIGHT_OUT) return 0;
    const weak = smoothstep(0.5, LIGHT_OUT, this.time);
    const flicker = Math.sin(this.time * 47) * Math.sin(this.time * 29) * Math.sin(this.time * 13.7);
    return 1 - weak * 0.35 - (flicker > 0.3 * (1 - weak) + 0.08 ? 0.85 : 0) * smoothstep(0.3, 0.5, this.time);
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
    return {
      x: lerp(this.from.x, this.body.x - Math.sin(this.heading) * ASTRIDE, leap),
      y: Math.sin(leap * Math.PI) * 0.35,
      z: lerp(this.from.z, this.body.z - Math.cos(this.heading) * ASTRIDE, leap),
      heading: this.heading,
    };
  }

  // Tells once for every strike that it has just landed, and once for the fall.
  hits(): boolean {
    const count = [0.44, ...STRIKES.map(([at]) => at)].filter((at) => this.time >= at).length;
    const hit = count > this.landed;
    this.landed = count;
    return hit;
  }
}
