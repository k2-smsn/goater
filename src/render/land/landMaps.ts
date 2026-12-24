// THE MAPS OF THE NIGHT
// The terrain map and the wear map of the field that is being played, and how large it is. The
// ground and the grass read them. The uniforms stay the same ones every night, so a new field needs
// no new materials.

import type * as THREE from 'three';
import type { Field } from '../../sim/field.ts';
import type { Base } from '../../sim/layout/base.ts';
import type { NoiseTiles } from './noiseTiles.ts';
import { createTerrainMap } from './terrainMap.ts';
import { createWearMap } from './wearMap.ts';

export interface LandUniforms {
  [name: string]: THREE.IUniform;

  uTerrain: THREE.IUniform<THREE.Texture | null>;
  uWear: THREE.IUniform<THREE.Texture | null>;
  uSize: THREE.IUniform<number>;
}

export class LandMaps {
  readonly uniforms: LandUniforms = {
    uTerrain: { value: null },
    uWear: { value: null },
    uSize: { value: 1 },
  };

  private readonly noise: NoiseTiles;

  constructor(noise: NoiseTiles) {
    this.noise = noise;
  }

  load(field: Field, base: Base): void {
    const { uTerrain, uWear, uSize } = this.uniforms;
    uTerrain.value?.dispose();
    uWear.value?.dispose();
    uTerrain.value = createTerrainMap(field, base, this.noise);
    uWear.value = createWearMap(field, base, this.noise);
    uSize.value = field.size;
  }
}
