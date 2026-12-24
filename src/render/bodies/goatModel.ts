// THE GOAT MODEL
// How a goat moves: its legs, its ears and tail while it stands still, and where it looks.

import type * as THREE from 'three';
import type { Goat, Herd } from '../../sim/herd.ts';
import { angleDelta, approach, clamp, headingOf, lerp, smoothstep } from '../../sim/maths.ts';
import type { Spot } from '../../sim/types.ts';
import type { SharedUniforms } from '../light/materials.ts';
import type { Clock, Stance } from '../moment.ts';
import { type Face, readFace } from './eyes.ts';
import { BODY, BONES, EAR_L, EAR_R, GOAT_HEAD, JAW, LEGS, NECK, SHINS, TAIL } from './goatBody.ts';
import { Rig } from './rig.ts';

const JUMP_SECONDS = 0.42;

// What decides how a goat holds itself. The monster uses it as well when it pretends to be one.
export type GoatPose = Pick<Goat, 'speed' | 'walked' | 'lit' | 'home'>;
export type HerdPose = Pick<Herd, 'state'>;

export class GoatModel {
  readonly rig: Rig;

  private readonly offset: number;
  private alarm = 0;

  // Seconds left of the jump of a goat that has just been frightened.
  private jump = 0;
  private bolted = false;

  // Where the legs are in their step, counted from the distance walked.
  private phase = 0;
  private lastWalked = 0;
  private gallop = 0;

  constructor(id: number, shape: THREE.BufferGeometry, shared: SharedUniforms) {
    this.offset = id * 17.3 + 3;
    this.rig = new Rig(BONES, shape, shared);
    this.rig.root.scale.setScalar(1.12);

    // Coats are pale, so they are toned down to keep their shape in the beam.
    this.rig.uniforms.uTint.value.setScalar(0.62);
  }

  // The shepherd is given to let it look at their light.
  pose(goat: GoatPose, herd: HerdPose, stance: Stance, shepherd: Spot, { time, dt }: Clock): void {
    const { rig } = this;
    const t = time + this.offset;
    const speed = clamp(goat.speed / 1.6, 0, 1.6);
    const bolting = herd.state === 'bolting';

    this.alarm = lerp(this.alarm, bolting ? 1 : 0, 1 - Math.exp(-dt * 8));
    this.gallop = approach(this.gallop, goat.speed > 3 ? 1 : 0, dt * 4);
    this.phase += clamp(goat.walked - this.lastWalked, 0, 1) * lerp(6.2, 3.2, this.gallop);
    this.lastWalked = goat.walked;

    if (bolting && !this.bolted) this.jump = JUMP_SECONDS;
    this.bolted = bolting;
    this.jump = Math.max(0, this.jump - dt);

    const leap = Math.sin((this.jump / JUMP_SECONDS) * Math.PI);
    rig.root.position.set(stance.x, rig.lift + leap * 0.32, stance.z);
    rig.root.rotation.y = stance.heading;

    this.poseLegs(speed);
    this.poseIdle(t, speed, leap);
    this.poseHead(goat, this.lookAt(goat, stance, shepherd, t, speed), t, speed);
    rig.sync();
  }

  private poseLegs(speed: number): void {
    const { rig, phase, alarm: gallop } = this;

    LEGS.forEach((leg, i) => {
      const trot = i === 0 || i === 3 ? 0 : Math.PI;
      const offset = lerp(trot, i < 2 ? 0 : Math.PI, gallop);
      const swing = Math.sin(phase + offset) * 0.42 * speed;

      rig.turn(leg, swing + (i < 2 ? 0.02 : -0.16), 0, 0);
      rig.turn(
        SHINS[i]!,
        (i < 2 ? 0 : 0.16) + Math.max(0, Math.cos(phase + offset)) * 0.55 * speed,
        0,
        0,
      );
    });
  }

