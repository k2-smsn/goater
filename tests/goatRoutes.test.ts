import { expect, it } from 'vitest';
import { Simulation } from '../src/sim/simulation.ts';
import { idleInput } from '../src/sim/types.ts';
import { parkMonster } from './scene.ts';

it('a goat that is kept awake always gets home', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const sim = new Simulation(seed, 1 + (seed % 7));
    parkMonster(sim);
    for (const herd of sim.herds) herd.awake = true;
    while (sim.time < 240 && !sim.goats.every((goat) => goat.home)) {
      for (const herd of sim.herds) herd.bar = 1;
      sim.step(idleInput());
      sim.events.length = 0;
    }
    expect(sim.goats.every((goat) => goat.home), `seed ${seed}`).toBe(true);
  }
});
