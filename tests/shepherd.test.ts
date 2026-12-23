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

  it('hangs down at the side when the light is off', () => {
    const { height, forward } = lensOf({ lightOn: false });
    expect(height).toBeLessThan(0.8);
    expect(forward).toBeLessThan(0.3);
  });
});
