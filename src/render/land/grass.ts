// GRASS
// Blades are drawn in square chunks around the camera. Every chunk uses the same blade pattern, and
// the terrain map decides in the shader how tall each blade is, so a new night needs no new
// geometry. Lighting is worked out per blade corner instead of per pixel, because there are far
// fewer corners than pixels.

import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import { type Field, TALL } from '../../sim/field.ts';
import { Rng } from '../../sim/rng.ts';
import type { SharedUniforms } from '../light/materials.ts';
import { FINISH_GLSL, NIGHT_GLSL } from '../light/nightShader.ts';
import type { LandUniforms } from './landMaps.ts';
import { TRAIL_SIZE } from './trailMap.ts';

const CHUNK = 8;

// Beyond this distance from the middle of the screen, chunks use fewer and simpler blades.
const DETAIL_RADIUS = 12.5;
const DETAIL_CHUNK = DETAIL_RADIUS + CHUNK * 0.71;
const FAR_SHARE = 0.55;

// The share of the light that reaches the roots. Tall grass keeps most of it out, and the ground
// below it gets as little.
const AT_ROOTS_TALL = 0.3;
const AT_ROOTS_SHORT = 0.9;

// The tallest blade there is, in metres, with some room for the wind.
const TALLEST = 2;
const POOL = 64;

// Short grass grows in tufts of this many blades.
const TUFT = 4;

export interface GrassQuality {
  tallPerMetre: number;
  shortPerMetre: number;
}

type Kind = 'tall' | 'short';

// Animals that can be seen thin out the grass in front of them, or the tall blades would hide them.
// This is how many there can be at once, which is every goat and the monster.
const ANIMALS = CONFIG.nights.maxGoats + 1;

export class Grass {
  readonly group = new THREE.Group();

  private readonly layers: GrassLayer[];
  private readonly frustum = new THREE.Frustum();
  private readonly matrix = new THREE.Matrix4();
  private readonly box = new THREE.Box3();
  private readonly focus = { value: new THREE.Vector2() };

  // The place of each animal and how well it can be seen, from 0 to 1.
  private readonly animals = { value: Array.from({ length: ANIMALS }, () => new THREE.Vector3()) };
  private animalCount = 0;

  // Where somebody hides, and how far the grass has closed over them, from 0 to 1.
  private readonly hiding = { value: new THREE.Vector3() };
  private tallChunks = new Uint8Array(0);
  private perSide = 0;

  constructor(
    land: LandUniforms,
    trail: THREE.Texture,
    shared: SharedUniforms,
    quality: GrassQuality,
  ) {
    const uniforms = {
      ...shared.night,
      ...land,
      uFrameSeed: shared.uFrameSeed,
      uTrail: { value: trail },
      uFocus: this.focus,
      uAnimals: this.animals,
      uHiding: this.hiding,
    };

    this.layers = [
      new GrassLayer('tall', quality.tallPerMetre, uniforms),
      new GrassLayer('short', quality.shortPerMetre, uniforms),
    ];

    for (const layer of this.layers) this.group.add(new THREE.Group().add(...layer.meshes));
  }

  load(field: Field): void {
    this.perSide = Math.ceil(field.size / CHUNK);
    this.tallChunks = new Uint8Array(this.perSide * this.perSide);
    for (let cz = 0; cz < this.perSide; cz++) {
      for (let cx = 0; cx < this.perSide; cx++) {
        this.tallChunks[cz * this.perSide + cx] = hasTallGrass(field, cx * CHUNK, cz * CHUNK)
          ? 1
          : 0;
      }
    }
  }

  // Call this at the start of a frame, and then openFor once for each animal.
  closeAll(): void {
    for (const animal of this.animals.value) animal.z = 0;
    this.animalCount = 0;
  }

  openFor(x: number, z: number, seen: number): void {
    this.animals.value[this.animalCount++]?.set(x, z, seen);
  }

  closeOver(x: number, z: number, closed: number): void {
    this.hiding.value.set(x, z, closed);
  }

  // Picks the chunks the camera can see and gives each one a mesh from the pool.
  update(camera: THREE.PerspectiveCamera, focusX: number, focusZ: number): void {
    this.focus.value.set(focusX, focusZ);
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.matrix);

