import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserStorage, defaultSave, readSave, writeSave } from '../src/save.ts';

function storage(initial: string | null = null) {
  let value = initial;
  return {
    getItem: () => value,
    setItem: (_: string, next: string) => {
      value = next;
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('saving', () => {
  it('starts at night 1 without a save', () => {
    expect(readSave(storage(), false)).toEqual(defaultSave(false));
  });

  it('reads back what was written', () => {
    const box = storage();
    const save = {
      ...defaultSave(false),
      night: 4,
      best: { 1: 201 },
      volume: 0.3,
      captions: true,
      hints: ['move'],
    };

    writeSave(box, save);
    expect(readSave(box, false)).toEqual(save);
  });

  it.each([
    'not json',
    'null',
    '7',
    '[]',
    '{"night":-2,"volume":9,"quality":"ultra","best":{"1":"x"},"hints":5}',
  ])('survives a damaged save: %s', (text) => {
    expect(readSave(storage(text), false)).toEqual(defaultSave(false));
  });

  it('does not fail when the browser refuses storage', () => {
    const refusing = {
      setItem: () => {
        throw new Error('refused');
      },
    };

    expect(() => writeSave(refusing, defaultSave(false))).not.toThrow();
  });

  it('does without a save when the browser forbids looking at the storage', () => {
    const blocked = {
      get localStorage(): Storage {
        throw new Error('SecurityError');
      },
    };

    vi.stubGlobal('window', blocked);
    const box = browserStorage();

    expect(box).toBeNull();
    expect(readSave(box, false)).toEqual(defaultSave(false));
    expect(() => writeSave(box, defaultSave(false))).not.toThrow();
  });

  it('starts phones on low quality', () => {
    expect(defaultSave(true).quality).toBe('low');
  });
});
