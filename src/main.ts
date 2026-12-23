// START
// Reads the switches from the address and starts the game. `debug` turns on the overlay and unlocks the others:
// `seed`, `night`, `quality`, `start` to skip the title, `speed`, `fixed` for a fixed resolution and `aa` for edge
// smoothing.

import './style.css';
import { Game, type GameOptions } from './game.ts';
import { isQualityName, QUALITY, type Quality } from './render/quality.ts';

const params = new URLSearchParams(location.search);

function readOptions(): GameOptions {
  const debug = params.has('debug');
  const number = (name: string) => (debug && params.has(name) ? Number(params.get(name)) : null);
  return {
    debug,
    skipTitle: debug && params.has('start'),
    seed: number('seed'),
    night: number('night'),
    speed: number('speed') ?? 1,
    fixedResolution: debug && params.has('fixed'),
    quality: debug ? readQuality() : null,
  };
}

function readQuality(): Partial<Quality> | null {
  const name = params.get('quality');
  const quality: Partial<Quality> = isQualityName(name) ? { ...QUALITY[name] } : {};
  if (params.has('aa')) quality.antialias = params.get('aa') === '1';
  return Object.keys(quality).length > 0 ? quality : null;
}

function hasWebGl2(): boolean {
  return document.createElement('canvas').getContext('webgl2') !== null;
}

const ui = document.querySelector<HTMLElement>('#ui')!;
if (hasWebGl2()) {
  const game = new Game(document.querySelector<HTMLElement>('#stage')!, ui, readOptions());
  if (params.has('debug')) Object.assign(window, { goater: game });
} else {
  ui.innerHTML = '<div class="menu dim"><div class="panel"><h2>Goater cannot start</h2><p class="lead">This browser has no WebGL 2, which the game needs to draw. A current version of Chrome, Edge, Firefox or Safari has it.</p></div></div>';
}
