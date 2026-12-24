// START

import './style.css';
import { Game } from './game.ts';
import { readOptions } from './options.ts';
import { make } from './ui/elements.ts';

declare global {
  interface Window {
    // The running game, for checks and measurements. It is only there with `debug` in the address.
    goater?: Game;
  }
}

function hasWebGl2(): boolean {
  return document.createElement('canvas').getContext('webgl2') !== null;
}

const stage = document.querySelector<HTMLElement>('#stage')!;
const ui = document.querySelector<HTMLElement>('#ui')!;

if (hasWebGl2()) {
  const options = readOptions(new URLSearchParams(location.search));
  const game = new Game(stage, ui, options);
  if (options.debug) window.goater = game;
} else {
  const reason =
    'This browser has no WebGL 2, which the game needs to draw. A current version of Chrome, Edge, Firefox or Safari has it.';

  ui.append(
    make(
      'div',
      'menu dim',
      make('div', 'panel', make('h2', '', 'Goater cannot start'), make('p', 'lead', reason)),
    ),
  );
}
