// SOFT SKINS
// Smooth surfaces that bend at the joints of a body, for people in clothes. Every corner follows
// two bones, so an elbow or a shoulder has no seam. The shape is given by a few rings, and more
// rings are worked out between them.

import * as THREE from 'three';
import { clamp, lerp } from '../../sim/maths.ts';
import type { Rgb, Vec } from '../shapes.ts';
import type { BoneSpec } from './rig.ts';

export interface SoftRing {
  // The middle of the ring, measured from the ground below a body that stands with its arms down.
  at: Vec;

  // Half the size along the first direction of the skin, and half the size across it.
  wide: number;
  deep: number;

  // Makes the colour brighter or darker, for creases and for places that hardly any light reaches.
  light?: number;

  // Which bones of the chain the ring follows. 0 is the first one, 1 the second one, and 0.5 is
  // half way between them.
  follows?: number;

  // Below 1, the ring is more like a rounded box than an ellipse.
  round?: number;
}

export interface SoftOptions {
  sides?: number;

  // How many rings are drawn for each one that is given.
  steps?: number;

  // The direction that the width of the first ring runs in. The other rings turn along with the
  // skin.
  across?: Vec;

  // Keeps all rings level, for shapes such as a hat.
  level?: boolean;

  // Makes both closed ends dark, like the inside of a sleeve.
  hollow?: boolean;

  // Moves a corner and returns how bright it is. The angle goes round the ring, and along goes from
  // 0 to 1.
  change?: (spot: THREE.Vector3, angle: number, along: number) => number;
}

// Where every bone is while the body stands with its arms down.
export function restPlaces(bones: readonly BoneSpec[]): Vec[] {
  const place = ({ parent, at }: BoneSpec): Vec => {
    const from = parent < 0 ? ([0, 0, 0] as const) : place(bones[parent]!);
    return [from[0] + at[0], from[1] + at[1], from[2] + at[2]];
  };

  return bones.map(place);
}

