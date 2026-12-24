// THE MOMENT
// What everything in the picture has to know about the moment that is being drawn.

import type { Simulation } from '../sim/simulation.ts';
import type { Onlooker } from './bodies/eyes.ts';
import type { Mauling } from './bodies/mauling.ts';

// Seconds since the picture before, and since the first one.
export interface Clock {
  dt: number;
  time: number;
}

// Where a body is drawn, and which way it faces.
export interface Stance {
  x: number;
  z: number;
  heading: number;
}

export interface Moment extends Clock {
  sim: Simulation;

  // How far time has moved from the previous step to the current one, from 0 to 1.
  alpha: number;
  onlooker: Onlooker;

  // Only there after the monster has caught the shepherd.
  mauling: Mauling | null;
}