    for (const layer of this.layers) layer.begin();
    const middleX = Math.floor(focusX / CHUNK);
    const middleZ = Math.floor(focusZ / CHUNK);

    for (let cz = middleZ - 5; cz <= middleZ + 4; cz++) {
      for (let cx = middleX - 5; cx <= middleX + 5; cx++) this.place(cx, cz, focusX, focusZ);
    }

    for (const layer of this.layers) layer.end();
  }

  private place(cx: number, cz: number, focusX: number, focusZ: number): void {
    if (cx < 0 || cz < 0 || cx >= this.perSide || cz >= this.perSide) return;

    const x = cx * CHUNK;
    const z = cz * CHUNK;

    this.box.min.set(x - 0.5, 0, z - 0.5);
    this.box.max.set(x + CHUNK + 0.5, TALLEST, z + CHUNK + 0.5);
    if (!this.frustum.intersectsBox(this.box)) return;

    const far = Math.hypot(x + CHUNK / 2 - focusX, z + CHUNK / 2 - focusZ) > DETAIL_CHUNK;
    if (this.tallChunks[cz * this.perSide + cx] === 1) this.layers[0]!.add(x, z, far);
    this.layers[1]!.add(x, z, far);
  }
}

function hasTallGrass(field: Field, x: number, z: number): boolean {
  // The terrain map blurs and shifts patch edges by up to a metre, and lower grass grows around
  // them, so the search goes a little wider.
  for (let dz = -2; dz <= CHUNK + 1; dz++) {
    for (let dx = -2; dx <= CHUNK + 1; dx++) {
      const px = x + dx + 0.5;
      const pz = z + dz + 0.5;
      if (px < 0 || pz < 0 || px >= field.size || pz >= field.size) continue;
      if (field.terrainAt(px, pz) === TALL) return true;
    }
  }

  return false;
}

class GrassLayer {
  readonly meshes: THREE.Mesh[];

  private readonly near: THREE.InstancedBufferGeometry;
  private readonly far: THREE.InstancedBufferGeometry;
  private used = 0;

  constructor(kind: Kind, perMetre: number, uniforms: Record<string, THREE.IUniform>) {
    const count = Math.round(perMetre * CHUNK * CHUNK);
    const blades = new THREE.InstancedBufferAttribute(
      createPattern(count, kind === 'tall' ? 1 : TUFT),
      4,
    );

    this.near = bladeGeometry(kind === 'tall' ? 3 : 2, blades, count);
    this.far = bladeGeometry(1, blades, Math.round(count * FAR_SHARE));

    const material = createGrassMaterial(kind, uniforms, count);
    this.meshes = Array.from({ length: POOL }, () => {
      const mesh = new THREE.Mesh(this.near, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = 5;
      mesh.visible = false;

      return mesh;
    });
  }

  begin(): void {
    this.used = 0;
  }

  add(x: number, z: number, far: boolean): void {
    const mesh = this.meshes[this.used];
    if (mesh === undefined) return;

    this.used++;
    mesh.visible = true;
    mesh.geometry = far ? this.far : this.near;
    mesh.position.set(x, 0, z);
  }

  end(): void {
    for (let i = this.used; i < this.meshes.length; i++) this.meshes[i]!.visible = false;
  }
}

// Place in the chunk, a random number, and a rank from 0 to 1. Blades with a high rank are left out
// far away. Several blades can share one root and make a tuft.
function createPattern(count: number, tuft: number): Float32Array {
  const rng = new Rng(901);
  const data = new Float32Array(count * 4);
  let x = 0;
  let z = 0;

  for (let i = 0; i < count; i++) {
    if (i % tuft === 0) {
      x = rng.next() * CHUNK;
      z = rng.next() * CHUNK;
    }

    const apart = tuft > 1 ? 0.045 : 0;
    data[i * 4] = x + rng.range(-apart, apart);
    data[i * 4 + 1] = z + rng.range(-apart, apart);
    data[i * 4 + 2] = rng.next();
    data[i * 4 + 3] = i / count;
  }

  return data;
}

// A blade is a narrow strip that ends in a point. The x value is the side and the y value the share
// of the height.
function bladeGeometry(
  segments: number,
  blades: THREE.InstancedBufferAttribute,
  count: number,
): THREE.InstancedBufferGeometry {
  const corners: number[] = [];
  for (let i = 0; i < segments; i++) {
    const t = i / segments;
    corners.push(-1 + t * 0.35, t, 0, 1 - t * 0.35, t, 0);
  }

  corners.push(0, 1, 0);
  const faces: number[] = [];

  for (let i = 0; i < segments - 1; i++) {
    const a = i * 2;
    faces.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }

  const top = (segments - 1) * 2;
  faces.push(top, top + 1, top + 2);

  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(corners), 3));
  geometry.setAttribute('blade', blades);
  geometry.setIndex(faces);
  geometry.instanceCount = count;

  return geometry;
}

