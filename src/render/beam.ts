// THE BEAM IN THE AIR
// The light that shines through the mist on its way from the flashlight to the ground. It is a flat sheet at the height
// of the lens. Behind every place on it lies a place on the ground, and the sheet glows where that ground is inside the
// cone. So the light in the air and the light on the ground have the same outline from whatever side they are seen.

import * as THREE from 'three';
import type { SharedUniforms } from './materials.ts';
import { NIGHT_GLSL } from './nightShader.ts';

const SPREAD = 12;
// The sheet is this much wider on each side than the light, in radians, because the outline on the ground is a little
// further to the side as seen from the lens.
const WIDER = 0.2;
// How bright the glow is at the lens, and how fast it fades on the way to the end of the beam.
const BRIGHTNESS = 0.1;
const FADES = 1.5;

export class Beam {
  readonly mesh: THREE.Mesh;
  private readonly floor: THREE.IUniform<number> = { value: 0 };

  constructor(shared: SharedUniforms) {
    this.mesh = createSheet(shared, this.floor);
  }

  // Floor is how high the shepherd stands, which is where the light meets the ground.
  standOn(floor: number): void {
    this.floor.value = floor;
  }
}

function createSheet(shared: SharedUniforms, floor: THREE.IUniform<number>): THREE.Mesh {
  // The first value of a corner is the side it is on, and the second how far out it is.
  const corners: number[] = [0, 0, 0];
  const faces: number[] = [];
  for (let i = 0; i <= SPREAD; i++) corners.push((i / SPREAD) * 2 - 1, 1, 0);
  for (let i = 1; i <= SPREAD; i++) faces.push(0, i, i + 1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(corners), 3));
  geometry.setIndex(faces);
  const material = new THREE.ShaderMaterial({
    uniforms: { ...shared.night, uFloor: floor },
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      ${NIGHT_GLSL}
      varying vec3 vPlace;
      void main() {
        float turn = atan(uAim.x, uAim.y) + position.x * (acos(uBeam.y) + ${WIDER.toFixed(2)});
        vPlace = uHand + vec3(sin(turn), 0.0, cos(turn)) * position.y * uBeam.z * 1.05;
        gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
      }`,
    fragmentShader: `
      ${NIGHT_GLSL}
      uniform float uFloor;
      varying vec3 vPlace;
      void main() {
        float far = distance(vPlace.xz, uHand.xz) / uBeam.z;
        if (far >= 1.0) discard;
        vec3 ray = vPlace - cameraPosition;
        vec3 ground = vPlace + ray * (vPlace.y - uFloor) / -ray.y;
        float lit = beamTurn(ground, distance(ground.xz, uEye));
        float cone = smoothstep(uBeam.y, uBeam.x, lit) * (0.6 + 0.4 * smoothstep(uBeam.x, 1.0, lit));
        // Rocks, trees and walls stop the light in the air as well.
        vec2 away = vPlace.xz - uEye;
        cone *= openTo(away, max(0.0, length(away) - 0.4), vPlace.y).x;
        float puff = textureLod(uNoise, ground.xz * 0.06 + vec2(uTime * 0.03, uTime * 0.017), 0.0).r;
        float air = cone * (0.75 + 0.5 * puff) * pow(1.0 - far, ${FADES.toFixed(1)}) * uBeam.w * uMist * ${BRIGHTNESS.toFixed(2)};
        gl_FragColor = vec4(BEAM_COLOR * air, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 30;
  return mesh;
}
