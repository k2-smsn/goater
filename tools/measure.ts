// FRAME COST
// Measures what one frame costs at 1920 x 1080. Each place draws a batch of frames and waits for
// the graphics card after every one, so nothing is hidden by queues or by the refresh rate of the
// screen. Run it with `node tools/measure.ts [extra query] [night] [parts]` while the dev server or
// a preview server is running. The word parts as the last argument also shows how much each part of
// the scene costs.

import { openGame } from './browser.ts';

const [query = '', night = '1', parts = ''] = process.argv.slice(2);

// Costs per part are only taken in the most expensive place, to keep the run short.
const PARTS_PLACE = 'deepest grass, light on';
const FRAMES = 45;

const { browser, page, problems } = await openGame(
  `debug=1&start=1&fixed=1&seed=4&night=${night}&${query}`,
);

await page.waitForTimeout(700);

// Moves the shepherd to the kind of place that is asked for, and keeps the monster away.
async function stand(place: string): Promise<void> {
  await page.evaluate((wanted) => {
    const { sim } = (window as unknown as { goater: any }).goater;
    const { player, field, monster, goats } = sim;

    monster.think = () => {};
    let best = { x: player.x, z: player.z, score: -1 };

    for (let z = 24; z < field.size - 14; z += 2) {
      for (let x = 20; x < field.size - 20; x += 2) {
        let tall = 0;
        for (let i = 0; i < 100; i++)
          tall +=
            field.terrainAt(x + ((i % 10) - 5) * 3, z + (Math.floor(i / 10) - 6) * 2.4) === 1
              ? 1
              : 0;

        if (tall > best.score && !field.isBlocked(x, z, 0.5)) best = { x, z, score: tall };
      }
    }

    if (wanted === 'goat') best = { x: goats[0].x, z: goats[0].z + 7, score: 0 };
    if (wanted !== 'base')
      Object.assign(player, { x: best.x, z: best.z, prevX: best.x, prevZ: best.z });
  }, place);
}

// Draws a batch of frames and returns the middle and the slow end of their cost in milliseconds.
async function timeFrames(
  hidden: string,
): Promise<{ middle: number; slow: number; calls: number; triangles: number; size: string }> {
  return page.evaluate(
    ([frames, skip]) => {
      const { view } = (window as unknown as { goater: any }).goater;
      const gl: WebGL2RenderingContext = view.renderer.getContext();
      const pixel = new Uint8Array(4);
      const restore = view.hideForMeasuring(skip);
      const times: number[] = [];

      for (let i = 0; i < Number(frames) + 5; i++) {
        const start = performance.now();
        view.draw(1, 1 / 60);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        if (i >= 5) times.push(performance.now() - start);
      }

      restore();
      times.sort((a, b) => a - b);

      const { calls, triangles } = view.renderer.info.render;
      const canvas = view.renderer.domElement;
      const at = (share: number) => times[Math.floor(times.length * share)]!;

      return {
        middle: at(0.5),
        slow: at(0.95),
        calls,
        triangles,
        size: `${canvas.width}x${canvas.height}`,
      };
    },
    [FRAMES, hidden] as const,
  );
}

for (const [name, place, light] of [
  ['at the base', 'base', false],
  ['deepest grass, dark', 'grass', false],
  ['deepest grass, light on', 'grass', true],
  ['beside the goat, light on', 'goat', true],
] as const) {
  await stand(place);
  await page.mouse.move(1100, 250);

  const lit = await page.evaluate(
    () => (window as unknown as { goater: any }).goater.sim.player.lightOn,
  );

  if (lit !== light) await page.keyboard.press('KeyF');
  await page.waitForTimeout(500);

  const all = await timeFrames('');
  console.log(
    `${name.padEnd(26)} ${all.middle.toFixed(1)} ms, slowest 5% ${all.slow.toFixed(1)} ms, ${all.calls} calls, ` +
      `${(all.triangles / 1000).toFixed(0)}k triangles, ${all.size}`,
  );

  if (parts === 'parts' && name === PARTS_PLACE) {
    for (const part of ['tall', 'short', 'ground', 'scenery', 'beam', 'lens', 'everything']) {
      const without = await timeFrames(part);
      console.log(`  ${part.padEnd(10)} costs ${(all.middle - without.middle).toFixed(1)} ms`);
    }
  }

  if (process.env.SHOTS)
    await page.screenshot({ path: `${process.env.SHOTS}/${name.replace(/\W+/g, '-')}.png` });
}

// The frame rate as a player would see it, with the refresh rate of the screen in charge.
const played = await page.evaluate(async () => {
  const gaps: number[] = [];
  let last = await new Promise<number>(requestAnimationFrame);

  while (gaps.length < 240) {
    const now = await new Promise<number>(requestAnimationFrame);
    gaps.push(now - last);
    last = now;
  }

  gaps.sort((a, b) => a - b);
  return {
    mean: gaps.reduce((a, b) => a + b, 0) / gaps.length,
    slow: gaps[Math.floor(gaps.length * 0.95)]!,
  };
});

console.log(
  `as played, beside the goat   ${(1000 / played.mean).toFixed(0)} fps, slowest 5% of frames ${played.slow.toFixed(1)} ms`,
);

console.log(
  `problems: ${problems.length === 0 ? 'none' : problems.slice(0, 3).join(' | ').slice(0, 1500)}`,
);

await browser.close();