// A smooth line through four numbers, between the second and the third.
function through(a: number, b: number, c: number, d: number, t: number): number {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

function fill(rings: readonly SoftRing[], steps: number): Required<SoftRing>[] {
  const filled: Required<SoftRing>[] = [];
  const last = rings.length - 1;

  for (let i = 0; i <= last * steps; i++) {
    const from = Math.min(last - 1, Math.floor(i / steps));
    const t = i / steps - from;

    const [a, b, c, d] = [-1, 0, 1, 2].map((shift) => rings[clamp(from + shift, 0, last)]!) as [
      SoftRing,
      SoftRing,
      SoftRing,
      SoftRing,
    ];

    const blend = (read: (ring: SoftRing) => number) =>
      through(read(a), read(b), read(c), read(d), t);

    filled.push({
      at: [blend((ring) => ring.at[0]), blend((ring) => ring.at[1]), blend((ring) => ring.at[2])],
      wide: Math.max(
        0.001,
        blend((ring) => ring.wide),
      ),
      deep: Math.max(
        0.001,
        blend((ring) => ring.deep),
      ),
      light: lerp(b.light ?? 1, c.light ?? 1, t),
      follows: lerp(b.follows ?? 0, c.follows ?? 0, t),
      round: lerp(b.round ?? 1, c.round ?? 1, t),
    });
  }

  return filled;
}

// The chain names the bones that the skin runs along, from its first ring to its last.
export function softSkin(
  given: readonly SoftRing[],
  color: Rgb,
  chain: readonly number[],
  rest: readonly Vec[],
  options: SoftOptions = {},
): THREE.BufferGeometry {
  const { sides = 14, steps = 3, level = false, hollow = false, change } = options;
  const rings = fill(given, steps);
  const places: number[] = [];
  const lights: number[] = [];
  const follows: number[] = [];
  const way = new THREE.Vector3();
  const across = new THREE.Vector3(...(options.across ?? [1, 0, 0]));
  const up = new THREE.Vector3();
  const spot = new THREE.Vector3();
  const boxy = (value: number, round: number) => Math.sign(value) * Math.abs(value) ** round;

  const add = (light: number, follow: number) => {
    places.push(spot.x, spot.y, spot.z);
    lights.push(light);
    follows.push(follow);
  };

  rings.forEach((ring, i) => {
    const before = rings[Math.max(0, i - 1)]!.at;
    const after = rings[Math.min(rings.length - 1, i + 1)]!.at;

    way.set(after[0] - before[0], after[1] - before[1], after[2] - before[2]);
    if (level || way.lengthSq() < 1e-9) way.set(0, 1, 0);
    way.normalize();

    // Every ring takes over the direction of the one before it, so the skin is never twisted.
    across.addScaledVector(way, -across.dot(way)).normalize();
    up.crossVectors(way, across);

    for (let side = 0; side < sides; side++) {
      const angle = (side / sides) * Math.PI * 2;
      spot
        .set(...ring.at)
        .addScaledVector(across, boxy(Math.cos(angle), ring.round) * ring.wide)
        .addScaledVector(up, boxy(Math.sin(angle), ring.round) * ring.deep);

      const light = change ? change(spot, angle, i / (rings.length - 1)) : 1;
      add(light * ring.light, ring.follows);
    }
  });

  const faces: number[] = [];
  for (let i = 0; i < rings.length - 1; i++) {
    for (let side = 0; side < sides; side++) {
      const a = i * sides + side;
      const b = i * sides + ((side + 1) % sides);
      faces.push(a, b, a + sides, b, b + sides, a + sides);
    }
  }

  const surface = places.length / 3;

  // Both ends are closed with corners of their own, so they do not round off the edge.
  const inside = hollow ? 0.15 : 1;

  for (const [ring, flip] of [
    [0, true],
    [rings.length - 1, false],
  ] as const) {
    const first = places.length / 3;
    for (let side = 0; side < sides; side++) {
      const from = ring * sides + side;
      spot.fromArray(places, from * 3);
      add(lights[from]! * inside, follows[from]!);
    }

    spot.set(...rings[ring]!.at);
    add(rings[ring]!.light * inside, rings[ring]!.follows);

    for (let side = 0; side < sides; side++) {
      const [a, b] = [first + side, first + ((side + 1) % sides)];
      faces.push(first + sides, ...(flip ? [b, a] : [a, b]));
    }
  }

  return dress(
    places,
    turnedOut(places, faces),
    lights,
    follows,
    hollow ? surface : Infinity,
    color,
    chain,
    rest,
  );
}

// The order of the corners decides which side of a face is drawn. The volume inside a closed skin
// is positive when its faces point outwards.
function turnedOut(places: readonly number[], faces: readonly number[]): number[] {
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let volume = 0;

  for (let i = 0; i < faces.length; i += 3) {
    volume += a
      .fromArray(places, faces[i]! * 3)
      .dot(b.fromArray(places, faces[i + 1]! * 3).cross(c.fromArray(places, faces[i + 2]! * 3)));
  }

  return volume >= 0
    ? [...faces]
    : faces.map((_, i) => faces[i % 3 === 0 ? i : i % 3 === 1 ? i + 1 : i - 1]!);
}

// Corners from the given one on belong to a hollow end. They face down, so the moon never lights
// the edge of a collar.
function dress(
  places: number[],
  faces: number[],
  lights: number[],
  follows: number[],
  hollowFrom: number,
  color: Rgb,
  chain: readonly number[],
  rest: readonly Vec[],
): THREE.BufferGeometry {
  const smooth = new THREE.BufferGeometry();
  smooth.setAttribute('position', new THREE.BufferAttribute(new Float32Array(places), 3));
  smooth.setAttribute('light', new THREE.BufferAttribute(new Float32Array(lights), 1));
  smooth.setAttribute('follows', new THREE.BufferAttribute(new Float32Array(follows), 1));
  smooth.setIndex(faces);
  smooth.computeVertexNormals();

  for (let i = hollowFrom; i < places.length / 3; i++) {
    smooth.getAttribute('normal').setXYZ(i, 0, -1, 0);
  }

  const geometry = smooth.toNonIndexed();
  const position = geometry.getAttribute('position');
  const { count } = position;
  const colors = new Float32Array(count * 3);
  const bone = new Float32Array(count);
  const second = new Float32Array(count * 3);
  const blend = new Float32Array(count * 2);

  for (let i = 0; i < count; i++) {
    const light = geometry.getAttribute('light').getX(i);
    const follow = clamp(geometry.getAttribute('follows').getX(i), 0, chain.length - 1);
    const from = Math.min(Math.max(0, chain.length - 2), Math.floor(follow));
    const [a, b] = [chain[from]!, chain[Math.min(chain.length - 1, from + 1)]!];
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];

    colors.set([color[0] * light, color[1] * light, color[2] * light], i * 3);
    second.set([x - rest[b]![0], y - rest[b]![1], z - rest[b]![2]], i * 3);
    position.setXYZ(i, x - rest[a]![0], y - rest[a]![1], z - rest[a]![2]);
    blend.set([b, follow - from], i * 2);
    bone[i] = a;
  }

  geometry.deleteAttribute('light');
  geometry.deleteAttribute('follows');
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('bone', new THREE.BufferAttribute(bone, 1));
  geometry.setAttribute('second', new THREE.BufferAttribute(second, 3));
  geometry.setAttribute('blend', new THREE.BufferAttribute(blend, 2));

  return geometry;
}

// Lets a stiff shape be merged with soft skins. It keeps following its one bone.
export function stiff(shape: THREE.BufferGeometry): THREE.BufferGeometry {
  const { count } = shape.getAttribute('position');
  const blend = new Float32Array(count * 2);

  for (let i = 0; i < count; i++) blend[i * 2] = shape.getAttribute('bone').getX(i);
  shape.setAttribute('second', shape.getAttribute('position').clone());
  shape.setAttribute('blend', new THREE.BufferAttribute(blend, 2));

  return shape;
}
