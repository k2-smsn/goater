// ROCKS AND TREES
// Scatters them over the field, with room to walk between them.

import { CONFIG } from '../../config.ts';
import { EDGE, type Field } from '../field.ts';
import { distance } from '../maths.ts';
import type { Rng } from '../rng.ts';
import type { Base } from './base.ts';

export function scatterObstacles(field: Field, base: Base, rng: Rng): void {
  const area = field.size * field.size;
  const rocks = Math.round((area / 1000) * CONFIG.layout.rocksPer1000);
  const trees = Math.round((area / 1000) * CONFIG.layout.treesPer1000);

  for (let i = 0; i < rocks + trees; i++) {
    const kind = i < rocks ? 'rock' : 'tree';
    const scale = kind === 'rock' ? 0.55 + rng.next() * rng.next() * 1.3 : rng.range(0.8, 1.3);
    const r = kind === 'rock' ? scale * 0.95 : scale * 0.34;

    // These match the models, which are drawn at the same scale.
    const height = scale * (kind === 'rock' ? 1.1 : 3);
    const x = rng.range(EDGE + r + 1, field.size - EDGE - r - 1);
    const z = rng.range(EDGE + r + 1, field.size - EDGE - r - 1);
    const turn = rng.range(0, Math.PI * 2);

    // The space round the base stays open, and obstacles keep a walkable gap between them.
    if (distance(x, z, base.x, base.z) < 16) continue;
    if (field.obstacles.some((o) => distance(o.x, o.z, x, z) < o.r + r + 1.8)) continue;

    field.addObstacle({ kind, x, z, r, height, blocksSight: true, turn, scale });
  }
}