  // A frozen goat only shifts its weight, flicks an ear or its tail, and turns its head a little.
  private poseIdle(t: number, speed: number, leap: number): void {
    const { rig } = this;
    const sway = Math.sin(t * 0.7) * 0.02 * (1 - Math.min(speed, 1));
    const bounce = Math.abs(Math.sin(this.phase)) * 0.03 * Math.min(speed, 1) + this.alarm * 0.04;

    rig.bone(BODY).position.set(sway, 0.68 + Math.sin(t * 1.6) * 0.006 + bounce, 0);
    rig.turn(BODY, this.alarm * Math.sin(this.phase + 0.6) * 0.13 - leap * 0.22, 0, sway * 0.8);
    rig.turn(EAR_L, 0, 0, -0.1 + flick(t, 3.7) * 0.9 + this.alarm * 0.4);
    rig.turn(EAR_R, 0, 0, 0.1 - flick(t + 1.9, 4.3) * 0.9 - this.alarm * 0.4);
    rig.turn(TAIL, 0, Math.sin(t * 9) * 0.5 * flick(t + 0.7, 2.9), 0);
  }

  // How far it turns its head to the side. A lit goat looks at the light, and others look around.
  private lookAt(
    goat: GoatPose,
    { x, z, heading }: Stance,
    shepherd: Spot,
    t: number,
    speed: number,
  ): number {
    if (goat.lit && goat.speed < 0.2) {
      const toLight = angleDelta(heading, headingOf(shepherd.x - x, shepherd.z - z));
      return clamp(toLight, -1.25, 1.25);
    }

    return Math.sin(t * 0.23) * Math.sin(t * 0.31) * 0.5 * (1 - Math.min(speed, 1));
  }

  // The head follows the look slowly.
  private poseHead(goat: GoatPose, look: number, t: number, speed: number): void {
    const { rig, phase } = this;
    const neck = rig.bone(NECK);

    neck.rotation.y = lerp(neck.rotation.y, look * 0.75, 0.05);
    neck.rotation.x = 0.1 + Math.sin(phase * 2) * 0.05 * speed + this.alarm * 0.25;

    // Every now and then it shakes its head, with the ears flying. In between it chews, unless it
    // is frozen with fear.
    const calm = 1 - Math.min(1, speed + this.alarm);
    const shaking = moment(t, 17, 0.7) * calm;
    const shake = Math.sin(t * 27) * shaking;

    rig.turn(
      GOAT_HEAD,
      0.05 - this.alarm * 0.25,
      neck.rotation.y * 0.5 + shake * 0.12,
      shake * 0.3,
    );

    if (shaking > 0) {
      rig.bone(EAR_L).rotation.z -= shake * 0.7;
      rig.bone(EAR_R).rotation.z -= shake * 0.7;
    }

    const chews = goat.home || Math.sin(t * 0.37) > -0.2 ? calm * (1 - moment(t, 5.5, 1.4)) : 0;
    rig.turn(
      JAW,
      0.03 + (0.5 + 0.5 * Math.sin(t * 8.5)) * 0.14 * chews + this.alarm * 0.3,
      Math.cos(t * 8.5) * 0.09 * chews,
      0,
    );
  }

  // Where its eyes are and which way it looks.
  face(face: Face): Face {
    return readFace(this.rig.bone(GOAT_HEAD).matrixWorld, 0.05, 0.1, face);
  }

  dispose(): void {
    this.rig.dispose();
  }
}

// Rises to 1 and falls again once in every period, for this many seconds.
function moment(t: number, period: number, seconds: number): number {
  const at = t % period;
  return smoothstep(0, seconds * 0.25, at) * (1 - smoothstep(seconds * 0.7, seconds, at));
}

// A short twitch that comes back every few seconds.
function flick(t: number, period: number): number {
  const at = (t % period) / period;
  return at < 0.09 ? Math.sin((at / 0.09) * Math.PI * 2) : 0;
}
