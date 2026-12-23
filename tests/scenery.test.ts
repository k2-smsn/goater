import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { treeGeometry } from '../src/render/plants.ts';
import { rockGeometries } from '../src/render/rocks.ts';

// The furthest a shape reaches from its middle between two heights.
function reach(shape: THREE.BufferGeometry, low: number, high: number): number {
  const position = shape.getAttribute('position');
  let far = 0;
  for (let i = 0; i < position.count; i++) {
    if (position.getY(i) >= low && position.getY(i) <= high) far = Math.max(far, Math.hypot(position.getX(i), position.getZ(i)));
  }
  return far;
}

describe('rocks and trees', () => {
  it('has rocks as wide and as high as the rules say', () => {
    for (const rock of rockGeometries()) {
      rock.computeBoundingBox();
      expect(rock.boundingBox!.max.y).toBeGreaterThan(0.85);
      expect(rock.boundingBox!.max.y).toBeLessThan(1.2);
      // Whoever walks past stops 0.95 from the middle. Only low stones may lie further out.
      expect(reach(rock, 0.4, 2)).toBeGreaterThan(0.75);
      expect(reach(rock, 0.4, 2)).toBeLessThan(1.1);
    }
  });

  it('has trunks as thick as the rules say, and crowns above the head of the shepherd', () => {
    for (const variant of [0, 1]) {
      const { wood, leaves } = treeGeometry(variant);
      expect(reach(wood, 0.5, 0.95)).toBeLessThan(0.42);
      leaves.computeBoundingBox();
      expect(leaves.boundingBox!.max.y).toBeGreaterThan(3);
    }
  });

  it('has smooth surfaces that face outwards', () => {
    for (const rock of rockGeometries()) {
      const position = rock.getAttribute('position');
      const normal = rock.getAttribute('normal');
      for (let i = 0; i < position.count; i++) {
        if (position.getY(i) < 0.95) continue;
        expect(normal.getY(i)).toBeGreaterThan(0);
      }
    }
  });
});
