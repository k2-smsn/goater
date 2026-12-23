import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MonsterModel } from '../src/render/monsterModel.ts';
import { createNightUniforms } from '../src/render/nightShader.ts';
import type { Monster } from '../src/sim/monster.ts';
import { scene } from './scene.ts';

const HANDS = [8, 11];
const FEET = [14, 17];
const JAW = 5;
const FRAME = 1 / 60;

// A monster that goes north from 50, 50, with a function that moves it on by one frame.
function walking(changes: Partial<Monster>) {
  const { monster } = scene();
  Object.assign(monster, { x: 50, z: 50, prevX: 50, prevZ: 50, heading: Math.PI, prevHeading: Math.PI, walked: 0, speed: 0, roar: 0, ...changes });
  const model = new MonsterModel({ night: createNightUniforms(), uFrameSeed: { value: 0 } });
  let time = 0;
  const step = () => {
    time += FRAME;
    monster.walked += monster.speed * FRAME;
    monster.z -= monster.speed * FRAME;
    monster.roar = Math.max(0, monster.roar - FRAME);
    model.pose(monster, monster.x, monster.z, Math.PI, 1, time, FRAME, { x: 50, z: 20 });
  };
  const place = (bone: number) => new THREE.Vector3().setFromMatrixPosition(model.rig.bone(bone).matrixWorld);
  return { model, monster, step, place };
}

describe('the body of the monster', () => {
  it.each([['wander', 1.9], ['search', 2.3], ['chase', 5.8]] as const)('keeps its hands and feet on or above the ground when it is in %s', (state, speed) => {
    const { step, place } = walking({ state, speed });
    for (let i = 0; i < 240; i++) {
      step();
      for (const bone of [...HANDS, ...FEET]) {
        expect(place(bone).y).toBeGreaterThan(0.04);
        expect(place(bone).y).toBeLessThan(0.6);
      }
    }
  });

  it('does not slide its hands over the ground while it crawls', () => {
    const { step, place, monster } = walking({ state: 'wander', speed: 1.9 });
    for (let i = 0; i < 90; i++) step();
    let slid = 0;
    let held = 0;
    for (let i = 0; i < 120; i++) {
      const before = HANDS.map(place);
      step();
      HANDS.forEach((bone, hand) => {
        const now = place(bone);
        if (now.y > 0.08 || before[hand]!.y > 0.08) return;
        slid += now.distanceTo(before[hand]!);
        held += monster.speed * FRAME;
      });
    }
    expect(held).toBeGreaterThan(2);
    expect(slid / held).toBeLessThan(0.15);
  });

  it('rises, opens its jaw for the roar, and is back on its hands when it is over', () => {
    const { model, step, place } = walking({ state: 'chase', roar: 1.3 });
    const jaw = () => model.rig.bone(JAW).rotation.x;
    let widest = 0;
    let highest = 0;
    for (let i = 0; i < 78; i++) {
      step();
      widest = Math.max(widest, jaw());
      highest = Math.max(highest, place(HANDS[0]!).y);
    }
    expect(widest).toBeGreaterThan(0.9);
    expect(highest).toBeGreaterThan(1);
    for (let i = 0; i < 15; i++) step();
    expect(jaw()).toBeLessThan(0.6);
    expect(place(HANDS[0]!).y).toBeLessThan(0.4);
  });

  it('stands as high as a goat when it pretends to be one', () => {
    const { step, place } = walking({ state: 'mimic' });
    for (let i = 0; i < 90; i++) step();
    const head = place(4).y;
    expect(head).toBeGreaterThan(1.1);
    expect(head).toBeLessThan(1.7);
    for (const bone of [...HANDS, ...FEET]) expect(place(bone).y).toBeLessThan(0.1);
  });
});
