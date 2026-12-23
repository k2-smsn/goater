// MATERIALS
// A handful of materials cover the whole game. All of them share the same lighting code and the same uniforms.

import * as THREE from 'three';
import { FINISH_GLSL, NIGHT_GLSL, type NightUniforms } from './nightShader.ts';

export const MAX_BONES = 20;

export interface SharedUniforms {
  night: NightUniforms;
  uFrameSeed: THREE.IUniform<number>;
}

// Solid scenery drawn many times: rocks, trees, fence posts and walls.
export function createSceneryMaterial(shared: SharedUniforms, bias: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared.night, uFrameSeed: shared.uFrameSeed, uBias: { value: bias } },
    vertexShader: `
      ${NIGHT_GLSL}
      attribute vec3 color;
      varying vec3 vColor;
      varying vec3 vPlace;
      varying vec3 vNormal;
      varying vec2 vAir;
      void main() {
        mat4 world = modelMatrix;
        #ifdef USE_INSTANCING
          world = modelMatrix * instanceMatrix;
        #endif
        vec4 place = world * vec4(position, 1.0);
        vPlace = place.xyz;
        vNormal = normalize(mat3(world) * normal);
        vColor = color;
        vAir = vec2(cloudAt(place.xz), mistAt(place.xyz));
        gl_Position = projectionMatrix * viewMatrix * place;
      }`,
    fragmentShader: `
      ${NIGHT_GLSL}
      ${FINISH_GLSL}
      uniform float uBias;
      varying vec3 vColor;
      varying vec3 vPlace;
      varying vec3 vNormal;
      varying vec2 vAir;
      void main() {
        float low = 0.6 + 0.4 * smoothstep(0.0, 0.7, vPlace.y);
        gl_FragColor = finish(nightShade(vColor * low, normalize(vNormal), vPlace, 1.0, sightAt(vPlace.xz, uBias), vAir));
      }`,
  });
}

export interface BodyUniforms {
  [name: string]: THREE.IUniform;
  uBones: THREE.IUniform<THREE.Matrix4[]>;
  uFade: THREE.IUniform<number>;
  uTint: THREE.IUniform<THREE.Vector3>;
  uRim: THREE.IUniform<number>;
}

// Bodies made of stiff parts. Each corner follows one bone, so a whole animal is a single draw call.
export function createBodyMaterial(shared: SharedUniforms): THREE.ShaderMaterial & { uniforms: BodyUniforms } {
  const own: BodyUniforms = {
    uBones: { value: Array.from({ length: MAX_BONES }, () => new THREE.Matrix4()) },
    uFade: { value: 1 },
    uTint: { value: new THREE.Vector3(1, 1, 1) },
    uRim: { value: 0.25 },
  };
  return new THREE.ShaderMaterial({
    uniforms: { ...shared.night, uFrameSeed: shared.uFrameSeed, ...own },
    vertexShader: `
      attribute vec3 color;
      attribute float bone;
      uniform mat4 uBones[${MAX_BONES}];
      varying vec3 vColor;
      varying vec3 vPlace;
      varying vec3 vNormal;
      void main() {
        mat4 world = uBones[int(bone + 0.5)];
        vec4 place = world * vec4(position, 1.0);
        vPlace = place.xyz;
        vNormal = normalize(mat3(world) * normal);
        vColor = color;
        gl_Position = projectionMatrix * viewMatrix * place;
      }`,
    fragmentShader: `
      ${NIGHT_GLSL}
      ${FINISH_GLSL}
      uniform float uFade;
      uniform vec3 uTint;
      uniform float uRim;
      varying vec3 vColor;
      varying vec3 vPlace;
      varying vec3 vNormal;
      void main() {
        // Fading uses a dot pattern, so bodies never need to be sorted or blended.
        vec2 cell = floor(mod(gl_FragCoord.xy, 4.0));
        float dots = fract(cell.x * 0.4375 + cell.y * 0.8125 + cell.x * cell.y * 0.3125);
        if (uFade <= dots * 0.98 + 0.01) discard;
        vec3 n = normalize(vNormal);
        vec3 lit = nightShade(vColor * uTint, n, vPlace, 1.0, sightAt(vPlace.xz, 1.6), vec2(cloudAt(vPlace.xz), mistAt(vPlace)));
        float edge = pow(1.0 - max(dot(n, normalize(cameraPosition - vPlace)), 0.0), 2.5);
        lit += MOON_COLOR * edge * uRim * max(0.0, n.y + 0.35);
        gl_FragColor = finish(lit);
      }`,
  }) as THREE.ShaderMaterial & { uniforms: BodyUniforms };
}
