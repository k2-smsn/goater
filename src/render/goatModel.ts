// THE GOAT MODEL

import * as THREE from 'three';
import type { Goat, Herd } from '../sim/herd.ts';
import { clamp, lerp } from '../sim/maths.ts';
import type { SharedUniforms } from './materials.ts';
import { Rig, type BoneSpec } from './rig.ts';
import { limb, lump, merge, skin, type Rgb, type Ring } from './shapes.ts';

const BODY = 0;
const NECK = 1;
export const GOAT_HEAD = 2;
const EAR_L = 3;
const EAR_R = 4;
const TAIL = 5;
const LEGS = [6, 7, 8, 9] as const;
const SHINS = [10, 11, 12, 13] as const;

const BONES: BoneSpec[] = [
  { parent: -1, at: [0, 0.68, 0] },
  { parent: BODY, at: [0, 0.12, 0.34] },
  { parent: NECK, at: [0, 0.36, 0.12] },
  { parent: GOAT_HEAD, at: [0.08, 0.06, -0.02] },
  { parent: GOAT_HEAD, at: [-0.08, 0.06, -0.02] },
  { parent: BODY, at: [0, 0.16, -0.42] },
  { parent: BODY, at: [0.13, -0.08, 0.28] },
  { parent: BODY, at: [-0.13, -0.08, 0.28] },
  { parent: BODY, at: [0.13, -0.06, -0.3] },
  { parent: BODY, at: [-0.13, -0.06, -0.3] },
  { parent: 6, at: [0, -0.32, 0] },
  { parent: 7, at: [0, -0.32, 0] },
  { parent: 8, at: [0, -0.34, 0] },
  { parent: 9, at: [0, -0.34, 0] },
];

const HORN: Rgb = [0.3, 0.25, 0.19];
const HOOF: Rgb = [0.09, 0.075, 0.065];
const MUZZLE: Rgb = [0.4, 0.31, 0.26];
const BRASS: Rgb = [0.62, 0.44, 0.14];

// Each goat of a herd has its own coat, so the player can tell them apart.
const COATS: { main: Rgb; dark: Rgb }[] = [
  { main: [0.74, 0.7, 0.62], dark: [0.55, 0.5, 0.42] },
  { main: [0.52, 0.36, 0.22], dark: [0.27, 0.18, 0.11] },
  { main: [0.62, 0.6, 0.58], dark: [0.24, 0.22, 0.21] },
  { main: [0.68, 0.55, 0.38], dark: [0.7, 0.67, 0.6] },
  { main: [0.42, 0.38, 0.35], dark: [0.66, 0.62, 0.56] },
];

// A horn that curves back, with rings around it. The monster has this exact shape as well.
export function horn(side: number, thick: number, tip: number, color: Rgb, bone: number): THREE.BufferGeometry[] {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * 0.045, 0.08, -0.01),
    new THREE.Vector3(side * 0.075, 0.25, -0.05),
    new THREE.Vector3(side * 0.12, 0.36, -0.15),
    new THREE.Vector3(side * 0.17, 0.4, -0.28),
  ]);
  const rings: Ring[] = [];
  for (let i = 0; i <= 14; i++) {
    const at = curve.getPointAt(i / 14);
    const reach = lerp(thick, tip, i / 14) * (i % 2 === 0 ? 1.06 : 0.92);
    rings.push({ at: [at.x, at.y, at.z], wide: reach * 0.85, deep: reach, light: (i % 2 === 0 ? 1.12 : 0.72) * lerp(0.75, 1.15, i / 14) });
  }
  return [skin(rings, color, bone, { sides: 8 })];
}

function createGeometry(coat: { main: Rgb; dark: Rgb }) {
  const { main, dark } = coat;
  const parts = [
    lump([0.42, 0.46, 0.9], [0, 0.02, -0.02], main, BODY, 1, 0.05, 3),
    lump([0.4, 0.42, 0.42], [0, 0.03, 0.26], main, BODY, 1, 0.05, 5),
    lump([0.38, 0.4, 0.4], [0, 0.06, -0.28], dark, BODY, 1, 0.05, 7),
    limb([0, -0.06, 0], [0, 0.4, 0.12], 0.15, 0.095, main, NECK, 6),
    limb([0, 0.03, 0.09], [0, -0.05, 0.13], 0.1, 0.1, BRASS, NECK, 6),
    limb([0, -0.05, 0.15], [0, -0.15, 0.17], 0.035, 0.055, BRASS, NECK, 6),
    lump([0.2, 0.21, 0.28], [0, 0.02, 0.02], main, GOAT_HEAD),
    limb([0, 0.01, 0.08], [0, -0.07, 0.27], 0.085, 0.055, MUZZLE, GOAT_HEAD, 6),
    limb([0, -0.08, 0.2], [0, -0.24, 0.17], 0.04, 0.008, dark, GOAT_HEAD, 4),
    limb([0, 0, 0], [0.19, -0.03, -0.02], 0.045, 0.02, dark, EAR_L, 4),
    limb([0, 0, 0], [-0.19, -0.03, -0.02], 0.045, 0.02, dark, EAR_R, 4),
    limb([0, 0, 0], [0, 0.1, -0.12], 0.05, 0.02, main, TAIL, 4),
    ...horn(1, 0.042, 0.01, HORN, GOAT_HEAD),
    ...horn(-1, 0.042, 0.01, HORN, GOAT_HEAD),
  ];
  LEGS.forEach((leg, i) => {
    parts.push(limb([0, 0.06, 0], [0, -0.33, 0], i < 2 ? 0.075 : 0.095, 0.045, main, leg));
    parts.push(limb([0, 0, 0], [0, -0.22, 0], 0.04, 0.03, dark, SHINS[i]!));
    parts.push(limb([0, -0.2, 0.01], [0, -0.28, 0.02], 0.036, 0.046, HOOF, SHINS[i]!));
  });
  return merge(parts);
}

