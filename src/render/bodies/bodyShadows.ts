// SHADOWS UNDER BODIES
// Dark ground right under the shepherd, the goats and the monster, and the soft shadow the moon
// throws beside them. Without it they seem to float. The long shadow in the beam comes from the
// sight fan. All of them are one draw call.

import * as THREE from 'three';
import type { Base } from '../../sim/layout/base.ts';
import { floorAt } from '../../sim/layout/boards.ts';
import { SHADOW_X, SHADOW_Z } from '../land/terrainMap.ts';

const MAX_SHADOWS = 12;

// High enough above the ground to lie on top of mud and boards.
const ABOVE = 0.03;

// How much of the light is taken right under a body, and in the shadow of the moon.
const UNDER = 0.62;
const MOON = 0.4;

// The moon stands so high that a shadow is this much shorter than the body.
const MOON_LENGTH = 0.75;

export interface Shape {
  halfWidth: number;
  halfLength: number;
  height: number;
}

export class BodyShadows {
  readonly mesh: THREE.Mesh;

  private readonly corners = new THREE.BufferAttribute(new Float32Array(MAX_SHADOWS * 12), 3);
  private readonly darkness = new THREE.BufferAttribute(new Float32Array(MAX_SHADOWS * 4), 1);
  private readonly geometry = new THREE.BufferGeometry();
  private used = 0;

  constructor() {
    const sides: number[] = [];
    const faces: number[] = [];

    for (let i = 0; i < MAX_SHADOWS; i++) {
      sides.push(-1, -1, 1, -1, -1, 1, 1, 1);
      faces.push(i * 4, i * 4 + 2, i * 4 + 1, i * 4 + 1, i * 4 + 2, i * 4 + 3);
    }

    this.geometry.setAttribute('position', this.corners);
    this.geometry.setAttribute('dark', this.darkness);
    this.geometry.setAttribute('side', new THREE.BufferAttribute(new Float32Array(sides), 2));
    this.geometry.setIndex(faces);

    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,

      vertexShader: `
        attribute float dark;
        attribute vec2 side;
        varying vec2 vSide;
        varying float vDark;

        void main() {
          vSide = side;
          vDark = dark;

          gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
        }`,

      fragmentShader: `
        varying vec2 vSide;
        varying float vDark;

        void main() {
          float soft = 1.0 - smoothstep(0.25, 1.0, length(vSide));
          gl_FragColor = vec4(0.0, 0.0, 0.0, vDark * soft);
        }`,
    });

    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;

    // After the ground, and before everything that glows.
    this.mesh.renderOrder = 13;
  }

  begin(): void {
    this.used = 0;
  }

  // Lift is how high the feet are. Visible is how much of the body is shown, and moon how much
  // moonlight there is.
  add(
    base: Base,
    x: number,
    z: number,
    heading: number,
    lift: number,
    shape: Shape,
    visible: number,
    moon: number,
  ): void {
    if (visible < 0.02) return;

    this.lay(
      base,
      x,
      z,
      Math.sin(heading),
      Math.cos(heading),
      shape.halfWidth,
      shape.halfLength,
      lift,
      UNDER * visible,
    );

    if (moon < 0.02) return;

    const reach = shape.height * MOON_LENGTH;
    const middle = reach * 0.55;

    this.lay(
      base,
      x + SHADOW_X * middle,
      z + SHADOW_Z * middle,
      SHADOW_X,
      SHADOW_Z,
      shape.halfWidth,
      reach * 0.75,
      lift,
      MOON * visible * moon,
    );
  }

  // Lays an oval on the ground. On the ramp it is tilted, and at the edge of the floor it does not
  // hang down.
  private lay(
    base: Base,
    x: number,
    z: number,
    wayX: number,
    wayZ: number,
    halfWidth: number,
    halfLength: number,
    lift: number,
    dark: number,
  ): void {
    if (this.used >= MAX_SHADOWS) return;
    for (let i = 0; i < 4; i++) {
      const across = (i % 2 === 0 ? -1 : 1) * halfWidth;
      const along = (i < 2 ? -1 : 1) * halfLength;
      const cx = x + wayX * along + wayZ * across;
      const cz = z + wayZ * along - wayX * across;
      const floor = floorAt(base, cx, cz);

      this.corners.setXYZ(
        this.used * 4 + i,
        cx,
        (Math.abs(floor - lift) < 0.6 ? floor : lift) + ABOVE,
        cz,
      );

      this.darkness.setX(this.used * 4 + i, dark);
    }

    this.used++;
  }

  end(): void {
    this.geometry.setDrawRange(0, this.used * 6);
    this.mesh.visible = this.used > 0;
    this.corners.needsUpdate = this.darkness.needsUpdate = true;
  }
}
