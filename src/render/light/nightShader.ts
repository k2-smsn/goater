// NIGHT LIGHTING
// Every surface in the game is lit by the same short piece of shader code: moonlight, the lantern
// at the base, and the flashlight. It also darkens whatever the shepherd cannot see. No real lights
// or shadow maps are used. What weakens or blocks the beam comes from the sight map, which knows
// this for every direction and distance.

import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import { smoothstep } from '../../sim/maths.ts';
import { FAN_LENGTH, RAYS, SHADOW_SCALE } from './sightFan.ts';

// HOW DARK THE NIGHT IS
// How much of the moonlight is left where the shepherd looks, first with the flashlight on and then
// without it, everywhere else, and on the ground at the feet while the flashlight is on. A lower
// number for the unseen parts makes the whole night darker, and the feet stay as they are.
const SEEN = 1.12;
const SEEN_DARK = 0.33;
const UNSEEN = 0.07;

// How far past the edge of the view its light fades out without the flashlight, as a cosine.
const FADES_PAST = 0.13;
const AT_FEET = 0.476;

// The lantern lights the ground by itself. With all of the moonlight as well, the feet would stand
// in a bright circle.
const AT_FEET_BY_LANTERN = 0.3;

// THE LANTERN
// How bright its light is, how many metres it reaches, and how fast it fades on the way. It still
// has to be noticed 11 metres away, because that is how close the monster comes.
const LAMP = { strength: 0.62, reach: 19, fade: 3.8 };

// THE CONE OF THE FLASHLIGHT
// It starts at the lens, but the light that wakes a goat is measured from the middle of the
// shepherd. The two agree best when the middle of the cone points at the body of a goat at the end
// of the light, which is this high above the ground, and when the cone is drawn this much wider.
const GOAT_BODY = 0.7;
export const DRAWN_WIDER = 1.08;

// When the flashlight fails, eyes that are used to its light see hardly anything for a moment. This
// share of what they would see is gone.
const BLINDED = 0.92;

