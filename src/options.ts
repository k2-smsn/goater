// SWITCHES IN THE ADDRESS
// `debug` turns on the overlay and unlocks the others: `seed`, `night`, `quality`, `start` to skip
// the title, `speed`, `fixed` for a fixed resolution and `aa` for edge smoothing. Without `debug`
// they do nothing.

import { isQualityName, QUALITY, type Quality } from './render/quality.ts';
import { clamp } from './sim/maths.ts';

export interface GameOptions {
  debug: boolean;
  skipTitle: boolean;
  seed: number | null;
  night: number | null;
  speed: number;

  // Keeps the resolution fixed, so measurements can be compared.
  fixedResolution: boolean;
  quality: Partial<Quality> | null;
}

const HIGHEST_SEED = 2 ** 32 - 1;
const HIGHEST_NIGHT = 999;
const HIGHEST_SPEED = 50;

export function readOptions(params: URLSearchParams): GameOptions {
  const debug = params.has('debug');
  const whole = (name: string, lowest: number, highest: number) => {
    const value = debug ? readNumber(params, name, lowest, highest) : null;
    return value === null ? null : Math.floor(value);
  };

  return {
    debug,
    skipTitle: debug && params.has('start'),
    seed: whole('seed', 0, HIGHEST_SEED),
    night: whole('night', 1, HIGHEST_NIGHT),
    speed: (debug ? readNumber(params, 'speed', 0, HIGHEST_SPEED) : null) ?? 1,
    fixedResolution: debug && params.has('fixed'),
    quality: debug ? readQuality(params) : null,
  };
}

// Anything that is not a number is left out, because the simulation would carry it into every place
// it works out.
function readNumber(
  params: URLSearchParams,
  name: string,
  lowest: number,
  highest: number,
): number | null {
  const text = params.get(name);
  const value = text === null || text.trim() === '' ? NaN : Number(text);
  return Number.isFinite(value) ? clamp(value, lowest, highest) : null;
}

function readQuality(params: URLSearchParams): Partial<Quality> | null {
  const name = params.get('quality');
  const quality: Partial<Quality> = isQualityName(name) ? { ...QUALITY[name] } : {};

  if (params.has('aa')) quality.antialias = params.get('aa') === '1';
  return Object.keys(quality).length > 0 ? quality : null;
}
