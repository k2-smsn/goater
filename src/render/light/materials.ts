// MATERIALS
// A handful of materials cover the whole game. All of them share the same lighting code and the
// same uniforms.

import * as THREE from 'three';
import { FINISH_GLSL, NIGHT_GLSL, type NightUniforms } from './nightShader.ts';

const MAX_BONES = 20;

// Fading uses a dot pattern, so nothing ever needs to be sorted or blended.
const DOTS_GLSL = `
float dots() {
  vec2 cell = floor(mod(gl_FragCoord.xy, 4.0));
  return fract(cell.x * 0.4375 + cell.y * 0.8125 + cell.x * cell.y * 0.3125);
}
`;

// The share of a crown that disappears in front of something in full sight. A little is left, so it
// is still a tree.
const CROWN_OPENS = '0.78';

export interface SharedUniforms {
  night: NightUniforms;
  uFrameSeed: THREE.IUniform<number>;
}

// Plants bend in the wind, and their leaves can be seen from both sides. A crown stands between the
// camera and the field, so it also opens up wherever it would hide something the shepherd can see.
// A roof is made of rusty sheets with waves in them, and opens up as a whole. A room stands under
// such a roof, so its inside is darker.
export type SceneryKind = 'solid' | 'plant' | 'crown' | 'roof' | 'room' | 'stone' | 'bark';

// The share of the moonlight that is left in the middle of a room.
const IN_ROOM = '0.25';

