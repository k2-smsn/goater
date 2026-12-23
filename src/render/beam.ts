// THE BEAM IN THE AIR
// A flat fan that starts at the flashlight and shows its light shining through the mist.

import * as THREE from 'three';
import type { SharedUniforms } from './materials.ts';
import { NIGHT_GLSL } from './nightShader.ts';

const SPREAD = 26;
const RINGS = 7;
// The far end of the fan is this high above the ground.
const END = 0.6;

export class Beam {
  readonly mesh: THREE.Mesh;
  private readonly end: THREE.IUniform<number> = { value: END };

  constructor(shared: SharedUniforms) {
    this.mesh = createFan(shared, this.end);
  }

  // The fan slopes down to the ground. Over a raised floor it would sink into the boards, so its far end is lifted.
  liftEnd(floor: number): void {
    this.end.value = END + floor;
  }
}

function createFan(shared: SharedUniforms, end: THREE.IUniform<number>): THREE.Mesh {
  const corners: number[] = [];
  const faces: number[] = [];
  for (let ring = 0; ring <= RINGS; ring++) {
    for (let i = 0; i <= SPREAD; i++) corners.push(i / SPREAD - 0.5, ring / RINGS, 0);
  }
  for (let ring = 0; ring < RINGS; ring++) {
    for (let i = 0; i < SPREAD; i++) {
      const a = ring * (SPREAD + 1) + i;
      faces.push(a, a + 1, a + SPREAD + 1, a + 1, a + SPREAD + 2, a + SPREAD + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(corners), 3));
  geometry.setIndex(faces);
  const material = new THREE.ShaderMaterial({
    uniforms: { ...shared.night, uEnd: end },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      ${NIGHT_GLSL}
      uniform float uEnd;
      varying vec3 vPlace;
      varying float vAlong;
      void main() {
        // Wider than the light, because far away the light is centred on the shepherd and not on the hand.
        float half_ = acos(uBeam.y) * 1.25;
        float turn = atan(uAim.x, uAim.y) + position.x * 2.0 * half_;
        vec2 at = uHand.xz + vec2(sin(turn), cos(turn)) * position.y * uBeam.z;
        vPlace = vec3(at.x, mix(uHand.y, uEnd, position.y), at.y);
        vAlong = position.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
      }`,
    fragmentShader: `
      ${NIGHT_GLSL}
      varying vec3 vPlace;
      varying float vAlong;
      void main() {
        Sight s = sightAt(vPlace, 0.4);
        float puff = texture2D(uNoise, vPlace.xz * 0.06 + vec2(uTime * 0.03, uTime * 0.017)).r;
        puff *= 0.5 + texture2D(uNoise, vPlace.xz * 0.17 - vec2(uTime * 0.041, uTime * 0.02)).g;
        float air = s.beam * (0.16 + puff * 0.55) * pow(1.0 - vAlong, 0.9) * uMist;
        gl_FragColor = vec4(BEAM_COLOR * air * 0.42, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 30;
  return mesh;
}