function createGrassMaterial(
  kind: Kind,
  uniforms: Record<string, THREE.IUniform>,
  count: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    defines:
      kind === 'tall'
        ? { TALL_GRASS: 1, ROOTS: AT_ROOTS_TALL, LEANS: '0.24' }
        : { ROOTS: AT_ROOTS_SHORT, LEANS: '0.62', TUFTS: Math.round(count / TUFT) },

    vertexShader: `
      ${NIGHT_GLSL}

      attribute vec4 blade;
      uniform sampler2D uTerrain;
      uniform sampler2D uTrail;
      uniform sampler2D uWear;
      uniform float uSize;
      uniform vec2 uFocus;
      uniform vec3 uAnimals[${ANIMALS}];
      uniform vec3 uHiding;
      uniform float uGust;
      varying vec3 vColor;

      void main() {
        vec2 root = blade.xy + vec2(modelMatrix[3].x, modelMatrix[3].z);
        vec4 land = textureLod(uTerrain, root / uSize, 0.0);
        float random = blade.z;
        float other = fract(random * 57.31 + blade.w * 13.7);

        #ifdef TALL_GRASS
          float grown = smoothstep(0.12, 0.6, land.r);

          // Towards the edge of a patch there are fewer blades, not only lower ones.
          float height =
            grown *
            mix(1.3, 1.75, other) *
            (0.94 + 0.12 * land.a) *
            step(fract(random * 91.7), grown * 1.3 + 0.12);
          float width = 0.06;

          // Most blades that stand between the camera and an animal in view are low, so it can be
          // found.
          float inFront = 0.0;

          for (int i = 0; i < ${ANIMALS}; i++) {
            if (uAnimals[i].z <= 0.0) continue;

            vec2 from = root - uAnimals[i].xy;
            vec2 toCamera = normalize(cameraPosition.xz - uAnimals[i].xy);
            float near = dot(from, toCamera);
            float side = abs(from.x * toCamera.y - from.y * toCamera.x);

            inFront = max(
              inFront,
              uAnimals[i].z *
              smoothstep(-0.5, 0.0, near) *
              (1.0 - smoothstep(1.1, 1.9, near)) *
              (1.0 - smoothstep(0.6, 1.0, side))
            );
          }

          height *= 1.0 - 0.66 * inFront * step(fract(random * 37.3), 0.8);
        #else
          float grown = (1.0 - smoothstep(0.25, 0.6, land.g)) * (1.0 - 0.8 * land.r);

          // All blades of a tuft are about as tall, and hardly any grow where the soil is bare.
          float tuft = fract(floor(blade.w * float(TUFTS)) * 0.618);
          grown *=
            1.0 -
            0.9 * smoothstep(0.25, 0.55, textureLod(uWear, root / uSize, 0.0).r + tuft * 0.2 - 0.1);
          float height = min(
            0.5,
            grown * mix(0.23, 0.52, tuft * tuft) * mix(0.65, 1.15, other) * (0.75 + 0.5 * land.a)
          );
          float width = 0.03;
        #endif

        // Extra blades shrink away before their chunk changes to the simpler kind, so nothing pops.
        float fromFocus = distance(root, uFocus);
        float thinning = smoothstep(
          ${(DETAIL_RADIUS - 4).toFixed(1)},
          ${DETAIL_RADIUS.toFixed(1)},
          fromFocus
        );
        height *= 1.0 - thinning * step(${FAR_SHARE.toFixed(2)}, blade.w);
        width *= 1.0 + thinning * 0.6;

        // The outermost chunks reach past the wall, where no grass grows.
        if (height < 0.03 || max(root.x, root.y) > uSize) {
          vColor = vec3(0.0);
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }

        float t = position.y;
        Sight s = sightAt(vec3(root.x, height * t, root.y), 0.25);

        // Waves roll over the field and grow with the wind that is heard. Grass that is not being
        // watched moves much less.
        vec2 gustAt = root * 0.017 - vec2(uTime * 0.045, uTime * 0.03);
        float wave = textureLod(uNoise, gustAt, 0.0).r;
        float flutter = sin(uTime * (1.7 + random) + random * 40.0 + root.x * 0.6);
        float calm = mix(0.25, 1.0, s.vision);
        vec2 lean =
          vec2(0.8, 0.5) *
          (
            (wave - 0.35) * mix(0.45, 1.2, uGust) + uGust * 0.16 + flutter * mix(0.045, 0.11, uGust)
          ) *
          calm;

        float yaw = random * TURN;
        lean += vec2(sin(yaw * 3.0), cos(yaw * 3.0)) * LEANS;

        vec2 pushed =
          (textureLod(uTrail, root / ${TRAIL_SIZE.toFixed(1)}, 0.0).rg * 255.0 - 128.0) / 127.0;
        float inTrail =
          1.0 - smoothstep(14.0, 15.5, max(abs(root.x - uEye.x), abs(root.y - uEye.y)));
        pushed *= inTrail;

        float press = min(1.0, length(pushed));
        lean = mix(lean, pushed * 1.45, min(1.0, press * 1.6));

        #ifdef TALL_GRASS
          // Many of the blades around somebody who hides lean over them, each towards a place of
          // its own.
          vec2 toHiding =
            uHiding.xy + (vec2(fract(random * 17.3), fract(random * 71.9)) - 0.5) * 1.1 - root;
          float over = uHiding.z * (1.0 - smoothstep(0.8, 1.4, length(toHiding)));
          lean = mix(
            lean,
            normalize(toHiding) * mix(0.1, 0.6, other),
            over * 0.8 * step(fract(random * 23.9), 0.7)
          );
          width *= 1.0 + 0.35 * over;
        #endif

        float amount = length(lean);
        vec2 way = lean / max(amount, 0.001);
        float bend = min(amount, 1.4) * t;

        vec3 place = vec3(root.x, height * t * cos(bend), root.y);
        place.xz += way * height * t * sin(bend);

        vec2 across = vec2(cos(yaw), sin(yaw));
        across = normalize(mix(across, vec2(1.0, 0.0), 0.45));
        place.xz += across * position.x * width;

        #ifdef TALL_GRASS
          vec3 low = vec3(0.045, 0.06, 0.03);
          vec3 high = mix(
            vec3(0.23, 0.27, 0.12),
            vec3(0.42, 0.37, 0.19),
            other * 0.65 + land.a * 0.25
          );
          vec3 albedo = mix(low, high, t * t * 0.8 + t * 0.2);
        #else
          vec3 low = vec3(0.09, 0.115, 0.055);
          vec3 high = mix(
            vec3(0.2, 0.25, 0.115),
            vec3(0.32, 0.31, 0.17),
            random * 0.6 + land.a * 0.3
          );
          vec3 albedo = mix(low, high, t);
        #endif

        vec3 normal = normalize(
          vec3(way.x * sin(bend) + across.y * 0.35, 0.75, way.y * sin(bend) - across.x * 0.35)
        );

        // Mist over grass that is out of sight would hardly show, so it is left out there.
        float mist = s.vision > 0.0 ? mistAt(place) : 0.0;

        // Blades stand in the shade of each other, so all light gets weaker on the way down to the
        // roots.
        float deep = mix(1.0, mix(ROOTS, 1.0, smoothstep(0.0, 0.85, t)), grown);
        s.beam *= mix(1.0, deep, 0.7);

        vColor = nightShade(
          albedo * mix(1.0, deep, 0.5),
          normal,
          place,
          land.b * deep,
          s,
          vec2(cloudAt(root), mist)
        );

        gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.0);
      }`,

    fragmentShader: `
      ${FINISH_GLSL}

      varying vec3 vColor;

      void main() {
        gl_FragColor = finish(vColor);
      }`,
  });
}
