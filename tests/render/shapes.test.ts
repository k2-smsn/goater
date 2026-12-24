import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Rig } from '../../src/render/bodies/rig.ts';
import type { SharedUniforms } from '../../src/render/light/materials.ts';
import { createNightUniforms } from '../../src/render/light/nightShader.ts';
import { ball, type Rgb, skin, type Vec } from '../../src/render/shapes.ts';

const GREY: Rgb = [0.5, 0.5, 0.5];
const shared: SharedUniforms = { night: createNightUniforms(), uFrameSeed: { value: 0 } };

// The volume inside a closed shape. It is negative when its faces look inwards.
function volume(geometry: THREE.BufferGeometry): number {
  const position = geometry.getAttribute('position');
  const corner = (i: number) => new THREE.Vector3().fromBufferAttribute(position, i);
  let sum = 0;

  for (let i = 0; i < position.count; i += 3) {
    sum += corner(i).dot(corner(i + 1).cross(corner(i + 2))) / 6;
  }

  return sum;
}

describe('a skin', () => {
  const ways: [string, Vec, Vec][] = [
    ['down', [0, 0, 0], [0, -1, 0]],
    ['up', [0, 0, 0], [0, 1, 0]],
    ['forward', [0, 0, 0], [0, 0, 1]],
    ['back', [0, 0, 0], [0, 0, -1]],
    ['to the side', [0, 0, 0], [1, 0, 0]],
    ['to the other side', [0, 0, 0], [-1, 0, 0]],
  ];

  it.each(ways)('that runs %s is closed and looks outwards', (_, from, to) => {
    const tube = skin(
      [
        { at: from, wide: 0.2, deep: 0.1 },
        { at: to, wide: 0.2, deep: 0.1 },
      ],
      GREY,
      3,
      { sides: 24 },
    );

    expect(volume(tube)).toBeCloseTo(Math.PI * 0.2 * 0.1, 2);
    expect(tube.getAttribute('bone').getX(0)).toBe(3);
  });

  it('is not twisted where its middle goes up and down', () => {
    const heights = [0, 0.03, 0, -0.03, 0];
    const body = skin(
      heights.map((y, i) => ({ at: [0, y, i * 0.25] as Vec, wide: 0.2, deep: 0.1 })),
      GREY,
      0,
      { sides: 24 },
    );

    expect(volume(body)).toBeCloseTo(Math.PI * 0.2 * 0.1, 2);
  });

  it('stays flat and round where its rings lie inside each other', () => {
    const brim = skin(
      [0.4, 0.3, 0.2, 0.1].map((reach) => ({
        at: [0, reach < 0.15 ? 0.1 : 0, 0] as Vec,
        wide: reach,
        deep: reach,
      })),
      GREY,
      0,
      { sides: 24, openStart: true },
    );

    brim.computeBoundingBox();
    expect(brim.boundingBox!.max.x).toBeCloseTo(0.4);
    expect(brim.boundingBox!.max.z).toBeCloseTo(0.4);

    const normals = brim.getAttribute('normal');
    for (let i = 0; i < normals.count; i++) expect(normals.getY(i)).toBeGreaterThan(0);
  });

  it('gets darker in its folds and keeps its colour elsewhere', () => {
    const tube = skin(
      [
        { at: [0, 0, 0], wide: 1, deep: 1, light: 0.5 },
        { at: [0, 1, 0], wide: 1, deep: 1 },
      ],
      GREY,
    );

    const colors = Array.from(tube.getAttribute('color').array as Float32Array);
    expect(Math.min(...colors)).toBeCloseTo(0.25);
    expect(Math.max(...colors)).toBeCloseTo(0.5);
  });

  it('has the same attributes as a ball, so the two can be merged', () => {
    const names = (geometry: THREE.BufferGeometry) => Object.keys(geometry.attributes).sort();
    expect(
      names(
        skin(
          [
            { at: [0, 0, 0], wide: 1, deep: 1 },
            { at: [0, 1, 0], wide: 1, deep: 1 },
          ],
          GREY,
        ),
      ),
    ).toEqual(names(ball([1, 1, 1], [0, 0, 0], GREY)));
  });
});

describe('a limb that reaches', () => {
  const rig = new Rig(
    [
      { parent: -1, at: [0, 1, 0] },
      { parent: 0, at: [0, -0.3, 0] },
    ],
    ball([1, 1, 1], [0, 0, 0], GREY),
    shared,
  );

  const end = (length: number) => {
    rig.sync();
    return new THREE.Vector3(0, -length, 0).applyMatrix4(rig.bone(1).matrixWorld);
  };

  const targets: Vec[] = [
    [0, -0.4, 0.2],
    [0.2, 0.3, 0.1],
    [-0.3, 0.1, 0.3],
    [0.1, -0.5, -0.1],
  ];

  it.each(targets)('gets to %s, %s, %s with an elbow and with a knee', (x, y, z) => {
    for (const folds of ['elbow', 'knee'] as const) {
      rig.reach(
        0,
        1,
        new THREE.Vector3(x, y, z),
        new THREE.Vector3(0.2, -0.3, folds === 'elbow' ? -1 : 1),
        0.28,
        folds,
      );

      expect(end(0.28).distanceTo(new THREE.Vector3(x, y + 1, z)), folds).toBeLessThan(0.002);
    }
  });

  it('stretches out towards a target that is too far away', () => {
    rig.reach(0, 1, new THREE.Vector3(0, -3, 3), new THREE.Vector3(0, 0, -1), 0.28);
    expect(end(0.28).distanceTo(new THREE.Vector3(0, 1, 0))).toBeCloseTo(0.58, 2);
  });
});
