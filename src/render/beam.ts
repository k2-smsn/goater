// THE BEAM IN THE AIR
// The light that shines through the mist on its way from the flashlight to the ground. Every ray ends at a place on the
// ground that is lit, so the light in the air and the light on the ground are one beam from whatever side it is seen.

import * as THREE from 'three';
import type { SharedUniforms } from './materials.ts';
import { NIGHT_GLSL } from './nightShader.ts';

const SPREAD = 12;
// The far end of the hull is this high above the ground.
const END = 0.6;
// How many places along each line of sight are looked at.
const STEPS = 5;
const BRIGHTNESS = 1.25;
// The light in the air never gets brighter than this. Without it, the light close to the flashlight is too strong when
// the beam points away from the eye.
const MOST = 0.22;

// The parts of the hull that a corner can belong to.
const LENS = 0;
const TOP = 1;
const BOTTOM = 2;
const FOOT = 3;

export class Beam {
  readonly mesh: THREE.Mesh;
  private readonly end: THREE.IUniform<number> = { value: END };
  private readonly floor: THREE.IUniform<number> = { value: 0 };

  constructor(shared: SharedUniforms) {
    this.mesh = createHull(shared, this.end, this.floor);
  }

  // Floor is how high the shepherd stands. Boards is how high the floor of a barn close by is, because the far end of the
  // hull would sink into it.
  standOn(floor: number, boards: number): void {
    this.floor.value = floor;
    this.end.value = END + Math.max(floor, boards);
  }
}

// A closed shape around all of the light. It is only there to say which pixels the light can reach, and only its front is
// drawn, so every pixel is worked out once.
function createHull(shared: SharedUniforms, end: THREE.IUniform<number>, floor: THREE.IUniform<number>): THREE.Mesh {
  const corners: number[] = [0, LENS, 0, 0, FOOT, 0];
  for (let i = 0; i <= SPREAD; i++) corners.push(i / SPREAD - 0.5, TOP, 0, i / SPREAD - 0.5, BOTTOM, 0);
  const top = (i: number) => 2 + i * 2;
  const bottom = (i: number) => 3 + i * 2;
  const faces: number[] = [];
  for (let i = 0; i < SPREAD; i++) {
    faces.push(0, top(i), top(i + 1));
    faces.push(top(i), bottom(i), top(i + 1), top(i + 1), bottom(i), bottom(i + 1));
  }
  faces.push(0, 1, top(0), 1, bottom(0), top(0));
  faces.push(0, top(SPREAD), 1, 1, top(SPREAD), bottom(SPREAD));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(corners), 3));
  geometry.setIndex(faces);
  const material = new THREE.ShaderMaterial({
    uniforms: { ...shared.night, uEnd: end, uFloor: floor },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      ${NIGHT_GLSL}
      uniform float uEnd;
      varying vec3 vPlace;
      void main() {
        // Wider than the light, because far away the light is centred on the shepherd and not on the hand.
        float half_ = acos(uBeam.y) * 1.3;
        float turn = atan(uAim.x, uAim.y) + position.x * 2.0 * half_;
        vPlace = vec3(uHand.x, 0.0, uHand.z);
        if (position.y < 0.5) vPlace.y = uHand.y;
        else if (position.y < 2.5) {
          vPlace.xz += vec2(sin(turn), cos(turn)) * uBeam.z * 1.08;
          vPlace.y = position.y < 1.5 ? uEnd : 0.0;
        }
        gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
      }`,
    fragmentShader: `
      ${NIGHT_GLSL}
      uniform float uFloor;
      varying vec3 vPlace;

      // Shortens a stretch to the part of it where a value that changes evenly is above zero.
      void keep(float value, float slope, inout vec2 stretch) {
        if (abs(slope) < 0.0001) stretch.y = value < 0.0 ? -1.0 : stretch.y;
        else if (slope > 0.0) stretch.x = max(stretch.x, -value / slope);
        else stretch.y = min(stretch.y, -value / slope);
      }

      void main() {
        // Every place on the line of sight lies on a ray of the flashlight, and that ray ends somewhere on the ground.
        // Going up the line of sight, this end moves along a straight line, from where the eye meets the ground
        // towards the far end of the beam.
        vec3 ray = vPlace - cameraPosition;
        vec2 slide = ray.xz / -ray.y;
        float high = uHand.y - uFloor;
        vec2 level = vPlace.xz - uHand.xz - slide * (uHand.y - vPlace.y);
        vec2 from = level + slide * high;
        vec2 move = level * high;

        // Only the part of that line that lies inside the beam is looked at.
        float reach = uBeam.z + 0.6;
        float speed = dot(move, move);
        float half_ = dot(from, move);
        float inside = half_ * half_ - speed * (dot(from, from) - reach * reach);
        if (inside <= 0.0) discard;
        vec2 stretch = vec2(max(0.0, (-half_ - sqrt(inside)) / speed), (-half_ + sqrt(inside)) / speed);
        vec2 aside = vec2(uAim.y, -uAim.x);
        float wide = sqrt(1.0 - uBeam.y * uBeam.y) / uBeam.y;
        keep(wide * dot(from, uAim) + 0.6 - dot(from, aside), wide * dot(move, uAim) - dot(move, aside), stretch);
        keep(wide * dot(from, uAim) + 0.6 + dot(from, aside), wide * dot(move, uAim) + dot(move, aside), stretch);
        // The ground close by is not lit, because the beam only comes down to it a few steps ahead.
        float nearest = high / (BEAM_TILT + wide) - 0.3;
        keep(dot(from, uAim) - nearest, dot(move, uAim), stretch);
        if (stretch.y <= stretch.x) discard;

        // The places that are looked at lie evenly in the air. Drop is how far below the flashlight they are.
        float lowest = 1.0 / (stretch.x + 1.0 / high);
        float part = (lowest - 1.0 / (stretch.y + 1.0 / high)) / ${STEPS.toFixed(1)};
        vec2 middle = uHand.xz + level + slide * (lowest - part * ${(STEPS / 2).toFixed(1)});
        float puff = textureLod(uNoise, middle * 0.06 + vec2(uTime * 0.03, uTime * 0.017), 0.0).r;
        puff *= 0.5 + textureLod(uNoise, middle * 0.17 - vec2(uTime * 0.041, uTime * 0.02), 0.0).g;
        float sum = 0.0;
        for (int i = 0; i < ${STEPS}; i++) {
          float drop = lowest - part * (float(i) + 0.5);
          vec2 offset = level + slide * drop;
          vec3 place = vec3(uHand.x + offset.x, uHand.y - drop, uHand.z + offset.y);
          vec2 end = uHand.xz + offset * high / drop;
          float gap = distance(end, uEye);
          float lit = smoothstep(uBeam.y, uBeam.x, beamTurn(vec3(end.x, uFloor, end.y), gap));
          lit *= 1.0 - smoothstep(uBeam.z * 0.62, uBeam.z, gap);
          vec2 away = place.xz - uEye;
          lit *= openTo(away, length(away) - 0.4, place.y).x;
          // The light spreads out and gets weaker on its way.
          float way = length(vec3(offset, drop));
          sum += lit * (1.0 - min(1.0, way / uBeam.z)) / way;
        }
        float air = sum * (0.16 + puff * 0.55) * part * length(ray) / -ray.y * uBeam.w * uMist * ${BRIGHTNESS.toFixed(3)};
        air = ${MOST.toFixed(3)} * (1.0 - exp(-air / ${MOST.toFixed(3)}));
        gl_FragColor = vec4(BEAM_COLOR * air, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 30;
  return mesh;
}
