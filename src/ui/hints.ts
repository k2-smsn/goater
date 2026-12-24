// HINTS
// Short lines that teach the game while it is played. Each one appears once, when it first becomes useful, and again
// when the first night is started from the title.

import { distance } from '../sim/maths.ts';
import { shepherdSees } from '../sim/sight.ts';
import type { Simulation } from '../sim/simulation.ts';

export interface Hint {
  id: string;
  text: string;
  touchText?: string;
  // Urgent hints replace a calm one that is still on the screen.
  urgent?: boolean;
  when: (sim: Simulation) => boolean;
}

const nearestGoat = (sim: Simulation) =>
  Math.min(...sim.goats.filter((goat) => !goat.home).map((goat) => distance(goat.x, goat.z, sim.player.x, sim.player.z)));

// The order matters. When several hints are useful at once, the first one is shown.
export const HINTS: readonly Hint[] = [
  {
    id: 'lose',
    text: 'It goes after your light. Turn it off and run another way.',
    urgent: true,
    when: (sim) => sim.monster.isAfterPlayer && sim.player.lightOn,
  },
  {
    id: 'hide',
    text: 'It is coming. Go dark and crouch in the tall grass with Space or C.',
    touchText: 'It is coming. Go dark and crouch in the tall grass.',
    urgent: true,
    when: (sim) => sim.monster.state === 'investigate' || sim.monster.state === 'chase',
  },
  {
    id: 'unnoticed',
    text: 'That is not a goat, and it has not noticed you. Keep your light off it and stay away.',
    urgent: true,
    when: (sim) => sim.monster.state === 'wander' && shepherdSees(sim, sim.monster.x, sim.monster.z),
  },
  {
    id: 'still',
    text: 'It cannot see you here. Stay still until it leaves.',
    urgent: true,
    when: (sim) => sim.player.hidden && sim.monster.state !== 'wander',
  },
  {
    id: 'move',
    text: 'Walk with W A S D and look with the mouse. A goat is standing still somewhere out there. Listen for its bleat.',
    touchText: 'Walk with your left thumb and look with your right. A goat is standing still out there. Listen for its bleat.',
    when: (sim) => sim.time > 1.5,
  },
  {
    id: 'light',
    text: 'Click or press F for the flashlight. Its light is what wakes the goat.',
    touchText: 'Tap the lamp for the flashlight. Its light is what wakes the goat.',
    when: (sim) => sim.time > 12 && !sim.player.lightOn && sim.monster.state === 'wander',
  },
  {
    id: 'wake',
    text: 'Keep the light on the goat until its bar is full.',
    when: (sim) => sim.herds.some((herd) => herd.state === 'waking') || nearestGoat(sim) < 9,
  },
  {
    id: 'lead',
    text: 'It follows the middle of your light. Lead it home to the barn.',
    when: (sim) => sim.herds.some((herd) => herd.state === 'walking'),
  },
  {
    id: 'again',
    text: 'Without light it stands still and soon freezes. Light it again.',
    when: (sim) => sim.monster.state === 'wander' && sim.herds.some((herd) => herd.state === 'lost' && herd.bar < 0.4),
  },
  {
    id: 'run',
    text: 'Hold Shift to run. Running is loud, and so is mud.',
    touchText: 'Push the left stick further to run. Running is loud, and so is mud.',
    when: (sim) => sim.time > 32 && sim.monster.state === 'wander',
  },
  {
    id: 'gather',
    text: 'Lead it to another goat and wake that one too. Then they stay together.',
    when: (sim) => sim.herds.some((herd) => herd.state === 'walking') && sim.herds.filter((herd) => herd.state !== 'home').length > 1,
  },
  {
    id: 'whistle',
    text: 'Hold E to whistle. A lit goat then comes to you.',
    touchText: 'Hold the whistle. A lit goat then comes to you.',
    when: (sim) => sim.rules.goats > 1 && sim.herds.some((herd) => herd.state === 'walking'),
  },
  {
    id: 'battery',
    text: 'The flashlight is running low. It charges in the light of the barn.',
    when: (sim) => sim.rules.battery && sim.player.battery < 0.35,
  },
];

export function nextHint(sim: Simulation, shown: readonly string[]): Hint | null {
  if (sim.status !== 'playing') return null;
  return HINTS.find((hint) => !shown.includes(hint.id) && hint.when(sim)) ?? null;
}

// One line at the start of each night says what is new.
export function nightIntro(night: number, goats: number): string {
  const lines = [
    'One goat did not come home.',
    'The field is bigger tonight.',
    'Two goats are out. Once they meet, they stay together.',
    'Not everything with horns is a goat.',
    'The flashlight will not last. It charges at the barn.',
  ];
  return lines[night - 1] ?? `${goats} goats are out, and it knows this field by now.`;
}
