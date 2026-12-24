// GLOWS
// Small points of light: the eyes of goats and of the monster, the lens of the flashlight and the
// halo of the lantern. Clouds of breath are drawn here as well, without a bright middle.
// In the dark, the eyes of a goat and of a calm monster glow the same, and `eyes.ts` says how. Only
// the eyes of a goat shine back at the flashlight, which is one of the signs that tell the two
// apart.

import * as THREE from 'three';
import type { Rgb } from '../shapes.ts';

const MAX_GLOWS = 64;

export class Glows {
  readonly points: THREE.Points;

  private readonly places = new THREE.BufferAttribute(new Float32Array(MAX_GLOWS * 3), 3);
  private readonly looks = new THREE.BufferAttribute(new Float32Array(MAX_GLOWS * 4), 4);

  // The size in metres, and how bright the middle is.
  private readonly sizes = new THREE.BufferAttribute(new Float32Array(MAX_GLOWS * 2), 2);
  private readonly geometry = new THREE.BufferGeometry();
  private readonly pixels = { value: 1 };
  private used = 0;

  // Points on top are drawn over everything, also over the dark edge of the picture.
  constructor(onTop = false) {
    this.geometry.setAttribute('position', this.places);
    this.geometry.setAttribute('look', this.looks);
    this.geometry.setAttribute('size', this.sizes);

    const material = new THREE.ShaderMaterial({
      uniforms: { uPixels: this.pixels },
      transparent: true,
      depthWrite: false,
      depthTest: !onTop,
      blending: THREE.AdditiveBlending,

      vertexShader: `
        attribute vec4 look;
        attribute vec2 size;
        uniform float uPixels;
        varying vec4 vLook;
        varying float vCore;

        void main() {
          vLook = look;
          vCore = size.y;
          vec4 place = viewMatrix * vec4(position, 1.0);

          gl_Position = projectionMatrix * place;
          gl_PointSize = size.x * uPixels / -place.z;
        }`,

      fragmentShader: `
        varying vec4 vLook;
        varying float vCore;

        void main() {
          float gap = length(gl_PointCoord - 0.5) * 2.0;
          float soft = pow(max(0.0, 1.0 - gap), 2.2);
          float core = 1.0 - smoothstep(0.1, 0.32, gap);

          gl_FragColor = vec4(vLook.rgb * (soft * 0.55 + core * vCore) * vLook.a, 1.0);
        }`,
    });

    this.points = new THREE.Points(this.geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = onTop ? 101 : 40;
  }

  resize(pixelsPerMetre: number): void {
    this.pixels.value = pixelsPerMetre;
  }

  begin(): void {
    this.used = 0;
  }

  // The size is in metres. Core says how bright the middle is, from 0 to 1.
  add(
    place: { x: number; y: number; z: number },
    size: number,
    color: Rgb,
    power: number,
    core = 0.9,
  ): void {
    if (power < 0.01 || this.used >= MAX_GLOWS) return;

    this.places.setXYZ(this.used, place.x, place.y, place.z);
    this.looks.setXYZW(this.used, ...color, power);
    this.sizes.setXY(this.used, size, core);
    this.used++;
  }

  end(): void {
    this.geometry.setDrawRange(0, this.used);
    this.points.visible = this.used > 0;
    this.places.needsUpdate = this.looks.needsUpdate = this.sizes.needsUpdate = true;
  }
}
