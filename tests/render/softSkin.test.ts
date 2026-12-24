import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BONES, shepherdGeometry } from '../../src/render/bodies/shepherdBody.ts';
import { restPlaces, softSkin } from '../../src/render/bodies/softSkin.ts';
import type { Vec } from '../../src/render/shapes.ts';

// An arm that hangs down from its shoulder, with the elbow half way.
const ELBOW = 0.5;

const ARM: Vec[] = [
  [0, 1, 0],
  [0, ELBOW, 0],
];

const arm = (hollow = false) =>
  softSkin(
    [
      { at: [0, 1, 0], wide: 0.05, deep: 0.05, follows: 0 },
      { at: [0, 0.6, 0], wide: 0.05, deep: 0.05, follows: 0 },
      { at: [0, 0.4, 0], wide: 0.05, deep: 0.05, follows: 1 },
      { at: [0, 0, 0], wide: 0.05, deep: 0.05, follows: 1 },
    ],
    [1, 1, 1],
    [0, 1],
    ARM,
    { hollow },
  );

function corners(geometry: THREE.BufferGeometry) {
  const [position, second, bone, blend] = ['position', 'second', 'bone', 'blend'].map((name) =>
    geometry.getAttribute(name),
  ) as [THREE.BufferAttribute, THREE.BufferAttribute, THREE.BufferAttribute, THREE.BufferAttribute];

  return Array.from({ length: position.count }, (_, i) => ({
    one: new THREE.Vector3().fromBufferAttribute(position, i),
    two: new THREE.Vector3().fromBufferAttribute(second, i),
    bones: [bone.getX(i), blend.getX(i)] as const,
    share: blend.getY(i),
  }));
}

describe('a soft skin', () => {
  it('has its faces turned outwards', () => {
    const geometry = arm();
    const [position, normal] = [geometry.getAttribute('position'), geometry.getAttribute('normal')];
    for (let i = 0; i < position.count; i++) {
      const out = new THREE.Vector3(position.getX(i), 0, position.getZ(i));
      const facing = new THREE.Vector3().fromBufferAttribute(normal, i);
      if (Math.abs(facing.y) < 0.5) expect(out.dot(facing)).toBeGreaterThan(0);
    }
  });

  it('goes over from one bone to the next around the joint', () => {
    for (const { one, share } of corners(arm())) {
      const height = one.y + 1;
      if (height > 0.61) expect(share).toBe(0);
      if (Math.abs(height - ELBOW) < 0.01) expect(share).toBeCloseTo(0.5, 1);
    }
  });

  it('only turns hollow ends away from the moon', () => {
    const up = (hollow: boolean) => {
      const normal = arm(hollow).getAttribute('normal');
      return Array.from({ length: normal.count }, (_, i) => normal.getY(i)).filter((y) => y > 0.9)
        .length;
    };

    expect(up(false)).toBeGreaterThan(0);
    expect(up(true)).toBe(0);
  });
});

describe('the body of the shepherd', () => {
  it('is in the same place for both bones of every corner while standing', () => {
    const rest = restPlaces(BONES);
    let bending = 0;

    for (const { one, two, bones, share } of corners(shepherdGeometry())) {
      expect(share >= 0 && share <= 1).toBe(true);
      const apart = one
        .add(new THREE.Vector3(...rest[bones[0]]!))
        .distanceTo(two.add(new THREE.Vector3(...rest[bones[1]]!)));
      if (apart > 1e-5) {
        throw new Error(`A corner is ${apart} m apart between the bones ${bones.join(' and ')}.`);
      }

      if (share > 0.05 && share < 0.95) bending++;
    }

    expect(bending).toBeGreaterThan(500);
  });
});
