// EYES IN THE DARK
// The eyes of the goats and of the monster are two small points of light wherever it is dark, also
// where the shepherd does not look. As long as the monster roams or pretends to be a goat, its eyes
// look exactly like those of a goat, so the player only knows that something is there. Once it has
// noticed the shepherd, they are red and much clearer, until it roams again.

import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import type { Field } from '../../sim/field.ts';
import { approach, distance, lerp, smoothstep } from '../../sim/maths.ts';
import type { Glows } from '../light/glows.ts';
import { mixed, type Rgb } from '../shapes.ts';

// Calm eyes have this colour in the dark, and those of a goat also when they shine back at the
// flashlight. More green in it would show on points as faint as these, and they should look white.
export const EYE_SHINE: Rgb = [0.93, 1, 0.88];
const RED: Rgb = [1, 0.05, 0.03];

// CALM EYES
// How bright they are, how large each point is in metres, and how far each one lies from the middle
// of the face. They are clear up to the first distance from the shepherd and gone at the second
// one.
const CALM = { power: 1, size: 0.28, apart: 0.08, near: 5, far: 17 };

// What is left of them in the flashlight, where only the eyes of a goat shine back.
const CALM_LIT = 0.24;

// RED EYES
// They are weaker in the flashlight, where the monster itself can be seen, and lie where its eyes
// really are. In the dark they are as far apart as calm ones, or they would run into one point.
// From far away they keep a part of their light.
const HUNTING = { power: 3.2, size: 0.25, near: 10, far: 45, left: 0.5 };
const HUNTING_LIT = { power: 1.1, size: 0.2, apart: 0.047 };

// However deep the grass is, this share of the light gets through.
const THROUGH_GRASS = 0.35;

// The eyes sit a little to the sides of the head, so from beside it only the nearer one is seen.
const EYE_AHEAD = 0.75;
const EYE_ASIDE = 0.66;

// How large the shepherd is when they stand before the eyes.
const SHEPHERD = { r: 0.2, height: 1.7 };

// Where the eyes are, which way the face points, and which way its left side is.
export interface Face {
  middle: THREE.Vector3;
  ahead: THREE.Vector3;
  aside: THREE.Vector3;
}

export function createFace(): Face {
  return {
    middle: new THREE.Vector3(),
    ahead: new THREE.Vector3(0, 0, 1),
    aside: new THREE.Vector3(1, 0, 0),
  };
}

// Reads the face from the head of a model. The numbers say where the middle between the eyes is on
// that head.
export function readFace(head: THREE.Matrix4, y: number, z: number, face: Face): Face {
  face.middle.set(0, y, z).applyMatrix4(head);
  face.ahead.set(0, 0, 1).transformDirection(head);
  face.aside.set(1, 0, 0).transformDirection(head);

  return face;
}

// Turns one face into another one, for a goat that becomes the monster.
export function blendFaces(from: Face, to: Face, share: number): Face {
  from.middle.lerp(to.middle, share);
  from.ahead.lerp(to.ahead, share).normalize();
  from.aside.lerp(to.aside, share).normalize();

  return from;
}

// Who looks, and from where. The base is given because eyes do not glow in the light of the
// lantern.
export interface Onlooker {
  field: Field;
  shepherd: { x: number; z: number };
  camera: THREE.Vector3;
  base: { x: number; z: number };
}

export class DarkEyes {
  // How far nothing solid is in the way, from 0 to 1. It changes quickly but not at once, or the
  // eyes would blink behind every trunk.
  private open = 0;

