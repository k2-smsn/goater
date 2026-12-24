// LOW POLY SHAPES
// Small building blocks for models made in code. Most shapes have flat faces, and a skin is smooth.
// All of them have one colour per corner, so any number of them can be merged into a single mesh
// and drawn at once.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lerp } from '../sim/maths.ts';
import { Rng } from '../sim/rng.ts';

export type Rgb = readonly [number, number, number];
export type Vec = readonly [number, number, number];

export function mixed(a: Rgb, b: Rgb, share: number): Rgb {
  return [lerp(a[0], b[0], share), lerp(a[1], b[1], share), lerp(a[2], b[2], share)];
}

// Makes a colour darker below 1 and brighter above it.
export function shaded(color: Rgb, amount: number): Rgb {
  return [color[0] * amount, color[1] * amount, color[2] * amount];
}

function finish(geometry: THREE.BufferGeometry, color: Rgb, bone = 0): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  flat.deleteAttribute('uv');
  flat.computeVertexNormals();

  return paint(flat, color, bone);
}

function paint(flat: THREE.BufferGeometry, color: Rgb, bone: number): THREE.BufferGeometry {
  const count = flat.getAttribute('position').count;
  const colors = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) colors.set(color, i * 3);
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  flat.setAttribute('bone', new THREE.BufferAttribute(new Float32Array(count).fill(bone), 1));

  return flat;
}

export function box(
  size: Vec,
  at: Vec,
  color: Rgb,
  bone = 0,
  turn: Vec = [0, 0, 0],
): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(...size);
  geometry.applyMatrix4(placement(at, turn));
  return finish(geometry, color, bone);
}

// A rounded lump. Roughness moves the corners about, which makes rocks and fur less perfect.
export function lump(
  size: Vec,
  at: Vec,
  color: Rgb,
  bone = 0,
  detail = 1,
  roughness = 0,
  seed = 1,
): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(0.5, detail);
  if (roughness > 0) roughen(geometry, roughness, seed);
  geometry.scale(...size);
  geometry.translate(...at);

  return finish(geometry, color, bone);
}

// A limb that runs from one point to another and may get thinner on the way.
export function limb(
  from: Vec,
  to: Vec,
  r0: number,
  r1: number,
  color: Rgb,
  bone = 0,
  sides = 5,
): THREE.BufferGeometry {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const way = b.clone().sub(a);
  const geometry = new THREE.CylinderGeometry(r1, r0, way.length(), sides, 1);

  const turn = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    way.clone().normalize(),
  );

  geometry.applyMatrix4(
    new THREE.Matrix4().compose(a.add(b).multiplyScalar(0.5), turn, new THREE.Vector3(1, 1, 1)),
  );

  return finish(geometry, color, bone);
}

// SMOOTH SKINS
// One ring of a skin: its middle, half its width and half its depth. Light makes the colour
// brighter or darker, for creases and dirt. Rise lifts the front of the ring and lowers its back.
export interface Ring {
  at: Vec;
  wide: number;
  deep: number;
  light?: number;
  rise?: number;
}

export interface SkinOptions {
  sides?: number;

  // How uneven the surface is, as a share of its width. Hollows also get darker, which makes them
  // look like folds.
  folds?: number;
  seed?: number;

  // Leaves the first or the last ring open instead of closing it.
  openStart?: boolean;
  openEnd?: boolean;
}

