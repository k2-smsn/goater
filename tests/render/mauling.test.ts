import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BITES, Mauling, STRIKES } from '../../src/render/bodies/mauling.ts';
import { MonsterModel } from '../../src/render/bodies/monsterModel.ts';
import { ShepherdModel } from '../../src/render/bodies/shepherdModel.ts';
import { createNightUniforms } from '../../src/render/light/nightShader.ts';
import { HEADING_SOUTH, scene } from '../scene.ts';

const FRAME = 1 / 60;
const BODY = { x: 50, z: 50 };
const MONSTER = { x: 50, z: 49.2, heading: 0 };
const HEAD = 2;
const HAT = 11;
const OPEN = () => false;

function after(seconds: number, blocked: (x: number, z: number) => boolean = OPEN): Mauling {
  const mauling = new Mauling(BODY, MONSTER, blocked);
  for (let i = 0; i < Math.round(seconds / FRAME); i++) mauling.update(FRAME);
  return mauling;
}

describe('the mauling', () => {
  it('throws the shepherd away from the monster, which crouches beside them and faces the chest', () => {
    const mauling = after(0.6);
    expect(Math.cos(mauling.heading)).toBeCloseTo(1);
    expect(mauling.fallen).toBe(1);

    const { x, y, z, heading } = mauling.monster;
    expect(y).toBeCloseTo(0);

    // The chest lies between the hips and the head.
    const chest = { x: x + Math.sin(heading) * 0.7, z: z + Math.cos(heading) * 0.7 };

    expect(chest.x).toBeCloseTo(BODY.x);
    expect(chest.z).toBeGreaterThan(BODY.z + 0.3);
    expect(chest.z).toBeLessThan(BODY.z + 0.8);
  });

  it('faces the side where the flashlight lies, so its light falls on the monster', () => {
    const { heading, monster, torch } = after(0.7);
    expect(Math.sign(Math.sin(monster.heading - heading))).toBe(Math.sign(torch.x - BODY.x));
  });

  it('bites between the strikes', () => {
    for (const at of BITES) {
      const mauling = after(at + 0.02);
      expect(mauling.bite).toBeGreaterThan(0.9);
      expect(mauling.strikes[0] + mauling.strikes[1]).toBeLessThan(0.5);
    }
  });

  it('lifts the shepherd with both hands and slams them down with the last strike', () => {
    const [slam] = STRIKES[STRIKES.length - 1]!;
    expect(after(slam - 0.08).lifted).toBeGreaterThan(0.9);
    expect(after(slam + 0.02).lifted).toBe(0);
    expect(after(slam + 0.02).strikes).toEqual([1, 1]);
  });

  it('drags the shepherd off at the end, unless something is in the way', () => {
    const moved = (blocked?: (x: number, z: number) => boolean) => {
      const { shepherd } = after(2.7, blocked);
      return Math.hypot(shepherd.x - BODY.x, shepherd.z - BODY.z);
    };

    expect(moved()).toBeGreaterThan(0.8);
    expect(moved((x, z) => Math.hypot(x - BODY.x, z - BODY.z) > 1.3)).toBe(0);
  });

  it('does not throw anybody into something solid', () => {
    const wall = (_x: number, z: number) => z > 50.4;
    const mauling = after(0.6, wall);

    expect(wall(0, BODY.z + Math.cos(mauling.heading) * 1.1)).toBe(false);
    expect(wall(0, mauling.torch.z)).toBe(false);
  });

  it('strikes with the hand and at the time that the sound was made for', () => {
    for (const [at, hand] of STRIKES) {
      expect(after(at + 0.03).strikes[hand]).toBeCloseTo(1);
      expect(after(at - 0.14).strikes[hand]).toBeLessThan(0.1);
    }
  });

  it('counts every hit once', () => {
    const mauling = new Mauling(BODY, MONSTER, OPEN);
    let hits = 0;

    for (let i = 0; i < 180; i++) {
      mauling.update(FRAME);
      if (mauling.hits() > 0) hits++;
    }

    expect(hits).toBe(STRIKES.length + 1);
  });

  it('gets dark only after the light has gone out', () => {
    expect(after(1.85).dark).toBe(0);
    expect(after(1.95).light).toBe(0);
    expect(after(2.7).dark).toBe(1);
  });
});

describe('the monster over the shepherd', () => {
  it('rears up between the strikes and brings its hands down on the body', () => {
    const { monster } = scene();
    monster.state = 'chase';

    const model = new MonsterModel({ night: createNightUniforms(), uFrameSeed: { value: 0 } });
    const mauling = new Mauling(BODY, MONSTER, OPEN);
    const hand = (bone: number) =>
      new THREE.Vector3().setFromMatrixPosition(model.rig.bone(bone).matrixWorld);

    const until = (seconds: number) => {
      while (mauling.time < seconds) {
        mauling.update(FRAME);
        const { x, y, z, heading } = mauling.monster;

        const moment = { alpha: 1, time: mauling.time, dt: FRAME };
        const attack = { lift: y, blows: mauling };
        model.pose(monster, { x, z, heading }, BODY, moment, 'open', attack);
      }
    };

    until(0.52);
    const [left, right] = [hand(8), hand(11)];

    expect(Math.min(left.y, right.y)).toBeGreaterThan(1.1);
    until(STRIKES[0][0] + 0.01);

    expect(Math.min(hand(8).y, hand(11).y)).toBeLessThan(0.45);
  });
});

describe('the shepherd on the ground', () => {
  it('lies flat with the hat beside them, and stands with the hat on again the next night', () => {
    const { player } = scene();
    const model = new ShepherdModel({ night: createNightUniforms(), uFrameSeed: { value: 0 } });

    const stand = () => {
      for (let i = 0; i < 60; i++) {
        model.pose(
          player,
          { x: BODY.x, z: BODY.z, facing: HEADING_SOUTH, paces: 0, grass: 0 },
          0,
          FRAME,
        );
      }
    };

    const place = (bone: number) =>
      new THREE.Vector3().setFromMatrixPosition(model.rig.bone(bone).matrixWorld);

    stand();
    const worn = place(HAT).distanceTo(place(HEAD));
    const mauling = new Mauling(BODY, MONSTER, OPEN);

    for (let i = 0; i < 160; i++) {
      mauling.update(FRAME);
      model.fall(mauling, BODY.x, BODY.z, i * FRAME);
    }

    expect(place(HEAD).y).toBeLessThan(0.45);
    expect(place(HEAD).z).toBeGreaterThan(50.4);
    expect(place(HAT).y).toBeLessThan(0.2);
    expect(place(HAT).distanceTo(place(HEAD))).toBeGreaterThan(0.5);
    expect(model.lens(new THREE.Vector3()).y).toBeLessThan(0.2);
    model.standUp();
    stand();

    expect(place(HEAD).y).toBeGreaterThan(1.4);
    expect(place(HAT).distanceTo(place(HEAD))).toBeCloseTo(worn);
  });
});