  // Body is where the animal stands. Red says how far the eyes have turned red, and lit how well
  // the flashlight reaches them. Both go from 0 to 1. The glows have to lie on top of the picture,
  // because what hides the eyes is worked out here.
  draw(
    glows: Glows,
    face: Face,
    body: { x: number; z: number },
    from: Onlooker,
    red: number,
    lit: number,
    dt: number,
  ): void {
    const { field, shepherd, camera, base } = from;
    const light = field.lightBetween(shepherd.x, shepherd.z, body.x, body.z);

    this.open = approach(
      this.open,
      light > 0 && !isCovered(field, face.middle, camera, shepherd) ? 1 : 0,
      dt * 9,
    );

    if (this.open <= 0) return;

    const away = distance(shepherd.x, shepherd.z, body.x, body.z);
    const through = this.open * lerp(THROUGH_GRASS, 1, light);

    const dark = smoothstep(
      CONFIG.base.radius,
      CONFIG.base.goatLight,
      distance(body.x, body.z, base.x, base.z),
    );

    const calm =
      CALM.power * dark * (1 - smoothstep(CALM.near, CALM.far, away)) * lerp(1, CALM_LIT, lit);
    const far = lerp(1, HUNTING.left, smoothstep(HUNTING.near, HUNTING.far, away));
    const hunting = lerp(HUNTING.power, HUNTING_LIT.power, lit) * far;

    for (const side of [1, -1] as const) {
      const power = lerp(calm * turnedTo(face, side, camera), hunting, red) * through;
      addEye(glows, face, side, red, lit, power);
    }
  }
}

// The eyes during the mauling, which are red and close to the camera. The head of the monster can
// be in front of them.
export function drawCloseEyes(glows: Glows, face: Face, red: number, lit: number): void {
  const power = lerp(HUNTING.power, HUNTING_LIT.power, lit) * red;
  for (const side of [1, -1] as const) addEye(glows, face, side, 1, 1, power);
}

function addEye(
  glows: Glows,
  { middle, aside }: Face,
  side: 1 | -1,
  red: number,
  lit: number,
  power: number,
): void {
  const apart = side * lerp(CALM.apart, HUNTING_LIT.apart, red * lit);
  const size = lerp(CALM.size, lerp(HUNTING.size, HUNTING_LIT.size, lit), red);
  const [r, g, b] = mixed(EYE_SHINE, RED, red);

  glows.add(
    middle.x + aside.x * apart,
    middle.y + aside.y * apart,
    middle.z + aside.z * apart,
    size,
    r,
    g,
    b,
    power,
    1,
  );
}

// How well one eye can be seen in the picture, from 0 to 1. Where the shepherd does not look, the
// body is not drawn, so its head cannot be in front of the eyes. The direction of the face decides
// instead.
function turnedTo({ middle, ahead, aside }: Face, side: 1 | -1, camera: THREE.Vector3): number {
  const x = flat(ahead.x, ahead.z) * EYE_AHEAD + flat(aside.x, aside.z) * EYE_ASIDE * side;
  const z = flat(ahead.z, ahead.x) * EYE_AHEAD + flat(aside.z, aside.x) * EYE_ASIDE * side;
  const toX = camera.x - middle.x;
  const toZ = camera.z - middle.z;

  return smoothstep(-0.1, 0.45, (x * toX + z * toZ) / Math.max(Math.hypot(toX, toZ), 0.01));
}

// One part of a direction on the ground, whose length is 1.
function flat(part: number, other: number): number {
  return part / Math.max(Math.hypot(part, other), 0.01);
}

// Whether a trunk, a rock or the shepherd stands between the eyes and the camera. The line to the
// camera goes up, so it only passes low things right in front of the eyes.
function isCovered(
  field: Field,
  eyes: THREE.Vector3,
  camera: THREE.Vector3,
  shepherd: { x: number; z: number },
): boolean {
  const length = Math.hypot(camera.x - eyes.x, camera.z - eyes.z);
  if (length < 0.01) return false;

  const ux = (camera.x - eyes.x) / length;
  const uz = (camera.z - eyes.z) / length;
  const climb = (camera.y - eyes.y) / length;

  const covers = (x: number, z: number, r: number, height: number): boolean => {
    const along = (x - eyes.x) * ux + (z - eyes.z) * uz;
    const beside = (x - eyes.x) * uz - (z - eyes.z) * ux;
    if (Math.abs(beside) >= r) return false;

    const half = Math.sqrt(r * r - beside * beside);
    return along + half > 0 && eyes.y + Math.max(0, along - half) * climb < height;
  };

  if (covers(shepherd.x, shepherd.z, SHEPHERD.r, SHEPHERD.height)) return true;

  return field.sightBlockers.some((o) => covers(o.x, o.z, o.r, o.height));
}