// A smooth surface through several rings, for bodies and clothes. The width of a ring runs along x,
// unless the skin itself runs along x, where it runs along z.
export function skin(
  rings: readonly Ring[],
  color: Rgb,
  bone = 0,
  options: SkinOptions = {},
): THREE.BufferGeometry {
  const { sides = 10, folds = 0, seed = 1 } = options;
  const rng = new Rng(seed);
  const places: number[] = [];
  const shades: number[] = [];
  const way = new THREE.Vector3();
  const across = new THREE.Vector3();
  const up = new THREE.Vector3();
  const lastUp = new THREE.Vector3();
  const lastWay = new THREE.Vector3(...rings.at(-1)!.at)
    .sub(new THREE.Vector3(...rings[0]!.at))
    .normalize();
  const spot = new THREE.Vector3();

  rings.forEach((ring, i) => {
    const before = rings[Math.max(0, i - 1)]!.at;
    const after = rings[Math.min(rings.length - 1, i + 1)]!.at;

    way.set(after[0] - before[0], after[1] - before[1], after[2] - before[2]);

    // Rings inside each other, like those of a flat brim, have no direction of their own and keep
    // the last one.
    if (way.lengthSq() < 1e-8) way.copy(lastWay);
    lastWay.copy(way.normalize());
    across.set(Math.abs(way.x) > 0.9 ? 0 : 1, 0, Math.abs(way.x) > 0.9 ? 1 : 0);
    across.addScaledVector(way, -across.dot(way)).normalize();
    up.crossVectors(way, across);

    // Every ring faces the same way as the one before it, or the skin would be twisted between
    // them. The first one of a body that stands faces its front, and the first one of a body that
    // lies along the ground faces up.
    if (i === 0) {
      lastUp.set(
        0,
        Math.abs(way.y) > Math.abs(way.z) ? 0 : 1,
        Math.abs(way.y) > Math.abs(way.z) ? 1 : 0,
      );
    }

    if (up.dot(lastUp) < 0) up.negate();
    lastUp.copy(up);

    for (let side = 0; side < sides; side++) {
      const angle = (side / sides) * Math.PI * 2;
      const fold = (rng.next() - 0.5) * 2 * folds;

      spot.set(...ring.at);
      spot.addScaledVector(across, Math.cos(angle) * ring.wide * (1 + fold));
      spot.addScaledVector(up, Math.sin(angle) * ring.deep * (1 + fold));
      spot.y += Math.sin(angle) * (ring.rise ?? 0);
      places.push(spot.x, spot.y, spot.z);
      shades.push((ring.light ?? 1) * (1 + fold * 2.2));
    }
  });

  const faces = facesBetween(rings.length, sides);
  const close = (ring: number, flip: boolean) => {
    const middle = places.length / 3;
    places.push(...rings[ring]!.at);
    shades.push(rings[ring]!.light ?? 1);

    for (let side = 0; side < sides; side++) {
      const a = ring * sides + side;
      const b = ring * sides + ((side + 1) % sides);
      faces.push(...(flip ? [middle, b, a] : [middle, a, b]));
    }
  };

  if (options.openStart !== true) close(0, true);
  if (options.openEnd !== true) close(rings.length - 1, false);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(places), 3));
  geometry.setAttribute('shade', new THREE.BufferAttribute(new Float32Array(shades), 1));
  geometry.setIndex([...facingOut(places, faces, rings[Math.floor(rings.length / 2)]!.at)]);
  geometry.computeVertexNormals();

  const smooth = paint(geometry.toNonIndexed(), color, bone);
  const colors = smooth.getAttribute('color');
  const shade = smooth.getAttribute('shade');

  for (let i = 0; i < colors.count; i++) {
    const light = shade.getX(i);
    colors.setXYZ(i, color[0] * light, color[1] * light, color[2] * light);
  }

  smooth.deleteAttribute('shade');
  return smooth;
}

// The faces of a surface through several rings, which all have the same number of corners.
export function facesBetween(rings: number, sides: number): number[] {
  const faces: number[] = [];
  for (let i = 0; i < rings - 1; i++) {
    for (let side = 0; side < sides; side++) {
      const a = i * sides + side;
      const b = i * sides + ((side + 1) % sides);
      faces.push(a, b, a + sides, b, b + sides, a + sides);
    }
  }

  return faces;
}

// The order of the corners decides which side of a face is drawn. It depends on the way the rings
// run, so the faces are turned around when they point inwards. The volume below every face, seen
// from a point inside, adds up to more than 0 when they point outwards.
export function facingOut(
  places: readonly number[],
  faces: readonly number[],
  inside: Vec,
): readonly number[] {
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const middle = new THREE.Vector3(...inside);
  const corner = (into: THREE.Vector3, i: number) =>
    into.fromArray(places, faces[i]! * 3).sub(middle);
  let volume = 0;

  for (let i = 0; i < faces.length; i += 3) {
    volume += corner(a, i).dot(corner(b, i + 1).cross(corner(c, i + 2)));
  }

  if (volume >= 0) return faces;

  return faces.map((_, i) => faces[i % 3 === 0 ? i : i % 3 === 1 ? i + 1 : i - 1]!);
}

