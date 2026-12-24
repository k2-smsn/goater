// A WHOLE NIGHT IN A REAL BROWSER
// The bot plays the running game with real key presses and mouse movement. Run it with
// `node tools/playNight.ts [seed] [night] [careful | sloppy | reckless] [speed] [screenshot folder]`.
// The dev server must be running.

import { mkdirSync } from 'node:fs';
import type { Page } from 'playwright-core';
import { createLayout } from '../src/sim/layout.ts';
import { Bot, CAREFUL, RECKLESS, SLOPPY, type BotView } from './bot.ts';
import { openGame } from './browser.ts';
import type { Input } from '../src/sim/types.ts';

const [seed = '1', night = '1', skill = 'careful', speed = '1', folder = ''] = process.argv.slice(2);
const skills = { careful: CAREFUL, sloppy: SLOPPY, reckless: RECKLESS };
const LIMIT = 55_000;

interface Snapshot extends Omit<BotView, 'field' | 'layout'> {
  status: string;
  monster: BotView['monster'] & { warns: boolean };
  mouse: { x: number; y: number };
  frame: { fps: number; p95: number };
  calls: number;
}

// Runs inside the page. It also works out where the mouse has to be for the wanted direction.
function readGame(aim: number): Snapshot {
  const { sim, view, stats } = (window as unknown as { goater: any }).goater;
  const { player, monster } = sim;
  const { camera } = view.cameraRig;
  const point = view.cameraRig.focus.clone().set(player.x + Math.sin(aim) * 6, 1, player.z + Math.cos(aim) * 6).project(camera);
  return {
    time: sim.time,
    status: sim.status,
    rules: { battery: sim.rules.battery },
    player: { x: player.x, z: player.z, facing: player.facing, lightOn: player.lightOn, hidden: player.hidden, battery: player.battery },
    monster: { x: monster.x, z: monster.z, state: monster.state, speed: monster.speed, warns: monster.warns },
    herds: sim.herds.map((herd: any) => ({
      bar: herd.bar,
      awake: herd.awake,
      state: herd.state,
      goats: herd.goats.map((goat: any) => ({ x: goat.x, z: goat.z, home: goat.home })),
    })),
    mouse: { x: ((point.x + 1) / 2) * window.innerWidth, y: ((1 - point.y) / 2) * window.innerHeight },
    frame: stats.summary(),
    calls: view.renderer.info.render.calls,
  };
}

// The game needs a moment to react to the light switch. Without a pause, the bot would press it twice and be back where it
// started, for example with the light on while it hides.
const SWITCH_PAUSE = 200;
let switched = 0;

const held = new Set<string>();

async function press(page: Page, input: Input): Promise<void> {
  const wanted = new Set<string>();
  if (input.moveX > 0.38) wanted.add('KeyD');
  if (input.moveX < -0.38) wanted.add('KeyA');
  if (input.moveZ > 0.38) wanted.add('KeyS');
  if (input.moveZ < -0.38) wanted.add('KeyW');
  if (input.run) wanted.add('ShiftLeft');
  if (input.crouch) wanted.add('Space');
  if (input.whistle) wanted.add('KeyE');
  for (const key of held) if (!wanted.has(key)) await page.keyboard.up(key);
  for (const key of wanted) if (!held.has(key)) await page.keyboard.down(key);
  held.clear();
  for (const key of wanted) held.add(key);
  if (!input.toggleLight || Date.now() - switched < SWITCH_PAUSE) return;
  switched = Date.now();
  await page.keyboard.press('KeyF');
}

const layout = createLayout(Number(seed), Number(night));
const { browser, page, problems } = await openGame(`debug=1&start=1&seed=${seed}&night=${night}&speed=${speed}`, { width: 960, height: 540 });
const bot = new Bot(skills[skill as keyof typeof skills]);
if (folder !== '') mkdirSync(folder, { recursive: true });

let aim = 0;
let lastTime = 0;
let lastShot = '';
let shots = 0;
let worstCalls = 0;
let now = await page.evaluate(readGame, aim);
const started = Date.now();
while (now.status === 'playing' && Date.now() - started < LIMIT) {
  const view: BotView = { ...now, field: layout.field, layout };
  const input = bot.decide(view, Math.max(0.001, now.time - lastTime));
  lastTime = now.time;
  aim = input.aim;
  await press(page, input);
  now = await page.evaluate(readGame, aim);
  await page.mouse.move(now.mouse.x, now.mouse.y);
  worstCalls = Math.max(worstCalls, now.calls);
  const scene = `${now.monster.warns ? 'warns' : now.monster.state}-${now.herds[0]?.state}`;
  if (folder !== '' && scene !== lastShot && shots < 14) {
    lastShot = scene;
    shots++;
    await page.screenshot({ path: `${folder}/${String(shots).padStart(2, '0')}-${scene}.png` });
  }
}
// A lost night first shows the mauling, and only then the menu. Every key is let go, because a new press would skip it.
for (const key of held) await page.keyboard.up(key);
for (let i = 0; i < (now.status === 'caught' ? 6 : 0) && folder !== ''; i++) {
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${folder}/mauling-${i + 1}.png` });
}
await page.waitForTimeout(now.status === 'caught' ? 3200 : 2000);
if (folder !== '') await page.screenshot({ path: `${folder}/end-${now.status}.png` });
const text = await page.evaluate(() => document.querySelector<HTMLElement>('#ui')!.innerText.split('\n').slice(-4).join(' / '));
console.log(
  `seed ${seed} night ${night} ${skill}: ${now.status} after ${now.time.toFixed(0)} s of game time, ` +
    `${now.frame.fps.toFixed(0)} fps, at most ${worstCalls} draw calls, problems: ${problems.length === 0 ? 'none' : problems.slice(0, 4).join(' | ')}`,
);
console.log(`screen text: ${text}`);
await browser.close();
