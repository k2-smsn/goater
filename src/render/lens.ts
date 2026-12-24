// THE EDGE OF THE PICTURE
// Darkens the corners, closes in when the monster is near or the shepherd hides, and shows a warm
// glow at the edge of the screen in the direction of home. A faint red one shows where a hunting
// monster comes from. It is one layer over the finished picture, not a second drawing pass.

import * as THREE from 'three';
import { monsterDread } from '../sim/dread.ts';
import { approach, lerp, smoothstep } from '../sim/maths.ts';
import type { MonsterState } from '../sim/monster.ts';
import type { Moment } from './surroundings.ts';

// How strong the red warning is, from 0 to 1. It only shows while the monster is on its way to the
// shepherd. A mimic or a monster that has lost the trail must not be given away.
export function warningLevel(state: MonsterState, away: number): number {
  if (state !== 'chase' && state !== 'stare' && state !== 'investigate') return 0;
  return (state === 'chase' ? 1 : 0.7) * lerp(1, 0.5, smoothstep(6, 34, away));
}

export class Lens {
  readonly mesh: THREE.Mesh;
  readonly uniforms = {
    uDread: { value: 0 },
    uHidden: { value: 0 },
    uCaught: { value: 0 },
    uPulse: { value: 0 },
    uAspect: { value: 1 },

    // The direction of home on the screen, and how strong the glow is.
    uHome: { value: new THREE.Vector3(0, 1, 0) },

    // The same for the monster.
    uThreat: { value: new THREE.Vector3(0, 1, 0) },
  };

  constructor() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
    );

    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,

      vertexShader: `
        varying vec2 vAt;

        void main() {
          vAt = position.xy;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }`,

      fragmentShader: `
        uniform float uDread;
        uniform float uHidden;
        uniform float uCaught;
        uniform float uPulse;
        uniform float uAspect;
        uniform vec3 uHome;
        uniform vec3 uThreat;
        varying vec2 vAt;

        void main() {
          float edge = length(vAt * vec2(0.86, 0.92));
          float closing = uDread * (0.22 + 0.1 * uPulse) + uHidden * 0.16;
          float dark =
            smoothstep(0.62 - closing, 1.5 - closing * 1.5, edge) * (0.82 + closing * 0.5);
          dark = max(min(dark, 0.97), uCaught);

          vec2 way = normalize(vAt * vec2(uAspect, 1.0) + 0.0001);
          float towards = pow(max(dot(way, uHome.xy), 0.0), 9.0);
          float rim = smoothstep(0.72, 1.08, max(abs(vAt.x), abs(vAt.y)));
          vec3 glow = vec3(1.0, 0.5, 0.18) * towards * rim * uHome.z * (1.0 - uCaught);

          // The warning is wider than the glow of home and beats like a heart, so the two are not
          // mixed up.
          float danger =
            pow(max(dot(way, uThreat.xy), 0.0), 7.0) *
            smoothstep(0.7, 1.12, max(abs(vAt.x), abs(vAt.y)));
          glow +=
            vec3(0.27, 0.014, 0.018) *
            danger *
            uThreat.z *
            (0.65 + 0.35 * uPulse) *
            (1.0 - uCaught);

          gl_FragColor = vec4(glow + vec3(0.018, 0.0, 0.002) * uDread * dark, dark);
        }`,
    });

    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 100;
  }

  reset(): void {
    this.uniforms.uCaught.value = 0;
    this.uniforms.uThreat.value.z = 0;
  }

  get dread(): number {
    return this.uniforms.uDread.value;
  }

  // Focus is the place in the middle of the picture.
  update({ sim, dt, time, onlooker, mauling }: Moment, focus: { x: number; z: number }): void {
    const { uDread, uHidden, uHome, uThreat, uCaught, uPulse } = this.uniforms;
    const playing = sim.status === 'playing';
    const toMonsterX = sim.monster.x - onlooker.shepherd.x;
    const toMonsterZ = sim.monster.z - onlooker.shepherd.z;
    const away = Math.hypot(toMonsterX, toMonsterZ);
    const warning = playing ? warningLevel(sim.monster.state, away) : 0;

    uThreat.value.set(
      toMonsterX / Math.max(away, 0.01),
      -toMonsterZ / Math.max(away, 0.01),
      approach(uThreat.value.z, warning, dt * 1.4),
    );

    uDread.value = approach(uDread.value, playing ? monsterDread(sim, away) : 0, dt * 0.9);
    uHidden.value = approach(uHidden.value, sim.player.hidden ? 1 : 0, dt * 2.5);
    uCaught.value = mauling === null ? approach(uCaught.value, 0, dt * 9) : mauling.dark * 0.95;
    uPulse.value = Math.sin(time * 6.5) ** 2;

    // The base is far away on most of the field, so its light is hinted at from the edge of the
    // screen.
    const { base } = sim.layout;
    const dx = base.x - focus.x;
    const dz = base.z - focus.z;
    const gap = Math.hypot(dx, dz);

    uHome.value.set(
      dx / gap,
      -dz / gap,
      smoothstep(13, 22, gap) * lerp(0.3, 0.13, smoothstep(30, 110, gap)),
    );
  }
}
