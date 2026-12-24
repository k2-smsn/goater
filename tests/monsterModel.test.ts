import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MonsterModel, type Footing } from '../src/render/monsterModel.ts';
import { createNightUniforms } from '../src/render/nightShader.ts';
import type { Monster } from '../src/sim/monster.ts';
import { scene } from './scene.ts';

const HANDS = [8, 11];
const FEET = [14, 17];
const HEAD = 4;
const JAW = 5;
const HAIR = [18, 19];
const FRAME = 1 / 60;

// A monster that goes north from 50, 50, with a function that moves it on by one frame.
function walking(changes: Partial<Monster>, footing: Footing = 'open') {
  const { monster } = scene();
  Object.assign(monster, { x: 50, z: 50, prevX: 50, prevZ: 50, heading: Math.PI, prevHeading: Math.PI, walked: 0, speed: 0, roar: 0, ...changes });
  const model = new MonsterModel({ night: createNightUniforms(), uFrameSeed: { value: 0 } });
  let time = 0;
  const step = () => {
    time += FRAME;
    monster.walked += monster.speed * FRAME;
    monster.z -= monster.speed * FRAME;
    monster.roar = Math.max(0, monster.roar - FRAME);
    model.pose(monster, monster.x, monster.z, Math.PI, 1, time, FRAME, { x: 50, z: 20 }, footing);
  };
  const run = (seconds: number) => {
    for (let i = 0; i < seconds / FRAME; i++) step();
  };
  const place = (bone: number) => new THREE.Vector3().setFromMatrixPosition(model.rig.bone(bone).matrixWorld);
  return { model, monster, step, run, place };
}

describe('the body of the monster', () => {
  it.each([['wander', 3.2], ['wander', 6.3], ['search', 3.7], ['investigate', 5.1]] as const)('crawls on its hands and feet in %s at %s metres per second, with its head low', (state, speed) => {
    const { step, place } = walking({ state, speed });
    for (let i = 0; i < 240; i++) {
      step();
      for (const bone of [...HANDS, ...FEET]) {
        expect(place(bone).y).toBeGreaterThan(0.04);
        expect(place(bone).y).toBeLessThan(0.6);
      }
      expect(place(HEAD).y).toBeLessThan(1);
    }
  });

  it('runs on its feet in the open, bent over, and does not slide', () => {
    const { step, run, place, monster } = walking({ state: 'chase', speed: 7.2 });
    run(1);
    let slid = 0;
    let held = 0;
    for (let i = 0; i < 120; i++) {
      const before = FEET.map(place);
      step();
      expect(place(HEAD).y).toBeGreaterThan(1.1);
      expect(place(HEAD).y).toBeLessThan(1.7);
      for (const bone of HANDS) expect(place(bone).y).toBeGreaterThan(0.2);
      FEET.forEach((bone, foot) => {
        const now = place(bone);
        expect(now.y).toBeGreaterThan(0.04);
        if (now.y > 0.08 || before[foot]!.y > 0.08) return;
        slid += now.distanceTo(before[foot]!);
        held += monster.speed * FRAME;
      });
    }
    expect(held).toBeGreaterThan(2);
    expect(slid / held).toBeLessThan(0.25);
  });

  it('reaches for a shepherd close by with one arm, which grows longer and stops short of them', () => {
    const { model, monster, place } = walking({ state: 'chase', speed: 7.2 });
    const player = { x: 50, z: 50 };
    // How far each hand is in front of the monster after a while at this distance.
    const hands = (away: number, changes: Partial<Monster> = {}) => {
      Object.assign(monster, { z: player.z + away, prevZ: player.z + away, ...changes });
      for (let i = 0; i < 60; i++) {
        monster.walked += monster.speed * FRAME;
        model.pose(monster, monster.x, monster.z, Math.PI, 1, i * FRAME, FRAME, player);
      }
      return HANDS.map((bone) => monster.z - place(bone).z).sort((a, b) => b - a) as [number, number];
    };
    expect(hands(9)[0]).toBeLessThan(1.3);
    const [reaching, other] = hands(3);
    expect(reaching).toBeGreaterThan(2.2);
    expect(reaching).toBeLessThan(2.8);
    expect(other).toBeLessThan(1.3);
    expect(hands(1.2)[0]).toBeLessThan(1);
    expect(hands(3, { roar: 0.5, speed: 0 })[0]).toBeLessThan(1.3);
    expect(hands(3, { state: 'search', roar: 0, speed: 3.7 })[0]).toBeLessThan(1.3);
  });

  it('drops to its hands and gets up again in tall grass', () => {
    const { monster, run, place } = walking({ state: 'chase', speed: 5 }, 'grass');
    run(1);
    expect(place(HEAD).y).toBeLessThan(1);
    monster.bobPhase = monster.prevBobPhase = 0.5;
    run(1);
    expect(place(HEAD).y).toBeGreaterThan(1.1);
  });

  it.each([3.2, 6.3])('does not slide its hands over the ground while it crawls at %s metres per second', (speed) => {
    const { step, place, monster } = walking({ state: 'wander', speed });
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

  it('hunts on its hands in mud, where it leaves the prints of hands', () => {
    const { run, step, place } = walking({ state: 'chase', speed: 4 }, 'mud');
    run(1);
    let lowest = 1;
    for (let i = 0; i < 60; i++) {
      step();
      lowest = Math.min(lowest, place(HANDS[0]!).y);
      expect(place(HEAD).y).toBeLessThan(1.1);
    }
    expect(lowest).toBeLessThan(0.08);
  });

  it('stands up like a person to roar, opens its jaw, and bends down again when it is over', () => {
    const { model, step, place } = walking({ state: 'chase', roar: 1.3 });
    const jaw = () => model.rig.bone(JAW).rotation.x;
    let widest = 0;
    let highest = 0;
    for (let i = 0; i < 78; i++) {
      step();
      widest = Math.max(widest, jaw());
      highest = Math.max(highest, place(HEAD).y);
    }
    expect(widest).toBeGreaterThan(0.9);
    expect(highest).toBeGreaterThan(1.75);
    for (let i = 0; i < 15; i++) step();
    expect(jaw()).toBeLessThan(0.6);
    expect(place(HEAD).y).toBeLessThan(1.6);
  });

  it.each(['wander', 'search', 'investigate', 'mimic'] as const)('has no glow in its eyes in %s', (state) => {
    const { model, run } = walking({ state, speed: 1 });
    run(1);
    expect(model.glare).toBe(0);
  });

  it('lights up its eyes with the roar, and lets them fade when it gives up', () => {
    const { model, monster, run } = walking({ state: 'chase', roar: 1.3 });
    run(0.4);
    expect(model.glare).toBe(1);
    monster.state = 'search';
    run(0.4);
    expect(model.glare).toBeGreaterThan(0.3);
    expect(model.glare).toBeLessThan(1);
    run(1.2);
    expect(model.glare).toBe(0);
  });

  it.each([['wander', 0], ['search', 0], ['chase', 1.3]] as const)('lets its hair hang down in %s, however it holds its head', (state, roar) => {
    const { model, run } = walking({ state, roar });
    run(0.7);
    for (const bone of HAIR) {
      const down = new THREE.Vector3(0, -1, 0).transformDirection(model.rig.bone(bone).matrixWorld);
      expect(down.y).toBeLessThan(-0.85);
    }
  });
});
