// A REAL BROWSER FOR CHECKS
// Opens the game in the installed Chrome with the real graphics card and collects everything that
// goes wrong.

import { type Browser, chromium, type Page } from 'playwright-core';

export const GAME_URL = process.env.GOATER_URL ?? 'http://localhost:5199/';

export interface GamePage {
  browser: Browser;
  page: Page;
  problems: string[];
}

export async function openGame(
  query: string,
  size = { width: 1920, height: 1080 },
  headless = true,
): Promise<GamePage> {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless,
    args: [
      '--use-angle=d3d11',
      '--ignore-gpu-blocklist',
      '--autoplay-policy=no-user-gesture-required',
      '--mute-audio',
    ],
  });

  const page = await browser.newPage({ viewport: size });
  const problems = watchProblems(page);

  await page.goto(`${GAME_URL}?${query}`);
  await page.waitForFunction(() => window.goater !== undefined, undefined, { timeout: 15000 });

  return { browser, page, problems };
}

export function watchProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (entry) => {
    if (entry.type() === 'error' || entry.type() === 'warning') {
      problems.push(`${entry.type()}: ${entry.text()}`);
    }
  });

  page.on('pageerror', (error) => problems.push(`uncaught: ${error.message}`));
  return problems;
}
