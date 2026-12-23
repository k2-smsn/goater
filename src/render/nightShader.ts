// NIGHT LIGHTING
// Every surface in the game is lit by the same short piece of shader code: moonlight, the lantern at the base, and
// the flashlight. It also darkens whatever the shepherd cannot see. No real lights or shadow maps are used. What
// weakens or blocks the beam comes from the sight map, which knows this for every direction and distance.

import * as THREE from 'three';
import { CONFIG } from '../config.ts';
import { DEG, smoothstep } from '../sim/maths.ts';
import { FAN_LENGTH, RAYS, SHADOW_SCALE } from './sightFan.ts';

// HOW DARK THE NIGHT IS
// How much of the moonlight is left where the shepherd looks, everywhere else, and on the ground at the feet while the
// flashlight is on. A lower number for the unseen parts makes the whole night darker, and the feet stay as they are.
const SEEN = 1.12;
const UNSEEN = 0.07;
const AT_FEET = 0.476;
// The lantern lights the ground by itself. With all of the moonlight as well, the feet would stand in a bright circle.
const AT_FEET_BY_LANTERN = 0.3;

// THE STEPS OF THE BEAM
// The light has a hot centre, a softer ring as wide as the light that wakes a goat, and a faint spill around it. The
// angles are in degrees from the middle of the beam, and the rest is brightness.
const CORE_FULL = 4;
const CORE_ENDS = 12;
const CORE = 1.05;
const RING = 0.45;
const SPILL_ENDS = 30;
const SPILL = 0.1;
const cosine = (degrees: number) => Math.cos(degrees * DEG).toFixed(5);

// How much brighter than the unseen parts the ground at the feet is, from 0 to 1.
export function feetLight(gapToLantern: number): number {
  const wanted = AT_FEET_BY_LANTERN + (AT_FEET - AT_FEET_BY_LANTERN) * smoothstep(7, 16, gapToLantern);
  return Math.max(0, wanted - UNSEEN) / (SEEN - UNSEEN);
}

export interface NightUniforms {
  [name: string]: THREE.IUniform;
  uTime: THREE.IUniform<number>;
  uGust: THREE.IUniform<number>;
  uEye: THREE.IUniform<THREE.Vector2>;
  uAim: THREE.IUniform<THREE.Vector2>;
  uHand: THREE.IUniform<THREE.Vector3>;
  uGlare: THREE.IUniform<number>;
  uFeet: THREE.IUniform<number>;
  uCone: THREE.IUniform<THREE.Vector4>;
  uBeam: THREE.IUniform<THREE.Vector4>;
  uSight: THREE.IUniform<THREE.Texture | null>;
  uNoise: THREE.IUniform<THREE.Texture | null>;
  uLamp: THREE.IUniform<THREE.Vector4>;
  uReveal: THREE.IUniform<number>;
  uMist: THREE.IUniform<number>;
  uGrain: THREE.IUniform<number>;
  uDread: THREE.IUniform<number>;
}

export function createNightUniforms(): NightUniforms {
  return {
    uTime: { value: 0 },
    // How strong the wind blows, from 0 to 1.
    uGust: { value: 0 },
    // Where the shepherd stands and looks, on the ground plane.
    uEye: { value: new THREE.Vector2() },
    uAim: { value: new THREE.Vector2(0, 1) },
    // Where the light leaves the flashlight.
    uHand: { value: new THREE.Vector3(0, CONFIG.light.handHeight, 0) },
    // Next to the light of the flashlight, everything around the shepherd looks darker. Goes from 0 to 1.
    uGlare: { value: 0 },
    uFeet: { value: feetLight(Infinity) },
    // Cosine of the inner angle, cosine of the outer angle, range, and radius of the circle that is always seen.
    uCone: { value: new THREE.Vector4(0.9, 0.8, 9, 3) },
    // Cosine of the inner angle, cosine of the outer angle, range, and brightness.
    uBeam: { value: new THREE.Vector4(0.97, 0.94, CONFIG.light.range, 0) },
    uSight: { value: null },
    uNoise: { value: null },
    // Position of the lantern, and its brightness.
    uLamp: { value: new THREE.Vector4(0, 2.4, 0, 1) },
    uReveal: { value: 0 },
    uMist: { value: 1 },
    uGrain: { value: 1 },
    // Rises while the monster hunts, and drains the colour out of the moonlight.
    uDread: { value: 0 },
  };
}

