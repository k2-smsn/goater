// LOW POLY SHAPES
// Small building blocks for models made in code. Every shape has flat faces and one colour per corner, so any
// number of them can be merged into a single mesh and drawn at once.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../sim/rng.ts';

export type Rgb = readonly [number, number, number];
export type Vec = readonly [number, number, number];

function finish(geometry: THREE.BufferGeometry, color: Rgb, bone = 0): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  flat.deleteAttribute('uv');
  flat.computeVertexNormals();
  const count = flat.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.set(color, i * 3);
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  flat.setAttribute('bone', new THREE.BufferAttribute(new Float32Array(count).fill(bone), 1));
  return flat;
}

export function box(size: Vec, at: Vec, color: Rgb, bone = 0, turn: Vec = [0, 0, 0]): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(...size);
  geometry.applyMatrix4(placement(at, turn));
  return finish(geometry, color, bone);
}

// A rounded lump. Roughness moves the corners about, which makes rocks and fur less perfect.
export function lump(size: Vec, at: Vec, color: Rgb, bone = 0, detail = 1, roughness = 0, seed = 1): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(0.5, detail);
  if (roughness > 0) roughen(geometry, roughness, seed);
  geometry.scale(...size);
  geometry.translate(...at);
  return finish(geometry, color, bone);
}

// A limb that runs from one point to another and may get thinner on the way.
export function limb(from: Vec, to: Vec, r0: number, r1: number, color: Rgb, bone = 0, sides = 5): THREE.BufferGeometry {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const way = b.clone().sub(a);
  const geometry = new THREE.CylinderGeometry(r1, r0, way.length(), sides, 1);
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize());
  geometry.applyMatrix4(new THREE.Matrix4().compose(a.add(b).multiplyScalar(0.5), turn, new THREE.Vector3(1, 1, 1)));
  return finish(geometry, color, bone);
}

// A flat leaf from its stem to its tip, folded along the middle. Lift raises the widest part above the straight line, so
// the leaf bends over. It has a front and a back, so its material has to draw both.
export function leaf(from: Vec, to: Vec, width: number, color: Rgb, lift = 0): THREE.BufferGeometry {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const side = b.clone().sub(a).cross(new THREE.Vector3(0, 1, 0));
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
  side.setLength(width / 2);
  const middle = a.clone().lerp(b, 0.45).add(new THREE.Vector3(0, lift, 0));
  const right = middle.clone().add(side);
  const left = middle.sub(side);
  const geometry = new THREE.BufferGeometry().setFromPoints([a, right, b, a, b, left]);
  return finish(geometry, color);
}

// A chain of limbs through several points, for horns and branches.
export function curve(points: Vec[], r0: number, r1: number, color: Rgb, bone = 0, sides = 5): THREE.BufferGeometry[] {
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
  return new THREE.Matrix4().compose(new THREE.Vector3(...at), rotation, new THREE.Vector3(1, 1, 1));
}

function roughen(geometry: THREE.BufferGeometry, amount: number, seed: number): void {
  const rng = new Rng(seed);
  const shifts = new Map<string, number>();
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const key = [position.getX(i), position.getY(i), position.getZ(i)].map((value) => value.toFixed(3)).join();
    const shift = shifts.get(key) ?? 1 + (rng.next() - 0.5) * amount * 2;
    shifts.set(key, shift);
    position.setXYZ(i, position.getX(i) * shift, position.getY(i) * shift, position.getZ(i) * shift);
  }
}
