import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/config.ts';
import {
  blendFaces,
  createFace,
  DarkEyes,
  EYE_SHINE,
  type Face,
} from '../../src/render/bodies/eyes.ts';
import { goatShape } from '../../src/render/bodies/goatBody.ts';
import { GoatModel } from '../../src/render/bodies/goatModel.ts';
import { MonsterModel } from '../../src/render/bodies/monsterModel.ts';
import type { Glows } from '../../src/render/light/glows.ts';
import { createNightUniforms } from '../../src/render/light/nightShader.ts';
import type { Rgb } from '../../src/render/shapes.ts';
import { TALL } from '../../src/sim/field.ts';
import type { MonsterState } from '../../src/sim/monster.ts';
import { type SceneOptions, scene } from '../scene.ts';

const SHEPHERD = { x: 50, z: 50 };
const TO_CAMERA = 0;
const FROM_CAMERA = Math.PI;
const FRAME = 1 / 60;

interface Dot {
  x: number;
  y: number;
  z: number;
  size: number;
  color: Rgb;
  power: number;
}

const shared = () => ({ night: createNightUniforms(), uFrameSeed: { value: 0 } });

// Draws the eyes of one animal for half a second and returns the last points, first the brighter
// one.
function dotsOf(
  face: Face,
  at: { x: number; z: number },
  {
    red = 0,
    lit = 0,
    shepherd = SHEPHERD,
    ...options
  }: SceneOptions & { red?: number; lit?: number; shepherd?: { x: number; z: number } } = {},
): Dot[] {
  const { field, layout } = scene(options);
  const eyes = new DarkEyes();
  const camera = new THREE.Vector3(shepherd.x, 13, shepherd.z + 15);
  let dots: Dot[] = [];

  const glows = {
    add: ({ x, y, z }: THREE.Vector3Like, size: number, color: Rgb, power: number) =>
      power >= 0.01 && dots.push({ x, y, z, size, color, power }),
  };

  for (let i = 0; i < 30; i++) {
    dots = [];
    const from = { field, shepherd, camera, base: layout.base };
    eyes.draw(glows as unknown as Glows, face, at, from, { red, lit }, FRAME);
  }

  return dots.sort((a, b) => b.power - a.power);
}

function goatFace(x: number, z: number, heading: number): Face {
  const model = new GoatModel(0, goatShape(0), shared());
  const still = { speed: 0, walked: 0, lit: false, home: false };
  const clock = { time: 0, dt: FRAME };
  model.pose(still, { state: 'frozen' }, { x, z, heading }, SHEPHERD, clock);

  return model.face(createFace());
}

function monsterIn(state: MonsterState, x: number, z: number, heading: number) {
  const { monster } = scene();
  Object.assign(monster, { state, x, z, prevX: x, prevZ: z, heading, prevHeading: heading });

  const model = new MonsterModel(shared());
  const moment = { alpha: 1, time: 0, dt: FRAME };
  for (let i = 0; i < 60; i++) model.pose(monster, { x, z, heading }, SHEPHERD, moment);

  return { face: model.face(createFace()), red: model.glare };
}

// A face at the height of a goat that looks the given way.
function plainFace(x: number, z: number, heading: number): Face {
  return {
    middle: new THREE.Vector3(x, 0.9, z),
    ahead: new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading)),
    aside: new THREE.Vector3(Math.cos(heading), 0, -Math.sin(heading)),
  };
}

const brightest = (dots: Dot[]) => dots[0]?.power ?? 0;

