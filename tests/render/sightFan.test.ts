import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/config.ts';
import { FAN_LENGTH, RAYS, ROWS, SHADOW_SCALE, SightFan } from '../../src/render/light/sightFan.ts';
import { TALL } from '../../src/sim/field.ts';
import { HEADING_SOUTH, type SceneOptions, scene } from '../scene.ts';

const FAR = 18.5;

// Looks south from the middle of the field and reads the fan straight ahead, at a distance in
// metres.
function lookSouth(options: SceneOptions, change: (fan: SightFan) => void = () => {}) {
  const { field } = scene(options);
  const fan = new SightFan();

  fan.trace(field, { x: 50, z: 50, heading: HEADING_SOUTH, halfAngle: 0.5, far: FAR, near: 3 });
  change(fan);
  fan.finish();

  return (away: number, ray = 0) => {
    const at = (Math.floor((away / FAN_LENGTH) * ROWS) * RAYS + ((ray + RAYS) % RAYS)) * 4;
    return {
      light: fan.cells[at]! / 255,
      eyes: fan.cells[at + 1]! / 255,
      shadow: (fan.cells[at + 2]! / 255) * SHADOW_SCALE,
    };
  };
}

describe('the sight fan', () => {
  it('is open on short grass', () => {
    const at = lookSouth({});
    for (const away of [0.5, 5, 12, 18]) {
      expect(at(away)).toMatchObject({ light: 1, eyes: 1, shadow: 0 });
    }
  });

  it('agrees with the light that reaches a goat', () => {
    const options: SceneOptions = { patches: [{ x: 50, z: 56, radius: 3, terrain: TALL }] };
    const at = lookSouth(options);
    const { field } = scene(options);

    // The fan is stored in steps of half a metre, so it may be off by the light lost in one step.
    for (const away of [2.25, 4.25, 6.25, 8.25, 12.25, 16.25]) {
      expect(Math.abs(at(away).light - field.lightBetween(50, 50, 50, 50 + away))).toBeLessThan(
        0.08,
      );
    }
  });

  it('lets light through grass that blocks the eyes', () => {
    const at = lookSouth({ patches: [{ x: 50, z: 56, radius: 3, terrain: TALL }] });
    expect(at(12).eyes).toBe(0);
    expect(at(12).light).toBeGreaterThan(0.25);
    expect(at(12).light).toBeLessThan(0.6);
  });

  it('is dark behind a large rock', () => {
    const at = lookSouth({ rocks: [{ x: 50, z: 56, r: 1, height: 2 }] });
    expect(at(4)).toMatchObject({ light: 1, eyes: 1 });
    expect(at(9)).toMatchObject({ light: 0, eyes: 0 });
  });

  it('throws a low shadow behind a small rock, which gets lower with the distance', () => {
    const height = CONFIG.light.lowRock - 0.2;
    const at = lookSouth({ rocks: [{ x: 50, z: 56, r: 0.6, height }] });

    expect(at(3).shadow).toBe(0);
    expect(at(6.6).shadow).toBeGreaterThan(0.4);
    expect(at(6.6).shadow).toBeLessThanOrEqual(height);
    expect(at(9).shadow).toBeLessThan(at(6.6).shadow);
    expect(at(18).shadow).toBe(0);
    expect(at(9).light).toBe(1);
    expect(at(9).eyes).toBe(0);
  });

  it('is dark behind an animal', () => {
    const at = lookSouth({}, (fan) => fan.addAnimal(0, 6, 0.3));
    expect(at(5).light).toBe(1);
    expect(at(8).light).toBe(0);
    expect(at(8, 20).light).toBe(1);
  });
});
