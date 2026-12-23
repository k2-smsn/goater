import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config.ts';
import { Simulation } from '../src/sim/simulation.ts';
import { Bot, CAREFUL, RECKLESS, type BotSkill } from '../tools/bot.ts';

function play(seed: number, night: number, skill: BotSkill): Simulation {
  const sim = new Simulation(seed, night);
  const bot = new Bot(skill);
  while (sim.status === 'playing' && sim.time < 1200) {
    sim.step(bot.decide(sim, CONFIG.time.step));
    sim.events.length = 0;
  }
  return sim;
}

describe('whole nights', () => {
  it('can be won by careful play and lost by careless play', () => {
    const careful = Array.from({ length: 24 }, (_, i) => play(500 + i, 1, CAREFUL).status);
    const reckless = Array.from({ length: 24 }, (_, i) => play(500 + i, 1, RECKLESS).status);
    expect(careful.filter((status) => status === 'won').length).toBeGreaterThan(12);
    expect(reckless.filter((status) => status === 'caught').length).toBeGreaterThan(18);
  });

  it('play out the same way for the same seed', () => {
    const a = play(42, 1, CAREFUL);
    const b = play(42, 1, CAREFUL);
    expect([a.time, a.status, a.player.x]).toEqual([b.time, b.status, b.player.x]);
  });
});