describe('eyes in the dark', () => {
  it('look the same for a goat and for a monster that roams', () => {
    const at = { x: 42, z: 50 };
    const goat = dotsOf(goatFace(at.x, at.z, TO_CAMERA), at);
    const { face, red } = monsterIn('wander', at.x, at.z, TO_CAMERA);
    const monster = dotsOf(face, at, { red });

    expect(goat).toHaveLength(2);
    expect(monster).toHaveLength(2);

    monster.forEach((dot, i) => {
      expect(dot.color).toEqual(goat[i]!.color);
      expect(dot.color).toEqual([...EYE_SHINE]);
      expect(dot.size).toBe(goat[i]!.size);
    });

    expect(brightest(monster)).toBeCloseTo(brightest(goat), 2);
    const gap = ([a, b]: Dot[]) => Math.hypot(a!.x - b!.x, a!.y - b!.y, a!.z - b!.z);

    expect(gap(monster)).toBeCloseTo(gap(goat), 3);
  });

  it('look the same for a goat and for a monster that pretends to be one', () => {
    const at = { x: 42, z: 50 };
    const { face, red } = monsterIn('mimic', at.x, at.z, TO_CAMERA);
    const pretends = dotsOf(blendFaces(face, goatFace(at.x, at.z, TO_CAMERA), 1), at, { red });

    expect(pretends).toEqual(dotsOf(goatFace(at.x, at.z, TO_CAMERA), at));
  });

  it.each(['investigate', 'chase', 'search'] as const)('are red and clearer in %s', (state) => {
    const at = { x: 42, z: 50 };
    const { face, red } = monsterIn(state, at.x, at.z, TO_CAMERA);
    const chasing = dotsOf(face, at, { red });

    for (const dot of chasing) {
      expect(dot.color[0]).toBeGreaterThan(0.9);
      expect(dot.color[1]).toBeLessThan(0.1);
    }

    expect(brightest(chasing)).toBeGreaterThan(brightest(dotsOf(face, at)) * 3);
  });

  it('show in every direction, further than the shepherd sees in the dark', () => {
    const away = CONFIG.vision.darkRange + 3;
    for (const [x, z] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const at = { x: 50 + x * away, z: 50 + z * away };
      expect(brightest(dotsOf(plainFace(at.x, at.z, TO_CAMERA), at))).toBeGreaterThan(0.2);
    }
  });

  it('get fainter with the distance, and are gone from far away unless they are red', () => {
    const power = (away: number, red = 0) =>
      brightest(dotsOf(plainFace(50 - away, 50, TO_CAMERA), { x: 50 - away, z: 50 }, { red }));

    expect(power(5)).toBeGreaterThan(power(10));
    expect(power(10)).toBeGreaterThan(power(14));
    expect(power(20)).toBe(0);
    expect(power(20, 1)).toBeGreaterThan(power(5));
  });

  it('are hidden when the face is turned away from the camera, but not when they are red', () => {
    const at = { x: 42, z: 50 };
    expect(dotsOf(plainFace(at.x, at.z, FROM_CAMERA), at)).toHaveLength(0);
    expect(dotsOf(plainFace(at.x, at.z, FROM_CAMERA), at, { red: 1 })).toHaveLength(2);

    // From beside it, only one eye is seen.
    expect(dotsOf(plainFace(at.x, at.z, Math.PI / 2), at)).toHaveLength(1);
  });

  it('are hidden behind something solid, seen from the shepherd or from the camera', () => {
    const at = { x: 42, z: 50 };
    const behind = (x: number, z: number, height: number) =>
      dotsOf(plainFace(at.x, at.z, TO_CAMERA), at, { red: 1, rocks: [{ x, z, r: 0.7, height }] });

    expect(behind(46, 50, 2)).toHaveLength(0);
    expect(behind(42.2, 51.5, 2.5)).toHaveLength(0);

    // The camera looks over a low rock, and over one that is further away.
    expect(behind(42.2, 51.5, 0.8)).toHaveLength(2);
    expect(behind(42.6, 55, 2.5)).toHaveLength(2);
  });

  it('are dimmed by tall grass, but never put out', () => {
    const at = { x: 41, z: 50 };
    const patches = [{ x: 44, z: 50, radius: 7, terrain: TALL }] as const;
    const open = brightest(dotsOf(plainFace(at.x, at.z, TO_CAMERA), at));
    const grass = brightest(
      dotsOf(plainFace(at.x, at.z, TO_CAMERA), at, { patches: [...patches] }),
    );

    expect(grass).toBeLessThan(open * 0.8);
    expect(grass).toBeGreaterThan(open * 0.3);
  });

  it('are weaker in the flashlight', () => {
    const at = { x: 42, z: 50 };
    for (const red of [0, 1]) {
      const power = (lit: number) =>
        brightest(dotsOf(plainFace(at.x, at.z, TO_CAMERA), at, { red, lit }));
      expect(power(1)).toBeLessThan(power(0) * 0.5);
    }
  });

  it('do not glow in the light of the lantern', () => {
    const { layout } = scene();
    const at = { x: layout.base.x - 5, z: layout.base.z + 2 };
    const face = plainFace(at.x, at.z, TO_CAMERA);

    expect(dotsOf(face, at, { shepherd: { x: at.x + 4, z: at.z + 3 } })).toHaveLength(0);
  });
});
