import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config.ts';
import { createNightUniforms } from '../src/render/nightShader.ts';
import { ShepherdModel } from '../src/render/shepherdModel.ts';
import type { Player } from '../src/sim/player.ts';
import { HEADING_EAST, HEADING_SOUTH, scene } from './scene.ts';

// Where the light leaves the flashlight, after the shepherd has held a pose for a while. Forward and right are measured
// from the middle of the shepherd.
function lensOf(changes: Partial<Player>, facing = HEADING_SOUTH) {
  const { player } = scene();
  Object.assign(player, { lightOn: true, ...changes });
  const model = new ShepherdModel({ night: createNightUniforms(), uFrameSeed: { value: 0 } });
  for (let i = 0; i < 120; i++) model.pose(player, 50, 50, facing, 0, 0, 1 / 60);
  const { x, y, z } = model.lens(new THREE.Vector3());
  const forward = (x - 50) * Math.sin(facing) + (z - 50) * Math.cos(facing);
  const right = (z - 50) * Math.sin(facing) - (x - 50) * Math.cos(facing);
  return { forward, right, height: y };
}

describe('the flashlight in the hand', () => {
  it.each([['south', HEADING_SOUTH], ['east', HEADING_EAST]])('is in front of the right hand when facing %s', (_, facing) => {
    const lens = lensOf({}, facing);
    expect(lens.forward).toBeGreaterThan(0.5);
    expect(lens.forward).toBeLessThan(1);
    expect(lens.right).toBeGreaterThan(0.1);
    expect(lens.right).toBeLessThan(0.5);
  });

  it('is about as high as the rules say while standing and running', () => {
    for (const gait of ['walk', 'run'] as const) {
      expect(Math.abs(lensOf({ gait }).height - CONFIG.light.handHeight)).toBeLessThan(0.25);
    }
  });

  it('is lower while crouching, but stays off the ground', () => {
    const { height, forward } = lensOf({ crouching: true });
    expect(height).toBeGreaterThan(0.35);
    expect(height).toBeLessThan(0.8);
    expect(forward).toBeGreaterThan(0.5);
  });

  it('stays nearly still while the shepherd is out of breath', () => {
    const { player } = scene();
    const model = new ShepherdModel({ night: createNightUniforms(), uFrameSeed: { value: 0 } });
    const step = (gait: 'run' | 'walk', speed: number) => {
      Object.assign(player, { lightOn: true, gait, vz: speed });
      model.pose(player, 50, 50, HEADING_SOUTH, 0, 0, 1 / 60);
      return model.lens(new THREE.Vector3()).y;
    };
    for (let i = 0; i < 300; i++) step('run', 5);
    for (let i = 0; i < 60; i++) step('walk', 0);
    let hardest = 0;
    const heights = Array.from({ length: 90 }, () => {
      const height = step('walk', 0);
      hardest = Math.max(hardest, model.puffs);
      return height;
    });
    expect(hardest).toBeGreaterThan(0.3);
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.08);
  });

  it('hangs down at the side when the light is off', () => {
    const { height, forward } = lensOf({ lightOn: false });
    expect(height).toBeLessThan(0.8);
    expect(forward).toBeLessThan(0.3);
  });
});

const HIPS = 0;
const HEAD = 2;
const HAT = 11;
const TORCH = 12;
const FEET = [13, 14];
const FRAME = 1 / 60;

// A shepherd at 50, 50 who is drawn frame by frame. The middle of the head is given as seen by the shepherd.
function body(changes: Partial<Player> = {}) {
  const { player } = scene();
  Object.assign(player, changes);
  const model = new ShepherdModel({ night: createNightUniforms(), uFrameSeed: { value: 0 } });
  const place = (bone: number) => new THREE.Vector3().setFromMatrixPosition(model.rig.bone(bone).matrixWorld);
  let time = 0;
  const step = (facing: number, frames = 1) => {
    for (let i = 0; i < frames; i++) {
      time += FRAME;
      player.walked += player.speed * FRAME;
      model.pose(player, 50, 50, facing, 0, time, FRAME);
    }
  };
  const head = (facing: number) => {
    const { x, z } = new THREE.Vector3(0, 0.1, 0).applyMatrix4(model.rig.bone(HEAD).matrixWorld);
    return { side: (x - 50) * Math.cos(facing) - (z - 50) * Math.sin(facing), ahead: (x - 50) * Math.sin(facing) + (z - 50) * Math.cos(facing) };
  };
  const hips = () => {
    const way = new THREE.Vector3(0, 0, 1).transformDirection(model.rig.bone(HIPS).matrixWorld);
    return Math.atan2(way.x, way.z);
  };
  return { player, model, step, place, head, hips };
}

