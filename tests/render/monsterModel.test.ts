import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { type Footing, MonsterModel } from '../../src/render/bodies/monsterModel.ts';
import { createNightUniforms } from '../../src/render/light/nightShader.ts';
import type { Monster } from '../../src/sim/monster.ts';
import { scene } from '../scene.ts';

const HANDS = [8, 11];
const FEET = [14, 17];
const HEAD = 4;
const JAW = 5;
const HAIR = [18, 19];
const FRAME = 1 / 60;

// A monster that goes north from 50, 50, with a function that moves it on by one frame.
function walking(changes: Partial<Monster>, footing: Footing = 'open') {
  const { monster } = scene();
  Object.assign(monster, {
    x: 50,
    z: 50,
    prevX: 50,
    prevZ: 50,
    heading: Math.PI,
    prevHeading: Math.PI,
    walked: 0,
    speed: 0,
    growl: 0,
    ...changes,
  });

  const model = new MonsterModel({ night: createNightUniforms(), uFrameSeed: { value: 0 } });
  let time = 0;

  const step = () => {
    time += FRAME;
    monster.walked += monster.speed * FRAME;
    monster.z -= monster.speed * FRAME;
    monster.growl = Math.max(0, monster.growl - FRAME);
    const stance = { x: monster.x, z: monster.z, heading: Math.PI };
    model.pose(monster, stance, { x: 50, z: 20 }, { alpha: 1, time, dt: FRAME }, footing);
  };

  const run = (seconds: number) => {
    for (let i = 0; i < seconds / FRAME; i++) step();
  };
  const place = (bone: number) =>
    new THREE.Vector3().setFromMatrixPosition(model.rig.bone(bone).matrixWorld);

  return { model, monster, step, run, place };
}

describe('the body of the monster', () => {
  it.each([
    ['wander', 3.2],
    ['wander', 6.3],
    ['search', 3.7],
    ['investigate', 5.1],
  ] as const)(
    'crawls on its hands and feet in %s at %s metres per second, with its head low',
    (state, speed) => {
      const { step, place } = walking({ state, speed });
      for (let i = 0; i < 240; i++) {
        step();
        for (const bone of [...HANDS, ...FEET]) {
          expect(place(bone).y).toBeGreaterThan(0.04);
          expect(place(bone).y).toBeLessThan(0.6);
        }

        expect(place(HEAD).y).toBeLessThan(1);
      }
    },
  );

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

  it('drops to its hands and gets up again in tall grass', () => {
    const { monster, run, place } = walking({ state: 'chase', speed: 5 }, 'grass');
    run(1);

    expect(place(HEAD).y).toBeLessThan(1);
    monster.bobPhase = monster.prevBobPhase = 0.5;
    run(1);

    expect(place(HEAD).y).toBeGreaterThan(1.1);
  });

  it.each([3.2, 6.3])(
    'does not slide its hands over the ground while it crawls at %s metres per second',
    (speed) => {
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
    },
  );

  it('hunts on its hands in mud', () => {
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

  it('stands up like a person to stare with its mouth shut, opens its jaw to growl, and bends down again to run', () => {
    const { model, monster, step, run, place } = walking({ state: 'stare' });
    const jaw = () => model.rig.bone(JAW).rotation.x;

    run(1.3);
    expect(place(HEAD).y).toBeGreaterThan(1.75);
    expect(jaw()).toBeLessThan(0.2);
    Object.assign(monster, { state: 'chase', growl: 0.5 });

    let widest = 0;
    for (let i = 0; i < 30; i++) {
      step();
      widest = Math.max(widest, jaw());
    }

    expect(widest).toBeGreaterThan(0.9);
    monster.speed = 7;
    run(0.4);

    expect(jaw()).toBeLessThan(0.6);
    expect(place(HEAD).y).toBeLessThan(1.6);
  });

  it.each(['wander', 'mimic'] as const)('keeps its eyes white in %s', (state) => {
    const { model, run } = walking({ state, speed: 1 });
    run(1);
    expect(model.glare).toBe(0);
  });

  it.each(['investigate', 'stare', 'chase', 'search'] as const)('has red eyes in %s', (state) => {
    const { model, run } = walking({ state, speed: 1 });
    run(0.4);
    expect(model.glare).toBe(1);
  });

  it('has red eyes when it sees the shepherd, whatever it was doing', () => {
    const sees = walking({ state: 'wander', seesPlayer: true });
    sees.run(0.4);
    expect(sees.model.glare).toBe(1);
  });

  it('keeps its eyes red while it searches, and white again when it goes back to roaming', () => {
    const { model, monster, run } = walking({ state: 'stare' });
    run(0.4);
    monster.state = 'search';
    run(3);

    expect(model.glare).toBe(1);
    monster.state = 'wander';
    run(0.4);

    expect(model.glare).toBeGreaterThan(0.3);
    expect(model.glare).toBeLessThan(1);
    run(1.2);

    expect(model.glare).toBe(0);
  });

  it.each([
    ['wander', 0],
    ['search', 0],
    ['stare', 0],
    ['chase', 1.3],
  ] as const)('lets its hair hang down in %s, however it holds its head', (state, growl) => {
    const { model, run } = walking({ state, growl });
    run(0.7);
    for (const bone of HAIR) {
      const down = new THREE.Vector3(0, -1, 0).transformDirection(model.rig.bone(bone).matrixWorld);
      expect(down.y).toBeLessThan(-0.85);
    }
  });
});
