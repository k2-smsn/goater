// DREAD

import { smoothstep } from './maths.ts';
import type { Simulation } from './simulation.ts';

// How frightening the moment is, from 0 to 1. Away is the distance to the monster. The heartbeat, the breath and the dark edge
// of the picture all follow it.
export function monsterDread(sim: Simulation, away: number): number {
  const near = 1 - smoothstep(4, 24, away);
  const { state, warns } = sim.monster;
  if (state === 'chase' || warns) return Math.max(0.6, near);
  if (state === 'search') return near * 0.85;
  return state === 'investigate' ? near * 0.7 : near * 0.45;
}
