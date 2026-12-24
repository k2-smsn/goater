// SAVED PROGRESS AND SETTINGS
// Kept in the browser. Anything missing or damaged falls back to a sensible value, so an old or
// broken save never stops the game from starting.

import { isQualityName, type QualityName } from './render/quality.ts';

export interface SaveData {
  // The night that is played next.
  night: number;

  // The shortest time for each night that was won, in seconds.
  best: Record<string, number>;
  quality: QualityName;
  volume: number;
  captions: boolean;

  // Hints that have been shown since the first night was last started from the title.
  hints: string[];
}

const KEY = 'goater.save';

export function defaultSave(touch: boolean): SaveData {
  return {
    night: 1,
    best: {},
    quality: touch ? 'low' : 'medium',
    volume: 0.8,
    captions: false,
    hints: [],
  };
}

// The storage of the browser, or null when its settings forbid even looking at it.
export function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readSave(storage: Pick<Storage, 'getItem'> | null, touch: boolean): SaveData {
  const fallback = defaultSave(touch);
  try {
    return cleanSave(JSON.parse(storage?.getItem(KEY) ?? '{}'), fallback);
  } catch {
    return fallback;
  }
}

export function writeSave(storage: Pick<Storage, 'setItem'> | null, save: SaveData): void {
  try {
    storage?.setItem(KEY, JSON.stringify(save));
  } catch {
    // Private windows can refuse storage. The game still works, but forgets its progress.
  }
}

function cleanSave(raw: unknown, fallback: SaveData): SaveData {
  if (typeof raw !== 'object' || raw === null) return fallback;

  const data = raw as Record<string, unknown>;
  const { night, volume, captions, quality, hints, best } = data;

  return {
    night:
      typeof night === 'number' && Number.isSafeInteger(night) && night >= 1
        ? night
        : fallback.night,

    best: cleanTimes(best),
    quality: isQualityName(quality) ? quality : fallback.quality,
    volume: typeof volume === 'number' && volume >= 0 && volume <= 1 ? volume : fallback.volume,
    captions: typeof captions === 'boolean' ? captions : fallback.captions,
    hints: Array.isArray(hints) ? hints.filter((hint) => typeof hint === 'string') : [],
  };
}

function cleanTimes(raw: unknown): Record<string, number> {
  if (typeof raw !== 'object' || raw === null) return {};
  return Object.fromEntries(
    Object.entries(raw).filter(([, time]) => typeof time === 'number' && time > 0),
  );
}
