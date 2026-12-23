// BALANCE REPORT
// Plays many nights without graphics and prints how they went. Run it with
// `node tools/balance.ts [night] [first seed] [count] [careful | sloppy | reckless]`.

import { CONFIG } from '../src/config.ts';
import { Simulation } from '../src/sim/simulation.ts';
import { Bot, CAREFUL, RECKLESS, SLOPPY } from './bot.ts';

const [night = '1', first = '1', count = '40', skill = 'careful'] = process.argv.slice(2);
const skills = { careful: CAREFUL, sloppy: SLOPPY, reckless: RECKLESS };
const LIMIT = 60 * 15;

interface NightResult {
  status: string;
  minutes: number;
  chases: number;
  warnings: number;
  bolts: number;
  freezes: number;
  foundAt: number;
}

function playNight(seed: number): NightResult {
  const sim = new Simulation(seed, Number(night));
  const bot = new Bot(skills[skill as keyof typeof skills]);
  const seen = { roar: 0, bolt: 0, freeze: 0 };
  let warnings = 0;
  let foundAt = 0;
  while (sim.status === 'playing' && sim.time < LIMIT) {
    sim.step(bot.decide(sim, CONFIG.time.step));
    for (const event of sim.events) {
      if (event.kind in seen) seen[event.kind as keyof typeof seen]++;
      if (event.kind === 'roar' && sim.monster.state !== 'chase') warnings++;
      if (event.kind === 'wake' && foundAt === 0) foundAt = sim.time;
    }
    sim.events.length = 0;
  }
  const status = sim.status === 'playing' ? 'timeout' : sim.status;
  return { status, minutes: sim.time / 60, chases: seen.roar - warnings, warnings, bolts: seen.bolt, freezes: seen.freeze, foundAt };
}

const results = Array.from({ length: Number(count) }, (_, i) => playNight(Number(first) + i));
const share = (status: string) => `${Math.round((results.filter((r) => r.status === status).length / results.length) * 100)}%`;
const middle = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const won = results.filter((r) => r.status === 'won');
const mean = (pick: (r: NightResult) => number) => results.reduce((sum, r) => sum + pick(r), 0) / results.length;

console.log(
  `night ${night} ${skill}: won ${share('won')}, caught ${share('caught')}, timeout ${share('timeout')}, ` +
    `median win ${middle(won.map((r) => r.minutes)).toFixed(1)} min, longest ${Math.max(0, ...won.map((r) => r.minutes)).toFixed(1)}, ` +
    `woken at ${(middle(results.map((r) => r.foundAt)) / 60).toFixed(1)} min, ` +
    `chases ${mean((r) => r.chases).toFixed(1)}, warnings ${mean((r) => r.warnings).toFixed(2)}, bolts ${mean((r) => r.bolts).toFixed(1)}, freezes ${mean((r) => r.freezes).toFixed(1)}`,
);
const stuck = results.flatMap((r, i) => (r.status === 'timeout' ? [Number(first) + i] : []));
if (stuck.length > 0) console.log(`timeouts: ${stuck.join(', ')}`);
