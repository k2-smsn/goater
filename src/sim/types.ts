// SHARED GAME TYPES

import type { Terrain } from './field.ts';

// A place in the field, in metres.
export interface Spot {
  x: number;
  z: number;
}

// What the player wants to do during one step. Movement is in field directions, not screen
// directions.
export interface Input {
  moveX: number;
  moveZ: number;
  aim: number;
  run: boolean;
  crouch: boolean;
  toggleLight: boolean;
}

export function idleInput(): Input {
  return { moveX: 0, moveZ: 0, aim: 0, run: false, crouch: false, toggleLight: false };
}

export type EventKind =
  | 'step'
  | 'lift'
  | 'lightOn'
  | 'lightOff'
  | 'batteryEmpty'
  | 'bleat'
  | 'goatStep'
  | 'wake'
  | 'freeze'
  | 'bolt'
  | 'join'
  | 'goatHome'
  | 'monsterStep'
  | 'notice'
  | 'growl'
  | 'giveUp'
  | 'caught'
  | 'won';

// Something that happened in the game which sound, effects or hints may react to.
export interface GameEvent {
  kind: EventKind;
  x: number;
  z: number;
  terrain: Terrain;

  // How strong it was, from 0 to 1.
  amount: number;
}

export type Gait = 'crouch' | 'walk' | 'run';
export type Status = 'playing' | 'caught' | 'won';