export class GoatModel {
  readonly rig: Rig;
  private readonly offset: number;
  private alarm = 0;

  constructor(id: number, shared: SharedUniforms) {
    this.offset = id * 17.3 + 3;
    this.rig = new Rig(BONES, createGeometry(COATS[id % COATS.length]!), shared);
    this.rig.root.scale.setScalar(1.12);
    // Coats are pale, so they are toned down to keep their shape in the beam.
    this.rig.uniforms.uTint.value.setScalar(0.62);
  }

  pose(goat: Goat, herd: Herd, x: number, z: number, heading: number, eyeX: number, eyeZ: number, time: number, dt: number): void {
    const { rig } = this;
    const t = time + this.offset;
    const speed = clamp(goat.speed / 1.6, 0, 1.6);
    const phase = goat.walked * (goat.speed > 3 ? 3.2 : 6.2);
    this.alarm = lerp(this.alarm, herd.state === 'bolting' ? 1 : 0, 1 - Math.exp(-dt * 8));
    rig.root.position.set(x, rig.lift, z);
    rig.root.rotation.y = heading;
    this.poseLegs(phase, speed);
    this.poseIdle(t, speed);
    this.poseHead(goat, x, z, heading, eyeX, eyeZ, t, phase, speed);
    rig.sync();
  }

  private poseLegs(phase: number, speed: number): void {
    const { rig } = this;
    const gallop = this.alarm;
    LEGS.forEach((leg, i) => {
      const trot = i === 0 || i === 3 ? 0 : Math.PI;
      const offset = lerp(trot, i < 2 ? 0 : Math.PI, gallop);
      const swing = Math.sin(phase + offset) * 0.42 * speed;
      rig.turn(leg, swing + (i < 2 ? 0.02 : -0.16), 0, 0);
      rig.turn(SHINS[i]!, (i < 2 ? 0 : 0.16) + Math.max(0, Math.cos(phase + offset)) * 0.55 * speed, 0, 0);
    });
  }

  // A frozen goat only shifts its weight, flicks an ear or its tail, and turns its head a little.
  private poseIdle(t: number, speed: number): void {
    const { rig } = this;
    const sway = Math.sin(t * 0.7) * 0.02 * (1 - Math.min(speed, 1));
    const bounce = Math.abs(Math.sin(t * 6)) * 0.03 * Math.min(speed, 1) + this.alarm * 0.04;
    rig.bone(BODY).position.set(sway, 0.68 + Math.sin(t * 1.6) * 0.006 + bounce, 0);
    rig.turn(BODY, this.alarm * Math.sin(t * 13) * 0.09, 0, sway * 0.8);
    rig.turn(EAR_L, 0, 0, -0.1 + flick(t, 3.7) * 0.9 + this.alarm * 0.4);
    rig.turn(EAR_R, 0, 0, 0.1 - flick(t + 1.9, 4.3) * 0.9 - this.alarm * 0.4);
    rig.turn(TAIL, 0, Math.sin(t * 9) * 0.5 * flick(t + 0.7, 2.9), 0);
  }

  // A lit goat slowly turns its head towards the light.
  private poseHead(goat: Goat, x: number, z: number, heading: number, eyeX: number, eyeZ: number, t: number, phase: number, speed: number): void {
    const { rig } = this;
    const neck = rig.bone(NECK);
    const toLight = Math.atan2(eyeX - x, eyeZ - z) - heading;
    const wrapped = Math.atan2(Math.sin(toLight), Math.cos(toLight));
    const look = goat.lit && goat.speed < 0.2 ? clamp(wrapped, -1.25, 1.25) : Math.sin(t * 0.23) * Math.sin(t * 0.31) * 0.5 * (1 - Math.min(speed, 1));
    neck.rotation.y = lerp(neck.rotation.y, look * 0.75, 0.05);
    neck.rotation.x = 0.1 + Math.sin(phase * 2) * 0.05 * speed + this.alarm * 0.25;
    rig.turn(GOAT_HEAD, 0.05 - this.alarm * 0.25, neck.rotation.y * 0.5, 0);
  }

  dispose(): void {
    this.rig.dispose();
  }
}

// A short twitch that comes back every few seconds.
function flick(t: number, period: number): number {
  const at = (t % period) / period;
  return at < 0.09 ? Math.sin((at / 0.09) * Math.PI * 2) : 0;
}
