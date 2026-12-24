// WHAT THE SHEPHERD SEES
// Follows the flashlight and the eyes of the shepherd, tells the shaders how far they reach, and
// works out how well an animal can be seen.

import { CONFIG } from '../config.ts';
import type { Field } from '../sim/field.ts';
import { angleDelta, approach, DEG, lerp, smoothstep } from '../sim/maths.ts';
import type { ShepherdModel } from './bodies/shepherdModel.ts';
import { Flicker } from './light/flicker.ts';
import type { SharedUniforms } from './light/materials.ts';
import { DRAWN_WIDER, feetLight } from './light/nightShader.ts';
import { SightMap } from './light/sightMap.ts';
import type { Moment } from './moment.ts';

export class Eyesight {
  // Shows the whole field, for checks.
  reveal = false;

  // How far the flashlight has come on, from 0 to 1, whatever is left of the battery.
  light = 0;
  flicker = new Flicker();

  private crouch = 0;
  private readonly map = new SightMap();
  private readonly night: SharedUniforms['night'];

  constructor(shared: SharedUniforms) {
    this.night = shared.night;
    this.night.uSight.value = this.map.texture;
  }

  reset(): void {
    this.light = 0;
    this.crouch = 0;
    this.flicker = new Flicker();
  }

  // Still asks for a light that does not flicker.
  update(
    { sim, time, dt, onlooker, mauling }: Moment,
    model: ShepherdModel,
    facing: number,
    still: boolean,
  ): void {
    const { night } = this;
    const { player } = sim;
    const { x, z } = onlooker.shepherd;
    const v = CONFIG.vision;

    this.light = approach(this.light, player.lightOn ? 1 : 0, dt / CONFIG.light.switchTime);
    this.crouch = approach(this.crouch, player.crouching ? 1 : 0, dt * 4);

    const sees =
      lerp(v.darkRange, v.lightRange, this.light) *
      lerp(1, v.crouchFactor, this.crouch * (1 - this.light));

    // On the ground, the shepherd only sees far where the fallen flashlight still shines.
    const range = mauling === null ? sees : lerp(0.1, sees, mauling.light);
    const half = lerp(v.darkHalfAngle, v.lightHalfAngle, this.light) * DEG;

    model.lens(night.uHand.value);

    // A flashlight that has fallen out of the hand shows the field from where it lies.
    const dropped = mauling !== null && player.lightOn ? mauling.torch.free : 0;
    const eyeX = lerp(x, night.uHand.value.x, dropped);
    const eyeZ = lerp(z, night.uHand.value.z, dropped);
    const aim =
      dropped > 0 ? facing + angleDelta(facing, model.aim()) * Math.min(1, dropped * 3) : facing;

    night.uEye.value.set(eyeX, eyeZ);
    night.uAim.value.set(Math.sin(aim), Math.cos(aim));
    night.uGlare.value = this.light;
    night.uFeet.value = feetLight(
      Math.hypot(x - sim.layout.base.lantern.x, z - sim.layout.base.lantern.z),
    );
    night.uCone.value.set(Math.cos(half * 0.72), Math.cos(half), range, v.nearRadius);

    const beamHalf = CONFIG.light.halfAngle * DEG * DRAWN_WIDER;
    const power = this.light * this.flicker.update(sim, time, dt, still) * (mauling?.light ?? 1);

    night.uBeam.value.set(
      Math.cos(beamHalf * 0.8),
      Math.cos(beamHalf * 1.12),
      CONFIG.light.range,
      power,
    );

    night.uOut.value = this.flicker.dark * this.light;
    night.uReveal.value = this.reveal ? 1 : 0;

    // Close to the shepherd, the cone of the flashlight is drawn a good deal to the side of where
    // it is measured. So with the light on, the sight map has to know as many directions as with
    // the light off.
    this.map.update(sim.field, {
      x: eyeX,
      z: eyeZ,
      heading: aim,
      halfAngle: v.darkHalfAngle * DEG * 1.25,
      far: Math.max(range, CONFIG.light.range),
      near: v.nearRadius + 0.5,
    });
  }

  // How well an animal can be seen, from 0 to 1. Something that rises above the grass is not hidden
  // by it. The flashlight shows an animal through more grass than the eyes alone, and grass counts
  // twice for one that lies flat.
  visibility(field: Field, x: number, z: number, grassDepth: number, flat = false): number {
    if (this.reveal) return 1;

    const eye = this.night.uEye.value;
    const cone = this.night.uCone.value;
    const { away, turn } = this.towards(x, z);
    const near = 1 - smoothstep(cone.w * 0.7, cone.w * 1.1, away);
    const inCone =
      smoothstep(cone.y - 0.03, cone.y + 0.03, turn) *
      (1 - smoothstep(cone.z * 0.92, cone.z * 1.05, away));
    const seen = Math.max(near, inCone);
    if (seen <= 0) return 0;
    if (field.clearLine(eye.x, eye.y, x, z, grassDepth)) return seen;

    const beam = this.night.uBeam.value;
    if (this.light < 0.5 || turn < beam.y || away > beam.z) return 0;

    const light = field.lightBetween(eye.x, eye.y, x, z);
    return (flat ? light * light : light) >= CONFIG.light.weakest ? seen : 0;
  }

  // How well the flashlight reaches a place, from 0 to 1, whatever is left of the battery. When the
  // light fails, eyes glow like in the dark, so they are what is left of the monster.
  beamAt(field: Field, x: number, z: number): number {
    if (this.light <= 0) return 0;

    const eye = this.night.uEye.value;
    const beam = this.night.uBeam.value;
    const { away, turn } = this.towards(x, z);
    const inside =
      smoothstep(beam.y, beam.x, turn) * (1 - smoothstep(beam.z * 0.92, beam.z * 1.05, away));

    return inside > 0
      ? this.light * (1 - this.flicker.out) * inside * field.lightBetween(eye.x, eye.y, x, z)
      : 0;
  }

  // How far away a place is, and how well the shepherd faces it, as the cosine of the angle.
  private towards(x: number, z: number): { away: number; turn: number } {
    const eye = this.night.uEye.value;
    const aim = this.night.uAim.value;
    const dx = x - eye.x;
    const dz = z - eye.y;
    const away = Math.hypot(dx, dz);

    return { away, turn: (dx * aim.x + dz * aim.y) / Math.max(away, 0.01) };
  }

  // Only the flashlight throws the shadow of an animal. Without it, a shadow would look as if there
  // was a light.
  castShadow(x: number, z: number, radius: number, visible: number): void {
    if (visible <= 0.4 || this.light <= 0) return;
    const eye = this.night.uEye.value;
    this.map.addShadow(x, z, eye.x, eye.y, radius);
  }

  // Has to be called after the last shadow and before the picture is drawn.
  finish(): void {
    this.map.finish();
  }
}