export const NIGHT_GLSL = `
uniform float uTime;
uniform vec2 uEye;
uniform vec2 uAim;
uniform vec3 uHand;
uniform float uGlare;
uniform float uFeet;
uniform vec4 uCone;
uniform vec4 uBeam;
uniform sampler2D uSight;
uniform sampler2D uNoise;
uniform vec4 uLamp;
uniform float uReveal;
uniform float uMist;
uniform float uDread;

const float TURN = 6.2831853;
const vec3 MOON_DIR = normalize(vec3(-0.45, 0.8, -0.4));
const vec3 MOON_COLOR = vec3(0.30, 0.40, 0.58);
const vec3 SKY_COLOR = vec3(0.10, 0.145, 0.23);
const vec3 LAMP_COLOR = vec3(1.0, 0.52, 0.2);
const vec3 BEAM_COLOR = vec3(1.0, 0.83, 0.56);

float luma(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }

// How well a place can be reached from the shepherd, from 0 to 1, first by the light and then by the eyes. In the low
// shadow behind a small rock, only a part of the light is left.
vec2 openTo(vec2 away, float gap, float height) {
  vec2 at = vec2(atan(away.x, away.y) / TURN + ${(0.5 / RAYS).toFixed(6)}, gap / ${FAN_LENGTH.toFixed(1)});
  vec3 way = textureLod(uSight, at, 0.0).rgb;
  float shadow = smoothstep(0.0, 0.3, way.b * ${SHADOW_SCALE.toFixed(1)} - height);
  return vec2(way.r * mix(1.0, ${CONFIG.light.leftInShadow.toFixed(2)}, shadow), way.g);
}

// How well a place lies inside the cone of the flashlight, as the cosine of its angle to the middle of the cone. Close
// by, the cone starts at the flashlight. Far away it is the beam that wakes a goat, which is measured from the shepherd.
// The flashlight points a little down, so its light only reaches the ground a few steps ahead.
float beamTurn(vec3 place, float gap) {
  vec2 ray = place.xz - mix(uHand.xz, uEye, smoothstep(1.5, 7.0, gap));
  float along = dot(ray, uAim);
  if (along <= 0.0) return -1.0;
  float side = ray.x * uAim.y - ray.y * uAim.x;
  float down = max(0.0, uHand.y - place.y - along * 0.24);
  return along / length(vec3(along, side, down));
}

// Vision is how well a place can be seen, and bright is how much of the moonlight on it the eyes still notice.
struct Sight {
  float vision;
  float bright;
  float beam;
  float gap;
};

// The bias lets the front of a solid thing be seen although it is what blocks the view.
Sight sightAt(vec3 place, float bias) {
  Sight s;
  s.vision = uReveal;
  s.bright = uReveal;
  s.beam = 0.0;
  vec2 away = place.xz - uEye;
  s.gap = length(away);
  vec2 way = away / max(s.gap, 0.001);
  float turn = dot(way, uAim);
  // Most of the screen is out of sight, and leaving early there saves most of the work.
  bool inReach = s.gap < max(uCone.z, uBeam.z) && turn > min(uCone.y, ${cosine(SPILL_ENDS)});
  if (!inReach && s.gap > uCone.w) return s;
  vec2 open = openTo(away, s.gap - bias, place.y);
  float cone = smoothstep(uCone.y, uCone.x, turn) * (1.0 - smoothstep(uCone.z * 0.7, uCone.z, s.gap));
  float near = 1.0 - smoothstep(uCone.w * 0.55, uCone.w, s.gap);
  // The flashlight also shows what the eyes alone could not make out behind the grass.
  float reached = max(open.y, open.x * smoothstep(uBeam.y, uBeam.x, turn) * uBeam.w);
  s.vision = max(max(cone, near) * reached, uReveal);
  float lit = beamTurn(place, s.gap);
  // While the flashlight is on, only a soft ring around its beam stays bright. The ground at the feet is dim, or it
  // would look like a second light.
  float ring = mix(1.0, smoothstep(uCone.y, uCone.x, lit), uGlare);
  float around = near * mix(1.0, uFeet * (1.0 - s.gap / uCone.w), uGlare);
  s.bright = max(max(cone * ring, around) * reached, uReveal);
  float spot = smoothstep(uBeam.y, uBeam.x, lit);
  float core = smoothstep(${cosine(CORE_ENDS)}, ${cosine(CORE_FULL)}, lit);
  float spill = smoothstep(${cosine(SPILL_ENDS)}, uBeam.x, min(lit, turn));
  float fall = (1.0 - smoothstep(uBeam.z * 0.62, uBeam.z, s.gap)) / (1.0 + s.gap * s.gap * 0.012);
  s.beam = max(spot * (${RING.toFixed(3)} + ${CORE.toFixed(3)} * core), spill * ${SPILL.toFixed(3)}) * fall * open.x * uBeam.w;
  return s;
}

// Thin mist that drifts over the ground and glows where light passes through it.
float mistAt(vec3 place) {
  vec2 drift = vec2(uTime * 0.011, uTime * 0.006);
  float thick = textureLod(uNoise, place.xz * 0.021 + drift, 0.0).r;
  thick *= 0.4 + textureLod(uNoise, place.xz * 0.055 - drift * 1.7, 0.0).g;
  return uMist * smoothstep(0.12, 0.75, thick) * exp(-max(place.y, 0.0) * 1.1);
}

// Slow cloud shadows that pass over the field.
float cloudAt(vec2 place) {
  return 0.62 + 0.55 * textureLod(uNoise, place * 0.008 + uTime * 0.0035, 0.0).g;
}

// The air holds the cloud shadow and the mist, which change so slowly that corners are enough to work them out.
// Shade is deeper where the shepherd does not look, and softer right at the feet, so there is always enough to walk by.
vec3 nightShade(vec3 albedo, vec3 normal, vec3 place, float open, Sight s, vec2 air) {
  float unseen = 1.0 - s.bright;
  float close = 1.0 - smoothstep(0.8, uCone.w, s.gap);
  float shade = mix(open * mix(1.0, open, unseen), min(open * 1.7, 1.0), close);
  // Where hardly any moonlight falls, which is below the floor of the barn and right at the foot of things, the sky and
  // the lantern hardly reach either, and the mist does not glow.
  float reached = smoothstep(0.1, 0.35, open);
  float moon = max(dot(normal, MOON_DIR), 0.0) * shade * air.x;
  float sky = (0.55 + 0.45 * normal.y) * (0.45 + 0.55 * shade) * mix(0.3, 1.0, reached);
  vec3 dark = albedo * (MOON_COLOR * moon + SKY_COLOR * sky);
  float grey = luma(dark);
  dark = mix(dark, vec3(grey) * vec3(0.78, 0.92, 1.25), max(unseen * 0.85, uDread * 0.55));
  dark *= mix(${SEEN.toFixed(3)}, ${UNSEEN.toFixed(3)}, unseen);

  vec3 toLamp = uLamp.xyz - place;
  float lampGap = length(toLamp);
  float lampFall = 0.0;
  if (lampGap < 19.0) {
    lampFall = 1.13 * pow(1.0 - lampGap / 19.0, 2.8) * (0.35 + 0.65 * max(dot(normal, toLamp / lampGap), 0.0));
  }
  vec3 lamp = LAMP_COLOR * lampFall * uLamp.w * mix(1.0, 0.62, unseen) * reached;

  vec3 beam = vec3(0.0);
  if (s.beam > 0.0) {
    vec3 toHand = normalize(uHand - place);
    beam = BEAM_COLOR * s.beam * (0.42 + 0.58 * max(dot(normal, toHand), 0.0));
  }

  vec3 color = dark + albedo * (lamp * 1.9 + beam * 2.6);
  vec3 glow = SKY_COLOR * mix(0.4, 0.075, unseen) + LAMP_COLOR * lampFall * 0.16 + BEAM_COLOR * s.beam * 0.32;
  return mix(color, glow * mix(0.25, 1.0, reached), air.y * 0.4);
}
`;

// Turns light into screen colour. The faint grain also hides the banding that dark gradients would show.
export const FINISH_GLSL = `
uniform float uFrameSeed;
uniform float uGrain;
vec4 finish(vec3 color) {
  vec3 toned = 1.0 - exp(-color * 1.45);
  toned = pow(toned, vec3(1.0 / 2.2));
  float grain = fract(sin(dot(gl_FragCoord.xy + uFrameSeed * 61.7, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  return vec4(toned + grain * (0.01 + 0.018 * uGrain), 1.0);
}
`;
