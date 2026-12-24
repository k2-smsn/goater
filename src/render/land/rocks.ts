// ROCKS
// Boulders with a few broken faces and worn edges. Smaller ones lie at their feet. The cracks and
// the moss are drawn by the material.

import * as THREE from 'three';
import { smoothstep } from '../../sim/maths.ts';
import { Rng } from '../../sim/rng.ts';
import { merge, type Rgb, tint, type Vec } from '../shapes.ts';

const STONE: Rgb = [0.25, 0.25, 0.245];
const VARIANTS = 3;

// The higher this is, the sharper the edges between the broken faces.
const SHARP = 42;

export function rockGeometries(): THREE.BufferGeometry[] {
  return Array.from({ length: VARIANTS }, (_, variant) => {
    const rng = new Rng(11 + variant * 5);
    const parts = [boulder([1.05, 0.8, 0.98], [0, 0.3, 0], 8, rng)];

    for (const [size, away] of [
      [0.42, 0.92],
      [0.3, 0.98],
      [0.2, 1.12],
      [0.13, 1.2],
    ] as const) {
      const angle = rng.range(0, Math.PI * 2);
      const at: Vec = [Math.sin(angle) * away, size * 0.25, Math.cos(angle) * away];

      parts.push(
        boulder(
          [size, size * rng.range(0.6, 0.85), size * rng.range(0.75, 1)],
          at,
          size > 0.25 ? 3 : 2,
          rng,
        ),
      );
    }

    return merge(parts);
  });
}

// Starts as a ball. Flat planes cut pieces off it, and where two of them meet the edge stays a
// little round.
function boulder(half: Vec, at: Vec, detail: number, rng: Rng): THREE.BufferGeometry {
  const cuts = Array.from({ length: 11 }, () => {
    const up = rng.range(-0.35, 1);
    const turn = rng.range(0, Math.PI * 2);
    const flat = Math.sqrt(1 - Math.min(1, up * up));

    return {
      way: new THREE.Vector3(Math.sin(turn) * flat, up, Math.cos(turn) * flat).normalize(),
      far: rng.range(0.62, 0.92),
    };
  });

  const waves = Array.from(
    { length: 5 },
    () => [rng.range(2, 7), rng.range(2, 7), rng.range(2, 7), rng.range(0, 6)] as const,
  );

  const spot = new THREE.Vector3();
  return tint(new THREE.IcosahedronGeometry(1, detail), STONE, (position, i) => {
    spot.fromBufferAttribute(position, i).normalize();
    let sum = 0;
    let nearest = 1;

    for (const { way, far } of cuts) {
      const reach = far / Math.max(spot.dot(way), 0.05);
      sum += Math.exp(-reach * SHARP);
      nearest = Math.min(nearest, reach);
    }

    const uneven =
      waves.reduce(
        (total, [x, y, z, start]) => total + Math.sin(spot.x * x + spot.y * y + spot.z * z + start),
        0,
      ) / waves.length;

    const reach = Math.min(1, -Math.log(sum + Math.exp(-SHARP)) / SHARP) + uneven * 0.035;

    // Edges are worn to a lighter colour, and the foot is dark from the wet ground.
    const edge = smoothstep(0.006, 0.022, nearest - reach + uneven * 0.035);
    const high = at[1] + spot.y * half[1] * reach;

    position.setXYZ(i, at[0] + spot.x * half[0] * reach, high, at[2] + spot.z * half[2] * reach);
    return (0.82 + 0.3 * edge + uneven * 0.25) * (0.5 + 0.5 * smoothstep(-0.05, 0.38, high));
  });
}
