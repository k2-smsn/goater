import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config.ts';
import { barnFrame, barnRoof, gapToBarn, isUnderRoof, lampPlace } from '../src/render/barn.ts';
import { FLOOR, floorAt } from '../src/sim/boards.ts';
import { createLayout, gateLeaf } from '../src/sim/layout.ts';
import { distance, lerp } from '../src/sim/maths.ts';
import { scene } from './scene.ts';

const { base } = scene().layout;
const { pen } = base;
const front = pen.z + pen.halfDepth;

describe('the raised floor', () => {
  it('is as high everywhere inside the walls', () => {
    for (const dx of [-0.9, 0, 0.9]) {
      for (const dz of [-0.9, 0, 0.9]) expect(floorAt(base, pen.x + dx * pen.halfWidth, pen.z + dz * pen.halfDepth)).toBe(FLOOR);
    }
  });

  it('is not there behind the barn, beside it and out on the field', () => {
    expect(floorAt(base, pen.x, pen.z - pen.halfDepth - 0.5)).toBe(0);
    expect(floorAt(base, pen.x + pen.halfWidth + 0.5, pen.z)).toBe(0);
    expect(floorAt(base, pen.x - pen.halfWidth - 0.5, front + 0.5)).toBe(0);
    expect(floorAt(base, 50, 60)).toBe(0);
  });

  it('is reached over the ramp without a step', () => {
    let last = 0;
    for (let z = front + 5; z > pen.z; z -= 0.05) {
      const height = floorAt(base, pen.x, z);
      expect(height).toBeGreaterThanOrEqual(last);
      expect(height - last).toBeLessThan(0.03);
      last = height;
    }
    expect(last).toBe(FLOOR);
  });
});

describe('the gate', () => {
  const layout = createLayout(1, 1);
  const { field } = layout;
  const inside = layout.base.pen;
  const wall = inside.z + inside.halfDepth;

  it('leaves room for the shepherd and for goats', () => {
    for (let z = wall + 3; z > inside.z; z -= 0.1) expect(field.isBlocked(inside.x, z, CONFIG.goat.radius + 0.1)).toBe(false);
  });

  it('is the only way in', () => {
    for (let x = inside.x - inside.halfWidth; x <= inside.x + inside.halfWidth; x += 0.1) {
      if (Math.abs(x - inside.x) > inside.gate / 2) expect(field.isBlocked(x, wall, 0.3)).toBe(true);
    }
  });

  it('has a leaf that nobody walks through', () => {
    const { hinge, end } = gateLeaf(layout.base);
    for (let t = 0; t <= 1; t += 0.05) expect(field.isBlocked(lerp(hinge.x, end.x, t), lerp(hinge.z, end.z, t), 0.3)).toBe(true);
  });
});

describe('the roof', () => {
  it('opens over the inside, the ramp and the ground behind the barn', () => {
    expect(isUnderRoof(base, pen.x, pen.z)).toBe(true);
    expect(isUnderRoof(base, pen.x, front + 1)).toBe(true);
    expect(isUnderRoof(base, pen.x, 3)).toBe(true);
  });

  it('stays closed where the night begins', () => {
    expect(isUnderRoof(base, base.x, base.z + 3)).toBe(false);
  });

  it('covers the whole floor', () => {
    const roof = barnRoof(base);
    roof.computeBoundingBox();
    const { min, max } = roof.boundingBox!;
    expect(min.x).toBeLessThan(pen.x - pen.halfWidth);
    expect(max.x).toBeGreaterThan(pen.x + pen.halfWidth);
    expect(min.z).toBeLessThan(pen.z - pen.halfDepth);
    expect(max.z).toBeGreaterThan(front);
    expect(min.y).toBeGreaterThan(FLOOR + 1.8);
  });
});

it('stands on the ground', () => {
  const frame = barnFrame(base);
  frame.computeBoundingBox();
  expect(frame.boundingBox!.min.y).toBeLessThanOrEqual(0);
  expect(frame.boundingBox!.min.y).toBeGreaterThan(-0.3);
});

it('hangs the lantern in the middle of the light that charges the flashlight', () => {
  const [x, , z] = lampPlace(base);
  expect(distance(x, z, base.x, base.z)).toBeLessThan(CONFIG.base.radius / 3);
});

it('measures the gap to the walls', () => {
  expect(gapToBarn(base, pen.x, pen.z)).toBe(0);
  expect(gapToBarn(base, pen.x, front + 4)).toBeCloseTo(4);
});
