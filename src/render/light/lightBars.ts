// LIGHT BARS
// A thin bar floats over a goat and shows how awake it is. All bars are one draw call.

import * as THREE from 'three';

const MAX_BARS = 6;

// How high a bar floats over the ground, in metres.
export const BAR_HEIGHT = 1.72;

export class LightBars {
  readonly mesh: THREE.Mesh;

  private readonly places = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BARS * 3), 3);
  private readonly looks = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BARS * 2), 2);
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private used = 0;

  constructor() {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geometry.index = quad.index;
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    this.geometry.setAttribute('place', this.places);
    this.geometry.setAttribute('look', this.looks);

    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,

      vertexShader: `
        attribute vec3 place;
        attribute vec2 look;
        varying vec2 vAt;
        varying vec2 vLook;

        void main() {
          vAt = position.xy + 0.5;
          vLook = look;
          vec4 centre = viewMatrix * vec4(place, 1.0);
          centre.xy += position.xy * vec2(1.25, 0.15);

          gl_Position = projectionMatrix * centre;
        }`,

      fragmentShader: `
        varying vec2 vAt;
        varying vec2 vLook;

        void main() {
          vec2 border = vec2(0.02, 0.17);
          vec2 inside = step(border, vAt) * step(vAt, 1.0 - border);
          float inner = inside.x * inside.y;
          float at = (vAt.x - border.x) / (1.0 - border.x * 2.0);
          float full = inner * step(at, vLook.x);
          vec3 warm = mix(vec3(0.85, 0.42, 0.14), vec3(1.0, 0.86, 0.5), vLook.x);
          vec3 color = mix(vec3(0.03, 0.035, 0.05), warm, full);

          gl_FragColor = vec4(color, vLook.y * mix(0.55, 0.95, full));
        }`,
    });

    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 60;
  }

  begin(): void {
    this.used = 0;
  }

  add(x: number, y: number, z: number, fill: number, alpha: number): void {
    if (alpha < 0.01 || this.used >= MAX_BARS) return;

    this.places.setXYZ(this.used, x, y, z);
    this.looks.setXY(this.used, fill, alpha);
    this.used++;
  }

  end(): void {
    this.geometry.instanceCount = this.used;
    this.mesh.visible = this.used > 0;
    this.places.needsUpdate = true;
    this.looks.needsUpdate = true;
  }
}