// Scenery drawn many times: rocks, trees, fence posts, walls and plants.
export function createSceneryMaterial(
  shared: SharedUniforms,
  bias: number,
  kind: SceneryKind = 'solid',
): THREE.ShaderMaterial {
  const defines: Record<string, number> = {};
  const plant = kind === 'plant' || kind === 'crown';

  if (plant) defines.PLANT = 1;
  if (kind === 'crown') defines.CROWN = 1;
  if (kind === 'roof') defines.ROOF = 1;
  if (kind === 'room') defines.ROOM = 1;
  if (kind === 'stone') defines.STONE = 1;
  if (kind === 'bark') defines.BARK = 1;

  return new THREE.ShaderMaterial({
    side: plant ? THREE.DoubleSide : THREE.FrontSide,
    defines,
    uniforms: {
      ...shared.night,
      uFrameSeed: shared.uFrameSeed,
      uBias: { value: bias },
      uOpen: { value: 0 },
      uRoom: { value: new THREE.Vector4() },
    },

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
          float wave =
            textureLod(uNoise, place.xz * 0.017 - vec2(uTime * 0.045, uTime * 0.03), 0.0).r;
          float flutter =
            sin(uTime * 1.9 + place.x * 1.7 + place.z * 1.3 + place.y) * mix(0.1, 0.3, uGust);

          float push = (wave - 0.35) * mix(0.3, 1.0, uGust) + uGust * 0.25;
          float high = clamp(place.y, 0.0, 5.0);
          place.xz +=
            vec2(0.8, 0.5) * (push * high * high * 0.03 + flutter * min(high, 1.5) * 0.05);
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
      ${DOTS_GLSL}

      uniform float uBias;
      uniform float uOpen;

      // The middle of the room, and half its width and depth.
      uniform vec4 uRoom;
      varying vec3 vColor;
      varying vec3 vPlace;
      varying vec3 vNormal;
      varying vec2 vAir;

      void main() {
        #ifdef ROOF
          if (uOpen > dots()) discard;
        #endif

        #ifdef CROWN
          // Follows the view on to what is behind the leaf, once at the height of a goat and once
          // at that of a head.
          vec3 ray = vPlace - cameraPosition;
          ray /= max(-ray.y, 0.01);
          vec3 body = vPlace + ray * max(vPlace.y - 0.6, 0.0);
          vec3 head = vPlace + ray * max(vPlace.y - 1.7, 0.0);
          float behind = max(sightAt(body, 0.0).vision, sightAt(head, 0.0).vision);

          if (smoothstep(0.0, 0.6, behind) * ${CROWN_OPENS} > dots()) discard;
        #endif

        float low = 0.6 + 0.4 * smoothstep(0.0, 0.7, vPlace.y);
        vec3 normal = normalize(vNormal);
        vec3 color = vColor * low;
        vec3 place = vPlace;

        Sight seen = sightAt(vPlace, uBias);

        #ifdef ROOF
          if (normal.y > 0.5) {
            // Rust runs down the sheets in long streaks, and the waves in the steel catch the light
            // on one side.
            float streaks = textureLod(uNoise, vPlace.xz * vec2(0.47, 0.06), 0.0).r;
            float stains = textureLod(uNoise, vPlace.zx * 0.13, 0.0).g;
            color = mix(
              color,
              vec3(0.2, 0.082, 0.03),
              smoothstep(0.44, 0.6, streaks * 0.55 + stains * 0.45) * 0.85
            );
            color *= 0.7 + 0.6 * textureLod(uNoise, vPlace.xz * vec2(0.31, 0.19) + 0.4, 0.0).b;

            float wave = vPlace.x * TURN / 0.17;
            color *= 0.8 + 0.2 * sin(wave);
            normal = normalize(normal + vec3(cos(wave) * 0.45, 0.0, 0.0));

            // The flashlight and the lantern are below the roof, so hardly any light gets on top.
            place.y += 6.0;
            seen.beam = 0.0;
          }
        #endif

        #ifdef STONE
          // The pattern goes through the rock at a slant, so it has no seam and hardly any face
          // stretches it.
          vec2 on = vPlace.xz + vPlace.y * vec2(0.74, -0.62);
          vec4 coarse = texture2D(uNoise, on * 0.21);
          vec4 grain = texture2D(uNoise, on * 0.83 + 0.37);
          color *=
            (0.72 + 0.56 * grain.a) * mix(vec3(0.94, 0.98, 1.06), vec3(1.1, 1.0, 0.86), coarse.g);

          float crack =
            1.0 -
            smoothstep(0.0, 0.022, abs(coarse.r - 0.5)) *
            smoothstep(0.0, 0.012, abs(grain.b - 0.42) + 0.006);
          color *= 1.0 - 0.6 * crack * smoothstep(0.35, 0.6, coarse.b);
          normal = normalize(normal + vec3(grain.r - 0.5, 0.0, grain.g - 0.5) * 0.55);

          // Moss grows on top and in the wet places near the ground.
          float moss = smoothstep(
            0.62,
            0.78,
            coarse.a * 0.35 +
            coarse.b * 0.65 +
            0.2 * normal.y -
            0.08 +
            0.12 * smoothstep(0.5, 0.0, vPlace.y)
          );
          color = mix(color, vec3(0.075, 0.105, 0.042) * (0.6 + 0.8 * grain.a), moss * 0.75);
        #endif

        #ifdef BARK
          // Long cracks run up the trunk, with rough plates between them.
          vec2 along = vec2(vPlace.x * 0.62 + vPlace.z * 0.47, vPlace.y * 0.11);
          vec4 plates = texture2D(uNoise, along);
          vec4 fibres = texture2D(uNoise, along * vec2(2.6, 3.1) + 0.21);
          color *=
            (0.45 + 1.1 * smoothstep(0.3, 0.62, plates.r * 0.6 + fibres.g * 0.4)) *
            (0.8 + 0.4 * fibres.a);
          color = mix(
            color,
            vec3(0.08, 0.1, 0.05),
            0.55 * smoothstep(0.55, 0.75, plates.b + 0.2 * smoothstep(1.2, 0.0, vPlace.y))
          );
          normal = normalize(normal + vec3(plates.r - 0.5, 0.0, fibres.r - 0.5) * 0.7);
        #endif

        #ifdef PLANT
          if (!gl_FrontFacing) normal = -normal;
        #endif

        float open = 1.0;

        #ifdef ROOM
          // The low walls let some light in, so it gets darker towards the middle.
          vec2 fromWall = uRoom.zw - abs(vPlace.xz - uRoom.xy);
          open = mix(1.0, ${IN_ROOM}, smoothstep(-0.05, 1.3, min(fromWall.x, fromWall.y)));
        #endif

        vec3 lit = nightShade(color, normal, place, open, seen, vAir);

        #ifdef CROWN
          // Light from behind shines through a leaf and turns it yellow.
          float through = max(-dot(normal, normalize(uHand - vPlace)), 0.0);
          lit += color * vec3(1.5, 1.45, 0.5) * BEAM_COLOR * seen.beam * through * 0.9;
        #endif

        gl_FragColor = finish(lit);
      }`,
  });
}

export interface BodyUniforms {
  [name: string]: THREE.IUniform;

  uBones: THREE.IUniform<THREE.Matrix4[]>;
  uFade: THREE.IUniform<number>;
  uTint: THREE.IUniform<THREE.Vector3>;
  uRim: THREE.IUniform<number>;
  uHaze: THREE.IUniform<number>;
  uWet: THREE.IUniform<number>;
  uInDark: THREE.IUniform<number>;
}

// Bodies made of stiff parts. Each corner follows one bone, so a whole animal is a single draw
// call. In a soft body, a corner near a joint follows two bones.
export function createBodyMaterial(
  shared: SharedUniforms,
  soft = false,
): THREE.ShaderMaterial & { uniforms: BodyUniforms } {
  const own: BodyUniforms = {
    uBones: { value: Array.from({ length: MAX_BONES }, () => new THREE.Matrix4()) },
    uFade: { value: 1 },
    uTint: { value: new THREE.Vector3(1, 1, 1) },
    uRim: { value: 0.25 },

    // How much of the lit mist lies over the body. It makes dark things look pale.
    uHaze: { value: 1 },

    // How much a wet skin shines, from 0 to 1.
    uWet: { value: 0 },

    // How much of its brightness a body keeps while the flashlight is off, from 0 to 1.
    uInDark: { value: 0.06 },
  };

  const defines: Record<string, number> = soft ? { SOFT: 1 } : {};
  return new THREE.ShaderMaterial({
    defines,
    uniforms: { ...shared.night, uFrameSeed: shared.uFrameSeed, ...own },

    vertexShader: `
      attribute vec3 color;
      attribute float bone;

      #ifdef SOFT
        // The place measured from the second bone, the number of that bone, and how much the corner
        // follows it.
        attribute vec3 second;
        attribute vec2 blend;
      #endif

      uniform mat4 uBones[${MAX_BONES}];
      varying vec3 vColor;
      varying vec3 vPlace;
      varying vec3 vNormal;

      void main() {
        mat4 world = uBones[int(bone + 0.5)];
        vec4 place = world * vec4(position, 1.0);
        vec3 turned = mat3(world) * normal;

        #ifdef SOFT
          // The second bone turns around its own joint. Keeping the distance to that joint keeps a
          // bent knee as thick as a straight one.
          mat4 other = uBones[int(blend.x + 0.5)];
          vec3 joint = other[3].xyz;
          vec3 one = place.xyz - joint;
          vec3 two = (other * vec4(second, 1.0)).xyz - joint;
          vec3 between = mix(one, two, blend.y);
          place.xyz =
            joint +
            between * (mix(length(one), length(two), blend.y) / max(length(between), 0.001));
          turned = mix(turned, mat3(other) * normal, blend.y);
        #endif

        vPlace = place.xyz;
        vNormal = normalize(turned);
        vColor = color;

        gl_Position = projectionMatrix * viewMatrix * place;
      }`,

    fragmentShader: `
      ${NIGHT_GLSL}
      ${FINISH_GLSL}
      ${DOTS_GLSL}

      uniform float uFade;
      uniform vec3 uTint;
      uniform float uRim;
      uniform float uHaze;
      uniform float uWet;
      uniform float uInDark;
      varying vec3 vColor;
      varying vec3 vPlace;
      varying vec3 vNormal;

      void main() {
        if (uFade <= dots() * 0.98 + 0.01) discard;

        vec3 n = normalize(vNormal);

        // A body is never dimmed by the glare of the flashlight, so whatever comes close stays easy
        // to see. Without the flashlight, an animal is only a dark shape.
        Sight s = sightAt(vPlace, 1.6);
        s.bright = max(s.vision * mix(uInDark, 1.0, uGlare) * notBlinded(), uReveal);
        vec3 lit = nightShade(
          vColor * uTint,
          n,
          vPlace,
          1.0,
          s,
          vec2(cloudAt(vPlace.xz), mistAt(vPlace) * uHaze)
        );

        vec3 toEye = normalize(cameraPosition - vPlace);
        float edge = pow(1.0 - max(dot(n, toEye), 0.0), 2.5);

        if (uWet > 0.0) {
          float beam =
            pow(max(dot(n, normalize(toEye + normalize(uHand - vPlace))), 0.0), 26.0) * s.beam;
          float moon = pow(max(dot(n, normalize(toEye + MOON_DIR)), 0.0), 20.0) * s.vision;
          lit += uWet * (BEAM_COLOR * beam * 0.4 + MOON_COLOR * moon * 0.1);
        }

        lit += MOON_COLOR * edge * uRim * max(0.0, n.y + 0.35);
        gl_FragColor = finish(lit);
      }`,
  }) as THREE.ShaderMaterial & { uniforms: BodyUniforms };
}
