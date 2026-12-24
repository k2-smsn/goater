// THE GROUND

import * as THREE from 'three';
import type { SharedUniforms } from '../light/materials.ts';
import { FINISH_GLSL, NIGHT_GLSL } from '../light/nightShader.ts';
import { createDetailTile, TILE_METRES } from './groundDetail.ts';
import type { LandUniforms } from './landMaps.ts';

// The ground goes on past the wall, under the bamboo and the trees, so the edge of the world is
// never on screen.
const MARGIN = 45;

export class Ground {
  readonly mesh: THREE.Mesh;

  constructor(land: LandUniforms, shared: SharedUniforms) {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), createGroundMaterial(land, shared));

    // The ground is drawn last, so everything standing on it saves it from being shaded twice.
    this.mesh.renderOrder = 10;
    this.mesh.frustumCulled = false;
  }

  load(size: number): void {
    const side = size + MARGIN * 2;
    const geometry = new THREE.PlaneGeometry(
      side,
      side,
      Math.round(side / 2),
      Math.round(side / 2),
    );

    geometry.rotateX(-Math.PI / 2);
    geometry.translate(size / 2, 0, size / 2);
    this.mesh.geometry.dispose();
    this.mesh.geometry = geometry;
  }
}

function createGroundMaterial(land: LandUniforms, shared: SharedUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...shared.night,
      ...land,
      uFrameSeed: shared.uFrameSeed,
      uDetail: { value: createDetailTile() },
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
      uniform sampler2D uWear;
      uniform sampler2D uDetail;
      uniform float uSize;
      varying vec3 vPlace;
      varying vec2 vAir;

      void main() {
        vec4 land = texture2D(uTerrain, vPlace.xz / uSize);

        // The terrain map ends at the wall. Past it, the ground lies in the shade and is covered in
        // dry leaves.
        vec2 past = abs(vPlace.xz - uSize * 0.5) - uSize * 0.5;
        float outside = smoothstep(-0.3, 0.3, max(past.x, past.y));
        land = mix(land, vec4(0.0, 0.0, 0.3, 0.5), outside);

        vec4 wear = mix(texture2D(uWear, vPlace.xz / uSize), vec4(0.85, 1.0, 0.25, 0.0), outside);
        vec4 rough = texture2D(uNoise, vPlace.xz * 0.23);
        vec4 detail = texture2D(uDetail, vPlace.xz / ${TILE_METRES.toFixed(1)});
        float mud = smoothstep(0.35, 0.65, land.g + (rough.a - 0.5) * 0.5) * (1.0 - outside);

        // The mat of short grass goes from fresh to dry, and wears away to bare soil.
        vec3 turf = mix(
          vec3(0.085, 0.125, 0.058),
          vec3(0.205, 0.195, 0.105),
          clamp(land.a * 0.9 + (rough.r - 0.5) * 0.7, 0.0, 1.0)
        );
        turf *= 0.35 + 1.3 * detail.g;

        vec3 soil =
          mix(vec3(0.12, 0.088, 0.058), vec3(0.2, 0.155, 0.105), rough.a) * (0.3 + 1.4 * detail.r);

        float bare = smoothstep(0.3, 0.62, wear.r + (rough.r - 0.5) * 0.5 + (0.5 - detail.g) * 0.3);
        vec3 dry = mix(turf, soil, bare);
        dry = mix(dry, vec3(0.055, 0.07, 0.04) * (0.5 + detail.g), land.r * 0.8);
        dry = mix(
          dry,
          vec3(0.3, 0.29, 0.27) * detail.b * 1.25,
          step(0.12, detail.b) * smoothstep(0.45, 0.55, wear.b + (rough.g - 0.5) * 0.5)
        );
        dry = mix(
          dry,
          mix(vec3(0.19, 0.11, 0.05), vec3(0.3, 0.215, 0.1), rough.g) * detail.a * 1.2,
          step(0.12, detail.a) * smoothstep(0.4, 0.5, wear.g + (rough.b - 0.5) * 0.6)
        );

        vec3 wet = mix(vec3(0.042, 0.036, 0.026), vec3(0.094, 0.08, 0.054), detail.r * 1.2 - 0.1);
        vec3 albedo = mix(dry, wet, mud);

        // Water stands in the lowest places of the mud.
        float pool =
          smoothstep(0.42, 0.56, wear.a + (rough.b - 0.5) * 0.4) * smoothstep(0.7, 0.95, mud);
        albedo *= 1.0 - 0.78 * pool;

        Sight s = sightAt(vPlace, 0.0);

        // Tall grass keeps the light away from the ground it grows on.
        land.b *= 1.0 - 0.6 * land.r;

        vec3 normal = vec3(0.0, 1.0, 0.0);

        if (mud < 0.02) {
          gl_FragColor = finish(nightShade(albedo, normal, vPlace, land.b, s, vAir));
          return;
        }

        // Noise doubles as a height map, which gives the mud ruts something to catch the light
        // with.
        vec2 at = vPlace.zx * 0.29;
        float high = textureLod(uNoise, at, 0.0).b;
        vec2 slope =
          vec2(
            textureLod(uNoise, at + vec2(0.0, 0.012), 0.0).b,
            textureLod(uNoise, at + vec2(0.012, 0.0), 0.0).b
          ) -
          high;

        slope *= 2.6 * mud * (1.0 - 0.94 * pool);

        if (pool > 0.0) {
          vec2 ripples = textureLod(uNoise, vPlace.xz * 0.33 + uTime * vec2(0.012, 0.009), 0.0).rg;
          slope += (ripples - 0.5) * 0.05 * pool;
        }

        normal = normalize(vec3(-slope.x, 1.0, -slope.y));

        vec3 color = nightShade(albedo, normal, vPlace, land.b, s, vAir);

        vec3 eye = normalize(cameraPosition - vPlace);
        float moonGlint = pow(max(dot(normal, normalize(MOON_DIR + eye)), 0.0), 26.0);

        vec3 hand = normalize(uHand - vPlace);
        float beamGlint = pow(max(dot(normal, normalize(hand + eye)), 0.0), 14.0);
        color +=
          mud * (MOON_COLOR * moonGlint * 0.07 * s.bright + BEAM_COLOR * beamGlint * s.beam * 0.24);

        if (pool > 0.0) {
          // The water mirrors the sky, more so the flatter it is seen.
          float mirrors = 0.1 + 0.9 * pow(1.0 - max(dot(normal, eye), 0.0), 3.0);

          // Dark clouds and the crowns of trees show in it as slow, soft patches.
          mirrors *=
            0.35 +
            1.3 *
            smoothstep(
              0.35,
              0.7,
              textureLod(uNoise, vPlace.xz * 0.06 + slope * 0.6 + uTime * 0.002, 0.0).b
            );

          float glint =
            pow(max(dot(normal, normalize(MOON_DIR + eye)), 0.0), 160.0) * 0.5 + 0.3 * mirrors;
          color +=
            pool *
            land.b *
            (
              MOON_COLOR * glint * mix(0.03, 1.0, s.bright) * 0.55 +
              BEAM_COLOR * pow(max(dot(normal, normalize(hand + eye)), 0.0), 40.0) * s.beam * 0.35
            );
        }

        gl_FragColor = finish(color);
      }`,
  });
}
