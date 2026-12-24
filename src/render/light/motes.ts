// DUST AND INSECTS
// Specks that drift in the air and a few small insects. The flashlight only shows the ones inside
// its beam, and a few moths circle the lantern. All of them are faint, so none looks like a light
// or like the eyes of a goat.

import * as THREE from 'three';
import { Rng } from '../../sim/rng.ts';
import type { SharedUniforms } from './materials.ts';
import { NIGHT_GLSL } from './nightShader.ts';

const DUST = 760;
const GNATS = 60;
const MOTHS = 7;

// The specks fill a square of this half width around the shepherd. Whatever leaves it on one side
// comes back on the other.
const HALF = 13;

export class Motes {
  readonly points: THREE.Points;

  private readonly pixels = { value: 1 };

  constructor(shared: SharedUniforms) {
    const rng = new Rng(63);
    const count = DUST + GNATS + MOTHS;
    const places = new Float32Array(count * 3);

    // What it is (0 dust, 1 insect, 2 moth at the lantern) and a random number.
    const kinds = new Float32Array(count * 2);

    for (let i = 0; i < count; i++) {
      const kind = i < DUST ? 0 : i < DUST + GNATS ? 1 : 2;
      places.set([rng.range(0, HALF * 2), rng.range(0.1, 1.3), rng.range(0, HALF * 2)], i * 3);
      kinds.set([kind, rng.next()], i * 2);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(places, 3));
    geometry.setAttribute('kind', new THREE.BufferAttribute(kinds, 2));

    const material = new THREE.ShaderMaterial({
      uniforms: { ...shared.night, uPixels: this.pixels },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,

      vertexShader: `
        ${NIGHT_GLSL}

        attribute vec2 kind;
        uniform float uPixels;
        uniform float uGust;
        varying vec3 vLight;

        void main() {
          float own = kind.y * 6.283;
          vec3 place = position;
          float size = 0.022;
          float shine = 0.52;

          if (kind.x < 1.5) {
            // Dust follows the wind slowly. Insects dart about on small loops of their own.
            place.xz += vec2(0.8, 0.5) * uTime * (0.12 + 0.1 * kind.y);
            place +=
              vec3(
                sin(uTime * 0.31 + own),
                0.35 * sin(uTime * 0.23 + own * 3.0),
                cos(uTime * 0.27 + own * 2.0)
              ) *
              0.35;

            if (kind.x > 0.5) {
              float t = uTime * (1.6 + kind.y);
              place +=
                vec3(
                  sin(t * 1.7 + own) + 0.5 * sin(t * 4.3),
                  0.5 * sin(t * 2.9 + own),
                  cos(t * 1.3 + own) + 0.5 * cos(t * 5.1)
                ) *
                0.3;
              size = 0.045;

              // The wings flash while they beat.
              shine = 0.85 * (0.55 + 0.45 * sin(uTime * 37.0 + own * 5.0));
            }

            place.xz = uEye + mod(place.xz - uEye, ${(HALF * 2).toFixed(1)}) - ${HALF.toFixed(1)};
            Sight s = sightAt(place, 0.0);

            // Higher than the flashlight, a speck would seem to float beside the cone.
            vLight =
              BEAM_COLOR *
              s.beam *
              shine *
              (1.0 - smoothstep(uHand.y - 0.15, uHand.y + 0.1, place.y));
          } else {
            float t = uTime * (1.4 + kind.y * 1.3) + own;

            float far = 0.25 + 0.3 * abs(sin(t * 0.37 + own)) + 0.1 * sin(t * 5.3);
            place =
              uLamp.xyz + vec3(sin(t * 1.9) * far, 0.22 * sin(t * 2.7 + own), cos(t * 1.6) * far);
            size = 0.05;
            vLight = LAMP_COLOR * uLamp.w * 0.55 * (0.5 + 0.5 * sin(uTime * 29.0 + own * 7.0));
          }

          vec4 seen = viewMatrix * vec4(place, 1.0);
          gl_Position = projectionMatrix * seen;
          float wanted = size * uPixels / -seen.z;

          // Smaller than two pixels it would flicker, so it gets fainter instead.
          gl_PointSize = max(wanted, 2.0);
          vLight *= min(1.0, wanted * wanted / 4.0 + 0.25);
          if (vLight.r < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }`,

      fragmentShader: `
        varying vec3 vLight;

        void main() {
          gl_FragColor = vec4(
            vLight * (1.0 - smoothstep(0.55, 1.1, length(gl_PointCoord - 0.5) * 2.0)),
            1.0
          );
        }`,
    });

    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 39;
  }

  resize(pixelsPerMetre: number): void {
    this.pixels.value = pixelsPerMetre;
  }
}
