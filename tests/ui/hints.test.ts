import { describe, expect, it } from 'vitest';
import { HINTS, nextHint, nightIntro } from '../../src/ui/hints.ts';
import { HEADING_SOUTH, parkMonster, run, scene } from '../scene.ts';

const all = HINTS.map((hint) => hint.id);
const except = (...ids: string[]) => all.filter((id) => !ids.includes(id));

describe('hints', () => {
  it('explain walking first', () => {
    const sim = scene();
    parkMonster(sim);
    run(sim, 2);

    expect(nextHint(sim, [])?.id).toBe('move');
  });

  it('put danger before everything else', () => {
    const sim = scene();
    parkMonster(sim);
    run(sim, 2);
    sim.monster.state = 'investigate';

    expect(nextHint(sim, [])?.id).toBe('hide');
  });

  it('explain the light bar when a goat is lit', () => {
    const sim = scene({ player: { x: 50, z: 50 }, goats: [{ x: 50, z: 62 }] });
    parkMonster(sim);
    run(sim, 1, { toggleLight: true, aim: HEADING_SOUTH });

    expect(nextHint(sim, except('wake', 'lead'))?.id).toBe('wake');
  });

  it('are never shown twice', () => {
    const sim = scene();
    parkMonster(sim);
    run(sim, 40);

    expect(nextHint(sim, all)).toBeNull();
  });

  it('introduce every night', () => {
    const lines = [1, 2, 3, 4, 5, 6].map((night) => nightIntro(night, 3));
    expect(new Set(lines).size).toBe(6);
    expect(lines[5]).toContain('3 goats');
  });
});