const apart = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

describe('the barrel of the flashlight', () => {
  it.each([['standing', {}], ['running', { gait: 'run', vz: 5.4 }], ['crouched', { gait: 'crouch', crouching: true }], ['walking sideways', { vx: 3 }]] as const)('points along the light while %s', (_, changes) => {
    const { step, model } = body({ lightOn: true, ...changes });
    step(0, 90);
    model.flinch(1);
    for (let facing = 0; facing < 1.3; facing += 0.02) {
      step(facing);
      const barrel = new THREE.Vector3(0, -1, 0).transformDirection(model.rig.bone(TORCH).matrixWorld);
      expect(apart(model.aim(), facing)).toBeLessThan(0.04);
      expect(Math.abs(Math.asin(barrel.y))).toBeLessThan(0.06);
    }
  });
});

describe('the way the body leans', () => {
  const ways = Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8);

  it.each([['walk', 3], ['run', 5.4], ['crouch', 1.6]] as const)('never moves the head to the side in a %s', (gait, speed) => {
    const facing = 0.7;
    let furthest = 0;
    for (const lightOn of [false, true]) {
      for (const way of ways) {
        const { step, head } = body({ gait, lightOn, crouching: gait === 'crouch', vx: Math.sin(facing + way) * speed, vz: Math.cos(facing + way) * speed });
        step(facing, 60);
        for (let i = 0; i < 60; i++) {
          step(facing);
          furthest = Math.max(furthest, Math.abs(head(facing).side));
        }
      }
    }
    expect(furthest).toBeLessThan(0.05);
  });

  it('gets lower than most of the tall grass in a crouch, and stays above it while standing', () => {
    const top = (crouching: boolean) => {
      const { step, model } = body({ crouching });
      step(0, 90);
      return new THREE.Vector3(0, 0.17, 0).applyMatrix4(model.rig.bone(HAT).matrixWorld).y;
    };
    expect(top(true)).toBeLessThan(1.35);
    expect(top(false)).toBeGreaterThan(1.9);
  });

  it('gets darker while hidden', () => {
    const { player, model, step } = body({ crouching: true });
    step(0, 90);
    const open = model.rig.uniforms.uInDark.value;
    Object.assign(player, { hidden: true });
    step(0, 90);
    expect(model.rig.uniforms.uInDark.value).toBeLessThan(open * 0.5);
  });

  it('bends forward in a crouch, also when the hips point another way', () => {
    const { step, head } = body({ gait: 'crouch', crouching: true });
    step(0, 60);
    step(1.2, 60);
    expect(head(1.2).ahead).toBeGreaterThan(0.25);
  });
});

describe('the crouch', () => {
  const [CHEST, ARM_L, FORE_L, SHIN_L, SHIN_R, HEM] = [1, 3, 4, 8, 10, 15];

  it('sits low with a nearly straight back, one knee near the ground and the other one raised', () => {
    const { step, place } = body({ gait: 'crouch', crouching: true });
    step(0, 90);
    const back = place(HEAD).sub(place(CHEST));
    expect(Math.atan2(back.z, back.y)).toBeLessThan(0.7);
    expect(place(SHIN_R).y).toBeGreaterThan(0.05);
    expect(place(SHIN_R).y).toBeLessThan(0.2);
    expect(place(SHIN_L).y).toBeGreaterThan(place(SHIN_R).y + 0.2);
  });

  it('rests the free hand on the raised knee', () => {
    const { step, place, model } = body({ gait: 'crouch', crouching: true });
    step(0, 90);
    const hand = new THREE.Vector3(0, -0.3, 0).applyMatrix4(model.rig.bone(FORE_L).matrixWorld);
    expect(hand.distanceTo(place(SHIN_L))).toBeLessThan(0.14);
    expect(place(FORE_L).distanceTo(place(ARM_L))).toBeCloseTo(0.3 * 1.08);
  });

  it('lets the hem of the shirt hang down', () => {
    const { step, model } = body({ gait: 'crouch', crouching: true });
    step(0, 90);
    const down = new THREE.Vector3(0, -1, 0).transformDirection(model.rig.bone(HEM).matrixWorld);
    expect(down.y).toBeLessThan(-0.9);
  });

  it.each([['ahead', 0], ['backwards', Math.PI]])('sneaks %s without sliding its feet or pushing them into the ground', (_, way) => {
    const { step, place, model } = body({ gait: 'crouch', crouching: true, vx: Math.sin(way) * 1.6, vz: Math.cos(way) * 1.6 });
    step(0, 120);
    // The tip of the boot, which stays in its place while the heel comes up.
    const toes = () => FEET.map((foot) => new THREE.Vector3(0, -0.06, 0.17).applyMatrix4(model.rig.bone(foot).matrixWorld));
    let slid = 0;
    let held = 0;
    for (let i = 0; i < 120; i++) {
      const before = toes();
      step(0);
      for (const knee of [SHIN_L, SHIN_R]) expect(place(knee).y).toBeGreaterThan(0.05);
      toes().forEach((now, foot) => {
        expect(now.y).toBeGreaterThan(-0.02);
        if (now.y > 0.02 || before[foot]!.y > 0.02) return;
        slid += Math.abs(now.z - before[foot]!.z + Math.cos(way) * 1.6 * FRAME);
        held += 1.6 * FRAME;
      });
    }
    expect(held).toBeGreaterThan(1.5);
    expect(slid / held).toBeLessThan(0.25);
  });
});

