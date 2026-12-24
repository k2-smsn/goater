// THE FALL
// How the shepherd moves after the monster has caught them. They land on their back with the head
// away from the monster, kick, and then lie still. The hat and the flashlight leave the body.

import * as THREE from 'three';
import { angleDelta, lerp } from '../../sim/maths.ts';
import type { Spot } from '../../sim/types.ts';
import type { Loose, Mauling } from './mauling.ts';
import type { Rig } from './rig.ts';
import {
  ARM_L,
  ARM_R,
  BONES,
  CHEST,
  FOOT_L,
  FOOT_R,
  FORE_L,
  FORE_R,
  HAND_L,
  HAT,
  HEAD,
  HEM,
  HIPS,
  LEG_L,
  LEG_R,
  SHIN_L,
  SHIN_R,
  SPINE,
  TOES_L,
  TOES_R,
  TORCH,
} from './shepherdBody.ts';

export class Fall {
  // How the shepherd stood when the monster caught them, which the fall starts from.
  private stood: { hips: THREE.Vector3; facing: number; turns: THREE.Quaternion[] } | null = null;

  // Used again for every picture.
  private readonly placed = new THREE.Matrix4();
  private readonly free = new THREE.Matrix4();
  private readonly spot = new THREE.Vector3();
  private readonly lands = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly lies = new THREE.Quaternion();
  private readonly size = new THREE.Vector3();
  private readonly angles = new THREE.Euler(0, 0, 0, 'YXZ');

  // Moves the whole body. The place is where the shepherd lies.
  pose(rig: Rig, mauling: Mauling, { x, z }: Spot, time: number): void {
    const hips = rig.bone(HIPS);

    this.stood ??= {
      hips: hips.position.clone(),
      facing: rig.root.rotation.y,
      turns: rig.bones.map((bone) => bone.quaternion.clone()),
    };

    const { stood } = this;
    this.thrash(rig, mauling, time);

    const { fallen, lifted } = mauling;
    const shaken = Math.abs(mauling.jolt);

    rig.bones.forEach(({ quaternion }, i) => {
      quaternion.slerpQuaternions(stood.turns[i]!, this.turn.copy(quaternion), fallen);
    });

    hips.position.lerpVectors(
      stood.hips,
      this.spot.set(0, 0.14 + Math.sin(shaken * Math.PI) * 0.07 + lifted * 0.05, 0),
      fallen,
    );

    const around = Math.min(1, fallen * 1.6);
    rig.root.position.set(x, rig.lift, z);
    rig.root.rotation.y =
      stood.facing + angleDelta(stood.facing, mauling.heading + Math.PI) * around;
    rig.root.updateMatrixWorld(true);
    this.letGo(rig, HAT, mauling.hat, 0.12 + mauling.hat.roll, 0);
    this.letGo(rig, TORCH, mauling.torch, -Math.PI / 2, 0.36 * rig.root.scale.y);
    rig.sync();
  }

  // How the body moves on the ground, whatever is left of the way it stood.
  private thrash(rig: Rig, mauling: Mauling, time: number): void {
    const { struggle, strikes, lifted, jolt } = mauling;
    const shaken = Math.abs(jolt);
    const [left, right] = strikes;
    const still = 1 - struggle;
    const fight = (speed: number, shift: number) => Math.sin(time * speed + shift) * struggle;

    rig.turn(HIPS, -1.52, 0, fight(9, 0) * 0.1);

    // Every strike twists the chest and snaps the head to the side. Lifted by the chest, the head
    // falls back.
    const curl =
      0.1 + struggle * 0.22 - Math.max(left, right) * 0.16 + shaken * 0.16 + lifted * 0.8;

    rig.turn(SPINE, curl * 0.5, jolt * 0.2, jolt * 0.06);
    rig.turn(CHEST, curl * 0.5, jolt * 0.3, jolt * 0.06);
    rig.turn(HAND_L, -0.3 - struggle * 0.2 + fight(17, 3) * 0.4);
    rig.turn(HEM, 0.05 + struggle * 0.1 + lifted * 0.3, jolt * 0.2, 0);

    rig.turn(
      HEAD,
      0.1 + struggle * 0.3 + shaken * 0.35 - lifted * 0.9,
      fight(9, 1) * 0.5 * (1 - shaken) + jolt * 0.85 + still * 0.65 * (1 - shaken),
      0,
    );

    // The arms are held up against the monster, and drop to the sides at the end.
    rig.turn(
      ARM_L,
      lerp(0.02, -1.45, struggle) + fight(15, 0) * 0.5 - shaken * 0.4,
      0,
      lerp(1.15, 0.12, struggle) + shaken * 0.3,
    );

    rig.turn(FORE_L, lerp(-0.35, -0.8, struggle) + fight(13, 2) * 0.3, 0, 0);
    rig.turn(
      ARM_R,
      lerp(0.02, -1.35, struggle) + fight(14, 2) * 0.5 - shaken * 0.4,
      0,
      lerp(-0.75, -0.12, struggle) - shaken * 0.3,
    );

    rig.turn(FORE_R, lerp(-0.7, -0.9, struggle) + fight(12, 4) * 0.3, 0, 0);
    rig.turn(LEG_L, lerp(-0.04, -0.75, struggle) + fight(16, 0) * 0.6 - shaken * 0.3, 0, 0.16);
    rig.turn(SHIN_L, lerp(0.08, 1, struggle) + fight(16, 1) * 0.55, 0, 0);

    rig.turn(
      LEG_R,
      lerp(-0.42, -0.75, struggle) - fight(16, 0) * 0.6 - shaken * 0.3,
      -0.5 * still,
      -0.2,
    );

    rig.turn(SHIN_R, lerp(0.95, 1, struggle) - fight(16, 1) * 0.55, 0, 0);
    rig.turn(FOOT_L, 0.55);
    rig.turn(FOOT_R, 0.4);
    rig.turn(TOES_L, 0);
    rig.turn(TOES_R, 0);
  }

  // Lets a part leave the body. The middle is how far it is from its own joint to the point that
  // lands on the place.
  private letGo(rig: Rig, index: number, loose: Loose, pitch: number, middle: number): void {
    const { placed, free, spot, turn, size, lands, lies } = this;
    const bone = rig.bone(index);
    const parent = bone.parent!.matrixWorld;

    placed
      .compose(spot.set(...BONES[index]!.at), turn.identity(), size.set(1, 1, 1))
      .premultiply(parent);
    placed.decompose(spot, turn, size);

    const heading = loose.heading + (index === TORCH ? loose.roll : 0);
    lies.setFromEuler(this.angles.set(pitch, heading, 0));

    lands.set(
      loose.x - Math.sin(heading) * middle,
      rig.lift + loose.y,
      loose.z - Math.cos(heading) * middle,
    );

    spot.lerp(lands, loose.free);
    turn.slerp(lies, loose.free);
    free.compose(spot, turn, size).premultiply(placed.copy(parent).invert());
    free.decompose(bone.position, bone.quaternion, bone.scale);
  }

  // Puts everything back in its place for a new night.
  undo(rig: Rig): void {
    this.stood = null;
    for (const index of [HAT, TORCH]) {
      const bone = rig.bone(index);
      bone.position.set(...BONES[index]!.at);
      bone.quaternion.identity();
      bone.scale.set(1, 1, 1);
    }
  }
}