// How much brighter than the unseen parts the ground at the feet is, from 0 to 1.
export function feetLight(gapToLantern: number): number {
  const wanted =
    AT_FEET_BY_LANTERN + (AT_FEET - AT_FEET_BY_LANTERN) * smoothstep(7, 16, gapToLantern);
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
  uOut: THREE.IUniform<number>;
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

    // Next to the light of the flashlight, everything around the shepherd looks darker. Goes from 0
    // to 1.
    uGlare: { value: 0 },

    // How little the shepherd sees because the flashlight fails or is weak, from 0 to 1.
    uOut: { value: 0 },
    uFeet: { value: feetLight(Infinity) },

    // Cosine of the inner angle, cosine of the outer angle, range, and radius of the circle that is
    // always seen.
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
uniform float uOut;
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
const vec3 MOON_COLOR = vec3(0.27, 0.405, 0.63);
const vec3 SKY_COLOR = vec3(0.088, 0.145, 0.262);
const vec3 LAMP_COLOR = vec3(1.0, 0.5, 0.17);
const vec3 BEAM_COLOR = vec3(1.0, 0.83, 0.56);

float luma(vec3 c) {
  return dot(c, vec3(0.3, 0.59, 0.11));
}

// How well a place can be reached from the shepherd, from 0 to 1, first by the light and then by
// the eyes. In the low shadow behind a small rock, only a part of the light is left.
vec2 openTo(vec2 away, float gap, float height) {
  vec2 at = vec2(
    atan(away.x, away.y) / TURN + ${(0.5 / RAYS).toFixed(6)},
    gap / ${FAN_LENGTH.toFixed(1)}
  );

  vec3 way = textureLod(uSight, at, 0.0).rgb;
  float shadow = smoothstep(0.0, 0.3, way.b * ${SHADOW_SCALE.toFixed(1)} - height);

  return vec2(way.r * mix(1.0, ${CONFIG.light.leftInShadow.toFixed(2)}, shadow), way.g);
}

// Moves a place along the line of sight up to the height of the lens. Places above the lens stay
// where they are.
vec2 atLens(vec3 place) {
  float up = (cameraPosition.y - uHand.y) / (cameraPosition.y - min(place.y, uHand.y));
  return cameraPosition.xz + (place.xz - cameraPosition.xz) * up;
}

// How well a place lies inside the cone of the flashlight, as the cosine of its angle to the middle
// of the cone. The cone lies at the height of the lens, and every place is compared with it where
// it is seen on the screen. So its tip is always on the lens, and the ground, the grass and the
// light in the air share one outline with two straight edges.
float beamTurn(vec3 place) {
  vec2 ray = atLens(place) - uHand.xz;
  vec2 middle =
    atLens(vec3(uEye.x + uAim.x * uBeam.z, ${GOAT_BODY.toFixed(1)}, uEye.y + uAim.y * uBeam.z)) -
    uHand.xz;
  float along = dot(ray, normalize(middle));

  return along <= 0.0 ? -1.0 : along / length(ray);
}

// What the eyes still see, from 0 to 1, when the flashlight fails.
float notBlinded() {
  return 1.0 - uOut * ${BLINDED.toFixed(2)};
}

// Vision is how well a place can be seen, and bright is how much of the moonlight on it the eyes
// still notice.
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

  // Most of the screen is out of sight, and leaving early there saves most of the work. Close by,
  // the cone that is drawn reaches further to the side than the one that is measured from the
  // shepherd.
  bool inReach =
    s.gap < max(uCone.z, uBeam.z) &&
    turn > min(uCone.y, uBeam.y) - max(uGlare * 1.35 / max(s.gap, 1.0), ${FADES_PAST});
  if (!inReach && s.gap > uCone.w * 1.15) return s;

  vec2 open = openTo(away, s.gap - bias, place.y);
  float cone =
    smoothstep(uCone.y, uCone.x, turn) * (1.0 - smoothstep(uCone.z * 0.7, uCone.z, s.gap));
  float near = 1.0 - smoothstep(uCone.w * 0.55, uCone.w, s.gap);
  float lit = beamTurn(place);
  float spot = smoothstep(uBeam.y, uBeam.x, lit);

  // While the flashlight is on, the eyes follow the cone that is drawn, so there is no second
  // outline beside it.
  cone = mix(
    cone,
    smoothstep(uCone.y, uCone.x, lit) * (1.0 - smoothstep(uCone.z * 0.7, uCone.z, s.gap)),
    uGlare
  );

  // The flashlight also shows what the eyes alone could not make out behind the grass.
  float reached = max(open.y, open.x * spot * uBeam.w);
  s.vision = max(max(cone, near) * reached, uReveal);

  // The ground at the feet is dim while the flashlight is on, or it would look like a second light.
  float around = near * uFeet * (1.0 - s.gap / uCone.w);

  // Without the flashlight, the view ahead and the circle at the feet run into each other and fade
  // into the night, so neither has an outline that looks like a light.
  float ahead =
    smoothstep(uCone.y - ${FADES_PAST}, 0.98, turn) *
    (1.0 - smoothstep(uCone.z * 0.4, uCone.z * 1.25, s.gap));
  float feet = 1.0 - smoothstep(0.3, uCone.w * 1.15, s.gap);
  float dim =
    ${((SEEN_DARK - UNSEEN) / (SEEN - UNSEEN)).toFixed(3)} * (1.0 - (1.0 - ahead) * (1.0 - feet));

  s.bright = max(mix(dim, max(cone, around), uGlare) * reached * notBlinded(), uReveal);

  float core = smoothstep(uBeam.x, 1.0, lit);
  float fall = (1.0 - smoothstep(uBeam.z * 0.62, uBeam.z, s.gap)) / (1.0 + s.gap * s.gap * 0.012);
  s.beam = spot * (0.72 + 0.6 * core) * fall * open.x * uBeam.w;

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

// The air holds the cloud shadow and the mist, which change so slowly that corners are enough to
// work them out. Shade is deeper where the shepherd does not look, and softer right at the feet, so
// there is always enough to walk by.
vec3 nightShade(vec3 albedo, vec3 normal, vec3 place, float open, Sight s, vec2 air) {
  float unseen = 1.0 - s.bright;
  float close = 1.0 - smoothstep(0.8, uCone.w, s.gap);
  float shade = mix(open * mix(1.0, open, unseen), min(open * 1.7, 1.0), close);

  // Where hardly any moonlight falls, which is below the floor of the barn and right at the foot of
  // things, the sky and the lantern hardly reach either, and the mist does not glow.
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
  if (lampGap < ${LAMP.reach.toFixed(1)}) {
    lampFall =
      ${LAMP.strength.toFixed(2)} *
      pow(1.0 - lampGap / ${LAMP.reach.toFixed(1)}, ${LAMP.fade.toFixed(1)}) *
      (0.35 + 0.65 * max(dot(normal, toLamp / lampGap), 0.0));
  }

  vec3 lamp = LAMP_COLOR * lampFall * uLamp.w * mix(1.0, 0.62, unseen) * reached;

  vec3 beam = vec3(0.0);
  if (s.beam > 0.0) {
    vec3 toHand = normalize(uHand - place);
    beam = BEAM_COLOR * s.beam * (0.42 + 0.58 * max(dot(normal, toHand), 0.0));
  }

  vec3 color = dark + albedo * (lamp * 1.9 + beam * 2.6);
  vec3 glow =
    SKY_COLOR * mix(0.4, 0.075, unseen) + LAMP_COLOR * lampFall * 0.16 + BEAM_COLOR * s.beam * 0.32;

  return mix(color, glow * mix(0.25, 1.0, reached), air.y * 0.4);
}
`;

// Turns light into screen colour. The faint grain also hides the banding that dark gradients would
// show.
export const FINISH_GLSL = `
uniform float uFrameSeed;
uniform float uGrain;

vec4 finish(vec3 color) {
  vec3 toned = 1.0 - exp(-color * 1.45);
  toned = pow(toned, vec3(1.0 / 2.2));
  float grain =
    fract(sin(dot(gl_FragCoord.xy + uFrameSeed * 61.7, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;

  return vec4(toned + grain * (0.01 + 0.018 * uGrain), 1.0);
}
`;
