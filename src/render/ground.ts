// THE GROUND

import * as THREE from 'three';
import { FINISH_GLSL, NIGHT_GLSL } from './nightShader.ts';
import type { SharedUniforms } from './materials.ts';

// The ground goes on past the wall, under the bamboo and the trees, so the edge of the world is never on screen.
const MARGIN = 45;

export function createGround(size: number, terrainMap: THREE.Texture, shared: SharedUniforms): THREE.Mesh {
  const side = size + MARGIN * 2;
  const geometry = new THREE.PlaneGeometry(side, side, Math.round(side / 2), Math.round(side / 2));
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(size / 2, 0, size / 2);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...shared.night,
      uFrameSeed: shared.uFrameSeed,
      uTerrain: { value: terrainMap },
      uSize: { value: size },
    },
    vertexShader: `
      ${NIGHT_GLSL}
      varying vec3 vPlace;
      varying vec2 vAir;
      void main() {
        vPlace = position;
        vAir = vec2(cloudAt(position.xz), mistAt(position));
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      ${NIGHT_GLSL}
      ${FINISH_GLSL}
      uniform sampler2D uTerrain;
      uniform float uSize;
      varying vec3 vPlace;
      varying vec2 vAir;
      void main() {
        vec4 land = texture2D(uTerrain, vPlace.xz / uSize);
        // The terrain map ends at the wall. Past it, the ground lies in the shade and is covered in dry leaves.
        vec2 past = abs(vPlace.xz - uSize * 0.5) - uSize * 0.5;
        float outside = smoothstep(-0.3, 0.3, max(past.x, past.y));
        land = mix(land, vec4(0.0, 0.0, 0.3, 0.5), outside);
        vec4 rough = texture2D(uNoise, vPlace.xz * 0.23);
        vec4 fine = texture2D(uNoise, vPlace.zx * 0.71);
        float mud = smoothstep(0.35, 0.65, land.g + (rough.a - 0.5) * 0.5) * (1.0 - outside);
        vec3 soil = mix(vec3(0.10, 0.13, 0.07), vec3(0.19, 0.20, 0.11), land.a * 0.7 + rough.r * 0.5);
        soil = mix(soil, vec3(0.055, 0.075, 0.04), land.r * 0.8);
        vec3 wet = mix(vec3(0.042, 0.036, 0.026), vec3(0.094, 0.08, 0.054), fine.a);
        soil = mix(soil, vec3(0.085, 0.07, 0.045), outside);
        vec3 albedo = mix(soil * (0.75 + 0.5 * fine.a), wet, mud);

        Sight s = sightAt(vPlace, 0.0);
        // Tall grass keeps the light away from the ground it grows on.
        land.b *= 1.0 - 0.6 * land.r;
        vec3 normal = vec3(0.0, 1.0, 0.0);
        if (mud < 0.02) {
          gl_FragColor = finish(nightShade(albedo, normal, vPlace, land.b, s, vAir));
          return;
        }
        // Noise doubles as a height map, which gives the mud ruts something to catch the light with.
        vec2 at = vPlace.zx * 0.29;
        float high = textureLod(uNoise, at, 0.0).b;
        vec2 slope = vec2(textureLod(uNoise, at + vec2(0.0, 0.012), 0.0).b, textureLod(uNoise, at + vec2(0.012, 0.0), 0.0).b) - high;
        normal = normalize(vec3(-slope.x * 2.6 * mud, 1.0, -slope.y * 2.6 * mud));
        vec3 color = nightShade(albedo, normal, vPlace, land.b, s, vAir);

        vec3 eye = normalize(cameraPosition - vPlace);
        float moonGlint = pow(max(dot(normal, normalize(MOON_DIR + eye)), 0.0), 26.0);
        vec3 hand = normalize(uHand - vPlace);
        float beamGlint = pow(max(dot(normal, normalize(hand + eye)), 0.0), 14.0);
        color += mud * (MOON_COLOR * moonGlint * 0.07 * s.bright + BEAM_COLOR * beamGlint * s.beam * 0.24);
        gl_FragColor = finish(color);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  // The ground is drawn last, so everything standing on it saves it from being shaded twice.
  mesh.renderOrder = 10;
  mesh.frustumCulled = false;
  return mesh;
}
