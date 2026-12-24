// WHERE THE ANIMALS START
// Finds places for the goats and the monster. Both functions return null when the field has no room
// for them, and then another field is made.

import { CONFIG } from '../../config.ts';
import { type Field, SHORT } from '../field.ts';
import { distance } from '../maths.ts';
import type { NightRules } from '../nights.ts';
import type { Rng } from '../rng.ts';
import type { Spot } from '../types.ts';
import type { Base } from './base.ts';
import type { HomeMap } from './homeMap.ts';

export function placeGoats(
  field: Field,
  home: HomeMap,
  base: Base,
  rules: NightRules,
  rng: Rng,
): Spot[] | null {
  const goats: Spot[] = [];
  for (let tries = 0; tries < 900 && goats.length < rules.goats; tries++) {
    const x = rng.range(8, field.size - 8);
    const z = rng.range(8, field.size - 8);
    if (field.terrainAt(x, z) !== SHORT || field.isBlocked(x, z, 1.2)) continue;

    const away = distance(x, z, base.x, base.z);
    if (away < rules.goatNear || away > rules.goatFar || !Number.isFinite(home.costAt(x, z))) {
      continue;
    }
    if (goats.some((g) => distance(g.x, g.z, x, z) < CONFIG.layout.goatMinApart)) continue;

    goats.push({ x, z });
  }

  return goats.length === rules.goats ? goats : null;
}

export function placeMonster(
  field: Field,
  home: HomeMap,
  player: Spot,
  goats: Spot[],
  rng: Rng,
): Spot | null {
  const minPlayer = field.size * CONFIG.layout.monsterMinPlayer;
  for (let tries = 0; tries < 600; tries++) {
    const x = rng.range(5, field.size - 5);
    const z = rng.range(5, field.size - 5);
    if (field.isBlocked(x, z, 0.8) || !Number.isFinite(home.costAt(x, z))) continue;
    if (distance(x, z, player.x, player.z) < minPlayer) continue;
    if (goats.some((g) => distance(g.x, g.z, x, z) < CONFIG.layout.monsterMinGoat)) continue;

    return { x, z };
  }

  return null;
}
