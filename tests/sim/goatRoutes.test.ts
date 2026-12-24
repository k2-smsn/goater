import { expect, it } from 'vitest';
import { CONFIG } from '../../src/config.ts';
import { distance } from '../../src/sim/maths.ts';
import { Simulation } from '../../src/sim/simulation.ts';
import { idleInput } from '../../src/sim/types.ts';
import { parkMonster } from '../scene.ts';

const REACH = CONFIG.base.goatLight - 0.1;

// Places all around the edge of the light of the lantern where a goat can stand.
function placesAtTheEdge({ field, layout }: Simulation): { x: number; z: number }[] {
  const { base, home } = layout;
  const places = Array.from({ length: 24 }, (_, i) => {
    const turn = (i / 24) * Math.PI * 2;
    return { x: base.x + Math.sin(turn) * REACH, z: base.z + Math.cos(turn) * REACH };
  });

  return places.filter(
    ({ x, z }) => !field.isBlocked(x, z, CONFIG.goat.radius) && Number.isFinite(home.costAt(x, z)),
  );
}

it('an awake goat gets into the barn by itself from everywhere in the light of the lantern', () => {
  for (let seed = 1; seed <= 24; seed++) {
    const sim = new Simulation(seed, 1 + (seed % 7));
    parkMonster(sim);

    // With the shepherd at home as well, the first goat to arrive would end the night.
    sim.player.z = sim.field.size - 5;

    const goat = sim.goats[0]!;
    const herd = sim.herds[0]!;
    const places = placesAtTheEdge(sim);

    expect(places.length).toBeGreaterThan(8);
    for (const { x, z } of places) {
      Object.assign(goat, { x, z, prevX: x, prevZ: z, home: false, homing: false });
      Object.assign(herd, { awake: true, bar: 1, state: 'walking' });

      for (let i = 0; i < 40 * 60 && !goat.home; i++) {
        sim.step(idleInput());
        sim.events.length = 0;
      }

      const left = distance(goat.x, goat.z, sim.layout.base.pen.x, sim.layout.base.pen.z);
      expect(
        goat.home,
        `seed ${seed} from ${x.toFixed(1)}, ${z.toFixed(1)}, ${left.toFixed(1)} m away`,
      ).toBe(true);
    }
  }
});
