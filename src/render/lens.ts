// THE EDGE OF THE PICTURE
// Darkens the corners, closes in when the monster is near or the shepherd hides, and shows a warm glow at the edge
// of the screen in the direction of home. It is one layer over the finished picture, not a second drawing pass.

import * as THREE from 'three';

export class Lens {
  readonly mesh: THREE.Mesh;
  readonly uniforms = {
    uDread: { value: 0 },
    uHidden: { value: 0 },
    uCaught: { value: 0 },
    uPulse: { value: 0 },
    uAspect: { value: 1 },
    // The direction of home on the screen, and how strong the glow is.
    uHome: { value: new THREE.Vector3(0, 1, 0) },
  };

  constructor() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `
        varying vec2 vAt;
        void main() {
          vAt = position.xy;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }`,
      fragmentShader: `
        uniform float uDread;
        uniform float uHidden;
        uniform float uCaught;
        uniform float uPulse;
        uniform float uAspect;
        uniform vec3 uHome;
        varying vec2 vAt;
        void main() {
          float edge = length(vAt * vec2(0.86, 0.92));
          float closing = uDread * (0.22 + 0.1 * uPulse) + uHidden * 0.16;
          float dark = smoothstep(0.62 - closing, 1.5 - closing * 1.5, edge) * (0.82 + closing * 0.5);
          dark = max(min(dark, 0.97), uCaught);
          vec2 way = normalize(vAt * vec2(uAspect, 1.0) + 0.0001);
          float towards = pow(max(dot(way, uHome.xy), 0.0), 9.0);
          float rim = smoothstep(0.72, 1.08, max(abs(vAt.x), abs(vAt.y)));
          vec3 glow = vec3(1.0, 0.5, 0.18) * towards * rim * uHome.z * (1.0 - uCaught);
          gl_FragColor = vec4(glow + vec3(0.018, 0.0, 0.002) * uDread * dark, dark);
        }`,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 100;
  }
}
