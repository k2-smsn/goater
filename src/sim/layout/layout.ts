// RANDOM LAYOUTS
// Places grass, mud, rocks, trees, goats and the monster for one night. A layout comes from a seed
// and a night number. One that fails the checks is thrown away and made again from the next seed in
// line.

import { CONFIG } from '../../config.ts';
import { Field } from '../field.ts';
import { type NightRules, nightRules } from '../nights.ts';
import { mixSeed, Rng } from '../rng.ts';
import type { Spot } from '../types.ts';
import { type Base, baseOf, buildBarn } from './base.ts';
import {
  clearAround,
  fillGrassGaps,
  growMud,
  growTallGrass,
  muddyWayHome,
  openGround,
} from './growth.ts';
import { HomeMap } from './homeMap.ts';
import { checkLayout } from './layoutChecks.ts';
import { scatterObstacles } from './obstacles.ts';
import { placeGoats, placeMonster } from './starts.ts';

export interface Layout {
  seed: number;
  rules: NightRules;
  attempts: number;
  field: Field;
  home: HomeMap;
  base: Base;
  player: Spot;
  goats: Spot[];
  monster: Spot;
}

export function createLayout(seed: number, night: number): Layout {
  const rules = nightRules(night);
  let last: Layout | null = null;

  for (let attempt = 0; attempt < CONFIG.layout.maxAttempts; attempt++) {
    const layout = buildLayout(seed, rules, attempt);
    if (layout === null) continue;

    last = layout;
    if (checkLayout(layout).length === 0) return layout;
  }

  if (last !== null) return last;

  throw new Error(`No layout could be made for seed ${seed} on night ${night}`);
}

// Every step takes its luck from the same numbers, so their order decides what a seed looks like.
function buildLayout(seed: number, rules: NightRules, attempt: number): Layout | null {
  const rng = new Rng(mixSeed(mixSeed(seed, rules.night), attempt));
  const field = new Field(rules.size);
  const base = baseOf(rules.size);
  const staysOpen = openGround(base);

  buildBarn(field, base);
  scatterObstacles(field, base, rng);
  growTallGrass(field, staysOpen, rng);
  growMud(field, base, rng);

  const reachable = new HomeMap(field, base.pen.x, base.pen.z);
  const goats = placeGoats(field, reachable, base, rules, rng);
  if (goats === null) return null;

  for (const goat of goats) clearAround(field, goat);
  for (const goat of goats) muddyWayHome(field, reachable, base, goat, rng);
  fillGrassGaps(field, base, staysOpen, rng);

  const player = { x: base.x, z: base.z + 3 };
  const monster = placeMonster(field, reachable, player, goats, rng);
  if (monster === null) return null;

  // The way home is worked out again, because the ground has changed since.
  const home = new HomeMap(field, base.pen.x, base.pen.z);
  return { seed, rules, attempts: attempt + 1, field, home, base, player, goats, monster };
}
