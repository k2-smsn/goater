// WHAT EACH NIGHT ADDS
// Every night brings one new pressure, so the player learns them one at a time.

import { CONFIG } from '../config.ts';

export interface NightRules {
  night: number;
  size: number;
  goats: number;

  // The closest and the furthest a goat may start from the base.
  goatNear: number;
  goatFar: number;
  smartMonster: boolean;
  battery: boolean;
  monsterSpeed: number;

  // How dull the senses of the monster are. 1 is normal and higher is duller.
  calm: number;

  // How long the monster keeps its distance at the start, in seconds.
  quietStart: number;
}

export function nightRules(night: number): NightRules {
  const n = CONFIG.nights;
  const beyond = Math.max(0, night - 5);
  const size = nightSize(night, beyond);

  return {
    night,
    size,
    goats: night < 3 ? 1 : Math.min(2 + Math.floor(beyond / 2), n.maxGoats),
    goatNear: night <= 1 ? n.firstGoatNear : size * CONFIG.layout.goatMinHome,
    goatFar: night <= 1 ? n.firstGoatFar : Infinity,
    smartMonster: night >= 4,
    battery: night >= 5,
    calm: night <= 1 ? n.firstNightCalm : 1,
    quietStart: night <= 1 ? n.firstQuietStart : n.quietStart,
    monsterSpeed: 1 + Math.min(Math.max(0, night - 6) * n.speedGrowth, n.maxSpeedUp),
  };
}

function nightSize(night: number, beyond: number): number {
  const n = CONFIG.nights;
  if (night <= 1) return n.firstSize;
  return Math.min(n.secondSize + beyond * n.growth, n.maxSize);
}
