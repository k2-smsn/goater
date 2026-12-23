// MATERIALS
// A handful of materials cover the whole game. All of them share the same lighting code and the same uniforms.

import * as THREE from 'three';
import { FINISH_GLSL, NIGHT_GLSL, type NightUniforms } from './nightShader.ts';

export const MAX_BONES = 20;

export interface SharedUniforms {
  night: NightUniforms;
  uFrameSeed: THREE.IUniform<number>;
}

// Scenery drawn many times: rocks, trees, fence posts, walls and plants. Plants bend in the wind, and their leaves can
// be seen from both sides.
export function createSceneryMaterial(shared: SharedUniforms, bias: number, plant = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: plant ? THREE.DoubleSide : THREE.FrontSide,
    defines: plant ? { PLANT: 1 } : {},
    uniforms: { ...shared.night, uFrameSeed: shared.uFrameSeed, uBias: { value: bias } },
    vertexShader: `
      ${NIGHT_GLSL}
      attribute vec3 color;
      uniform float uGust;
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
        #ifdef PLANT
          // The same waves that roll over the grass. The higher a part is, the further it bends.
          float wave = textureLod(uNoise, place.xz * 0.017 - vec2(uTime * 0.045, uTime * 0.03), 0.0).r;
          float flutter = sin(uTime * 1.9 + place.x * 1.7 + place.z * 1.3 + place.y) * mix(0.1, 0.3, uGust);
          float push = (wave - 0.35) * mix(0.3, 1.0, uGust) + uGust * 0.25;
          float high = clamp(place.y, 0.0, 5.0);
          place.xz += vec2(0.8, 0.5) * (push * high * high * 0.03 + flutter * min(high, 1.5) * 0.05);
        #endif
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
        vec3 normal = normalize(vNormal);
        #ifdef PLANT
          if (!gl_FrontFacing) normal = -normal;
        #endif
        gl_FragColor = finish(nightShade(vColor * low, normal, vPlace, 1.0, sightAt(vPlace, uBias), vAir));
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
        vec3 lit = nightShade(vColor * uTint, n, vPlace, 1.0, sightAt(vPlace, 1.6), vec2(cloudAt(vPlace.xz), mistAt(vPlace)));
        float edge = pow(1.0 - max(dot(n, normalize(cameraPosition - vPlace)), 0.0), 2.5);
        lit += MOON_COLOR * edge * uRim * max(0.0, n.y + 0.35);
        gl_FragColor = finish(lit);
      }`,
  }) as THREE.ShaderMaterial & { uniforms: BodyUniforms };
}
