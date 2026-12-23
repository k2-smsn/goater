import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Mauling, STRIKES } from '../src/render/mauling.ts';
import { createNightUniforms } from '../src/render/nightShader.ts';
import { ShepherdModel } from '../src/render/shepherdModel.ts';
import { HEADING_SOUTH, scene } from './scene.ts';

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
  it('throws the shepherd away from the monster, which lands on top', () => {
    const mauling = after(0.6);
    expect(Math.cos(mauling.heading)).toBeCloseTo(1);
    expect(mauling.fallen).toBe(1);
    expect(Math.hypot(mauling.monster.x - BODY.x, mauling.monster.z - BODY.z)).toBeLessThan(0.3);
    expect(mauling.monster.y).toBeCloseTo(0);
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
      if (mauling.hits()) hits++;
    }
    expect(hits).toBe(STRIKES.length + 1);
  });

  it('gets dark only after the light has gone out', () => {
    expect(after(1.85).dark).toBe(0);
    expect(after(1.95).light).toBe(0);
    expect(after(2.7).dark).toBe(1);
  });
});

describe('the shepherd on the ground', () => {
  it('lies flat with the hat beside them, and stands with the hat on again the next night', () => {
    const { player } = scene();
    const model = new ShepherdModel({ night: createNightUniforms(), uFrameSeed: { value: 0 } });
    const stand = () => {
      for (let i = 0; i < 60; i++) model.pose(player, BODY.x, BODY.z, HEADING_SOUTH, 0, 0, FRAME);
    };
    const place = (bone: number) => new THREE.Vector3().setFromMatrixPosition(model.rig.bone(bone).matrixWorld);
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