describe('sneaking', () => {
  const [ARM_L, FORE_L, ARM_R, FORE_R] = [3, 4, 5, 6];

  it('gets up on bent legs, and stays lower than while standing', () => {
    const height = (changes: Partial<Player>) => {
      const { step, place } = body(changes);
      step(0, 90);
      return place(HIPS).y;
    };
    const sneaking = height({ gait: 'crouch', crouching: true, vz: 1.6 });
    expect(sneaking).toBeGreaterThan(height({ gait: 'crouch', crouching: true }) + 0.15);
    expect(sneaking).toBeLessThan(height({}) - 0.25);
  });

  it.each([['walking', { vz: 3 }], ['sneaking', { gait: 'crouch', crouching: true, vz: 1.6 }]] as const)('swings the arms against the legs while %s', (_, changes) => {
    const { step, place } = body(changes);
    step(0, 90);
    let together = 0;
    for (let i = 0; i < 120; i++) {
      step(0);
      const legs = place(FEET[0]!).z - place(FEET[1]!).z;
      const arms = place(FORE_L).sub(place(ARM_L)).z - place(FORE_R).sub(place(ARM_R)).z;
      together += legs * arms;
    }
    expect(together).toBeLessThan(0);
  });
});

describe('turning on the spot', () => {
  it.each([['standing', false], ['crouched', true]] as const)('only turns the upper body for a small turn while %s', (_, crouching) => {
    const { step, place, hips, model } = body({ crouching, lightOn: true });
    step(0, 90);
    const before = FEET.map(place);
    for (let facing = 0; facing < 1.3; facing += 0.05) step(facing);
    step(1.3, 60);
    FEET.forEach((foot, i) => expect(place(foot).distanceTo(before[i]!)).toBeLessThan(0.02));
    expect(apart(hips(), 0)).toBeLessThan(0.02);
    expect(apart(model.aim(), 1.3)).toBeLessThan(0.04);
  });

  it.each([['standing', false], ['crouched', true]] as const)('steps round until the whole body faces the new way after half a turn while %s', (_, crouching) => {
    const { step, place, hips } = body({ crouching });
    step(0, 90);
    let lifted = 0;
    for (let i = 1; i <= 60; i++) {
      step(Math.min(Math.PI, i * 0.157));
      lifted = Math.max(lifted, ...FEET.map((foot) => place(foot).y));
    }
    expect(apart(hips(), Math.PI)).toBeLessThan(0.05);
    expect(lifted).toBeGreaterThan(0.12);
  });

  it('never twists further than a body can', () => {
    const { step, hips } = body();
    step(0, 30);
    for (let i = 1; i < 200; i++) {
      step(i * 0.157);
      expect(apart(hips(), i * 0.157)).toBeLessThan(1.8);
    }
  });

  it('lines the legs up with the way of walking again', () => {
    const { player, step, hips } = body();
    step(0, 30);
    step(1.4, 30);
    Object.assign(player, { vx: Math.sin(1.4) * 3, vz: Math.cos(1.4) * 3 });
    step(1.4, 60);
    expect(apart(hips(), 1.4)).toBeLessThan(0.05);
  });
});