// Moves every corner of a shape and gives it its own brightness, which the callback returns. The
// surface stays smooth, although every face of the shape has its own copy of its corners.
export function tint(
  shape: THREE.BufferGeometry,
  color: Rgb,
  change: (position: THREE.BufferAttribute, i: number) => number,
): THREE.BufferGeometry {
  const position = shape.getAttribute('position') as THREE.BufferAttribute;

  // Copies of one corner have the same key.
  const keys = Array.from({ length: position.count }, (_, i) =>
    [position.getX(i), position.getY(i), position.getZ(i)].map((value) => value.toFixed(4)).join(),
  );
  const light = keys.map((_, i) => change(position, i));

  shape.computeVertexNormals();
  const normal = shape.getAttribute('normal');
  const sums = new Map<string, THREE.Vector3>();

  keys.forEach((key, i) => {
    const sum = sums.get(key) ?? new THREE.Vector3();
    sums.set(key, sum.add(new THREE.Vector3().fromBufferAttribute(normal, i)));
  });

  for (const sum of sums.values()) sum.normalize();

  keys.forEach((key, i) => {
    const { x, y, z } = sums.get(key)!;
    normal.setXYZ(i, x, y, z);
  });

  shape.deleteAttribute('uv');

  const painted = paint(shape, color, 0);
  const colors = painted.getAttribute('color');

  light.forEach((amount, i) => {
    colors.setXYZ(i, color[0] * amount, color[1] * amount, color[2] * amount);
  });

  return painted;
}

// A round, smooth branch through several points. Its thickness goes from one end to the other, and
// wide makes it wider at a place between 0 and 1.
export function bough(
  points: Vec[],
  r0: number,
  r1: number,
  color: Rgb,
  sides = 6,
  steps = 6,
  wide: (t: number) => number = () => 1,
): THREE.BufferGeometry {
  const path = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)));
  const tube = new THREE.TubeGeometry(path, steps, 1, sides).toNonIndexed();
  const position = tube.getAttribute('position');
  const uv = tube.getAttribute('uv');
  const middle = new THREE.Vector3();
  const spot = new THREE.Vector3();

  for (let i = 0; i < position.count; i++) {
    const t = uv.getX(i);
    path.getPointAt(t, middle);

    spot
      .fromBufferAttribute(position, i)
      .sub(middle)
      .multiplyScalar((r0 + (r1 - r0) * t) * wide(t))
      .add(middle);

    position.setXYZ(i, spot.x, spot.y, spot.z);
  }

  tube.deleteAttribute('uv');
  return paint(tube, color, 0);
}

// A smooth ball, for joints, heads and hands.
export function ball(size: Vec, at: Vec, color: Rgb, bone = 0, detail = 2): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(0.5, detail);
  geometry.deleteAttribute('uv');
  geometry.setAttribute('normal', geometry.getAttribute('position').clone());
  geometry.applyMatrix4(new THREE.Matrix4().makeScale(...size));
  geometry.normalizeNormals();
  geometry.translate(...at);

  return paint(geometry, color, bone);
}

// A flat leaf from its stem to its tip, folded along the middle. Lift raises the widest part above
// the straight line, so the leaf bends over. It has a front and a back, so its material has to draw
// both.
export function leaf(
  from: Vec,
  to: Vec,
  width: number,
  color: Rgb,
  lift = 0,
): THREE.BufferGeometry {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);

  const side = b
    .clone()
    .sub(a)
    .cross(new THREE.Vector3(0, 1, 0));

  if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
  side.setLength(width / 2);

  const middle = a
    .clone()
    .lerp(b, 0.45)
    .add(new THREE.Vector3(0, lift, 0));

  const right = middle.clone().add(side);
  const left = middle.sub(side);
  const geometry = new THREE.BufferGeometry().setFromPoints([a, right, b, a, b, left]);

  return finish(geometry, color);
}

// A chain of limbs through several points, for horns and branches.
export function curve(
  points: Vec[],
  r0: number,
  r1: number,
  color: Rgb,
  bone = 0,
  sides = 5,
): THREE.BufferGeometry[] {
  const last = points.length - 1;
  return points.slice(1).map((point, i) => {
    const thick = r0 + ((r1 - r0) * i) / last;
    const thin = r0 + ((r1 - r0) * (i + 1)) / last;
    return limb(points[i]!, point, thick, thin, color, bone, sides);
  });
}

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return merged;
}

function placement(at: Vec, turn: Vec): THREE.Matrix4 {
  const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn));
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...at),
    rotation,
    new THREE.Vector3(1, 1, 1),
  );
}

function roughen(geometry: THREE.BufferGeometry, amount: number, seed: number): void {
  const rng = new Rng(seed);
  const shifts = new Map<string, number>();
  const position = geometry.getAttribute('position');

  for (let i = 0; i < position.count; i++) {
    const key = [position.getX(i), position.getY(i), position.getZ(i)]
      .map((value) => value.toFixed(3))
      .join();
    const shift = shifts.get(key) ?? 1 + (rng.next() - 0.5) * amount * 2;

    shifts.set(key, shift);
    position.setXYZ(
      i,
      position.getX(i) * shift,
      position.getY(i) * shift,
      position.getZ(i) * shift,
    );
  }
}
