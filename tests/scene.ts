// A SMALL HAND MADE FIELD FOR TESTS
// Everything is open short grass unless a test places something, so each rule can be checked on its own.

import { CONFIG } from '../src/config.ts';
import { Field, type Terrain } from '../src/sim/field.ts';
import { HomeMap } from '../src/sim/homeMap.ts';
import type { Layout, Spot } from '../src/sim/layout.ts';
import { nightRules } from '../src/sim/nights.ts';
import { Simulation } from '../src/sim/simulation.ts';
import { idleInput, type GameEvent, type Input } from '../src/sim/types.ts';

export interface Patch {
  x: number;
  z: number;
  radius: number;
  terrain: Terrain;
}

export interface SceneOptions {
  night?: number;
  player?: Spot;
  goats?: Spot[];
  monster?: Spot;
  patches?: Patch[];
  rocks?: (Spot & { r: number; height?: number })[];
}

export const HEADING_SOUTH = 0;
export const HEADING_EAST = Math.PI / 2;

export function scene(options: SceneOptions = {}): Simulation {
  const size = 100;
  const field = new Field(size);
  for (const patch of options.patches ?? []) paint(field, patch);
  for (const { x, z, r, height = 2 } of options.rocks ?? []) {
    field.addObstacle({ kind: 'rock', x, z, r, height, blocksSight: true, turn: 0, scale: 1 });
  }
  const base = {
    x: 50,
    z: 11,
    hut: { x: 45, z: 7.4, width: 5.4, depth: 4 },
    pen: { x: 54.6, z: 8.4, halfWidth: 4.2, halfDepth: 3.5, gate: 3.4 },
    lantern: { x: 48.5, z: 10.4 },
  };
  const layout: Layout = {
    seed: 1,
    rules: { ...nightRules(options.night ?? 1), calm: 1, quietStart: 0 },
    attempts: 1,
    field,
    home: new HomeMap(field, base.pen.x, base.pen.z),
    base,
    player: options.player ?? { x: 50, z: 50 },
    goats: options.goats ?? [{ x: 50, z: 90 }],
    monster: options.monster ?? { x: 4, z: 96 },
    hoofprints: [],
  };
  return new Simulation(1, options.night ?? 1, layout);
}

function paint(field: Field, patch: Patch): void {
  for (let z = 0; z < field.size; z++) {
    for (let x = 0; x < field.size; x++) {
      if (Math.hypot(x + 0.5 - patch.x, z + 0.5 - patch.z) <= patch.radius) {
        field.terrain[z * field.size + x] = patch.terrain;
      }
    }
  }
}

// Plays for some seconds with the same input and returns everything that happened.
export function run(sim: Simulation, seconds: number, input: Partial<Input> = {}): GameEvent[] {
  const seen: GameEvent[] = [];
  const steps = Math.round(seconds / CONFIG.time.step);
  const full = { ...idleInput(), aim: sim.player.facing, ...input };
  for (let i = 0; i < steps; i++) {
    sim.step(full);
    full.toggleLight = false;
    seen.push(...sim.events);
    sim.events.length = 0;
  }
  return seen;
}

// Keeps the monster far away and calm, for tests about goats.
export function parkMonster(sim: Simulation): void {
  sim.monster.think = () => {};
  sim.monster.move = () => {};
}

export function kinds(events: GameEvent[]): string[] {
  return events.map((event) => event.kind);
}
