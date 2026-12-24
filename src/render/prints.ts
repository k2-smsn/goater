// PRINTS IN THE MUD
// Boot, hoof and hand prints. The hoofprints that lead to a goat are there from the start. New ones are added as
// anything walks through mud. The shapes are worked out in the shader, so all prints are two draw calls.

import * as THREE from 'three';
import type { Layout } from '../sim/layout.ts';
import { HOOF, type Tracks } from '../sim/tracks.ts';
import type { SharedUniforms } from './materials.ts';
import { FINISH_GLSL, NIGHT_GLSL } from './nightShader.ts';

class PrintBatch {
  readonly mesh: THREE.Mesh;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly prints: THREE.InstancedBufferAttribute;

  constructor(capacity: number, material: THREE.Material) {
    const quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.prints = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, capacity) * 4), 4);
    this.geometry.index = quad.index;
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    this.geometry.setAttribute('print', this.prints);
    this.geometry.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 12;
  }

  set(i: number, x: number, z: number, heading: number, kind: number): void {
    this.prints.setXYZW(i, x, z, heading, kind);
  }

  show(count: number): void {
    this.geometry.instanceCount = count;
    this.mesh.visible = count > 0;
    this.prints.needsUpdate = true;
  }
}

export class Prints {
  readonly group = new THREE.Group();
  private readonly fresh: PrintBatch;
  private shown = -1;

  constructor(layout: Layout, tracks: Tracks, terrain: THREE.IUniform, shared: SharedUniforms) {
    const material = createMaterial(terrain, layout.field.size, shared);
    const old = new PrintBatch(layout.hoofprints.length, material);
    layout.hoofprints.forEach((print, i) => old.set(i, print.x, print.z, print.heading, HOOF));
    old.show(layout.hoofprints.length);
    this.fresh = new PrintBatch(tracks.capacity, material);
    this.group.add(old.mesh, this.fresh.mesh);
  }

  update(tracks: Tracks): void {
    if (tracks.version === this.shown) return;
    this.shown = tracks.version;
    for (let i = 0; i < tracks.count; i++) {
      this.fresh.set(i, tracks.x[i]!, tracks.z[i]!, tracks.heading[i]!, tracks.kind[i]!);
    }
    this.fresh.show(tracks.count);
  }
}

function createMaterial(terrain: THREE.IUniform, size: number, shared: SharedUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared.night, uFrameSeed: shared.uFrameSeed, uTerrain: terrain, uSize: { value: size } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec4 print;
      varying vec2 vAt;
      varying vec3 vPlace;
      varying float vKind;
      void main() {
        float size = print.w > 1.5 ? 0.5 : (print.w > 0.5 ? 0.34 : 0.46);
        float s = sin(print.z);
        float c = cos(print.z);
        vec2 at = position.xz * size;
        vAt = vec2(position.x, position.z) * 2.0;
        vKind = print.w;
        vPlace = vec3(print.x + at.x * c + at.y * s, 0.02, print.y - at.x * s + at.y * c);
        gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
      }`,
    fragmentShader: `
      ${NIGHT_GLSL}
      ${FINISH_GLSL}
      varying vec2 vAt;
      varying vec3 vPlace;
      varying float vKind;
      uniform sampler2D uTerrain;
      uniform float uSize;

      float oval(vec2 p, vec2 centre, vec2 size) {
        return length((p - centre) / size) - 1.0;
      }

      // Below zero inside the print. The front of a print points along positive y.
      float shapeOf(vec2 p) {
        if (vKind < 0.5) return min(oval(p, vec2(0.0, 0.25), vec2(0.3, 0.5)), oval(p, vec2(0.0, -0.55), vec2(0.24, 0.26)));
        if (vKind < 1.5) {
          vec2 half_ = vec2(abs(p.x), p.y);
          return oval(half_, vec2(0.27 - p.y * 0.08, 0.0), vec2(0.22, 0.72));
        }
        float hand = oval(p, vec2(0.0, -0.25), vec2(0.3, 0.34));
        for (int i = 0; i < 4; i++) {
          float side = (float(i) - 1.5) * 0.24;
          hand = min(hand, oval(p, vec2(side * 1.25, 0.42 - abs(side) * 0.35), vec2(0.075, 0.42)));
        }
        return min(hand, oval(p, vec2(0.5, -0.1), vec2(0.26, 0.09)));
      }

      void main() {
        float shape = shapeOf(vAt);
        float inside = 1.0 - smoothstep(-0.12, 0.08, shape);
        float rim = smoothstep(0.02, 0.14, shape) * (1.0 - smoothstep(0.16, 0.42, shape));
        // The drawn edge of a mud patch is uneven, so prints fade out where the mud does.
        float mud = smoothstep(0.3, 0.6, texture2D(uTerrain, vPlace.xz / uSize).g);
        if ((inside + rim) * mud < 0.02) discard;
        Sight s = sightAt(vPlace, 0.0);
        // They are too faint for the moonlight. The shepherd only reads them in the flashlight or right at the feet.
        float read = max(max(smoothstep(0.02, 0.15, s.beam), 1.0 - smoothstep(1.1, 2.0, s.gap)), uReveal);
        if (read <= 0.0) discard;
        // The sunk part is dark, and the edge that was pushed up catches the light.
        vec3 raised = nightShade(vec3(0.25, 0.2, 0.15), vec3(0.0, 1.0, 0.0), vPlace, 1.0, s, vec2(1.0, 0.0));
        vec3 color = mix(raised, vec3(0.004, 0.005, 0.007), inside);
        gl_FragColor = vec4(finish(color).rgb, max(inside * 0.78, rim * 0.5) * mud * read);
      }`,
  });
}
