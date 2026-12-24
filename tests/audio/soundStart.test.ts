import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Soundscape } from '../../src/audio/soundscape.ts';
import { anything } from './fakeSound.ts';

let state = 'suspended';
const calls = { made: 0, resume: 0 };

function fakeContext(): object {
  calls.made++;
  const own: Record<string, unknown> = {
    resume: async () => void calls.resume++,

    suspend: async () => {
      state = 'suspended';
    },
  };

  return new Proxy(
    {},
    { get: (_, key) => (key === 'state' ? state : (own[String(key)] ?? anything())) },
  );
}

// A function that is called with `new` may return any object.
function FakeAudioContext(): object {
  return fakeContext();
}

function MissingAudioContext(): object {
  throw new Error('not supported');
}

beforeEach(() => {
  state = 'suspended';
  Object.assign(calls, { made: 0, resume: 0 });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('fetch', async () => Promise.reject(new Error('no network')));
  vi.stubGlobal('AudioContext', FakeAudioContext);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('starting the sound', () => {
  it('tries again with every press until the browser allows it', () => {
    const sound = new Soundscape();
    sound.start();
    sound.start();

    expect(calls).toEqual({ made: 1, resume: 2 });
    state = 'running';
    sound.start();

    expect(calls).toEqual({ made: 1, resume: 2 });
  });

  it('stays quiet while the game is paused', () => {
    const sound = new Soundscape();
    sound.start();
    sound.pause();
    sound.start();

    expect(calls.resume).toBe(1);
    sound.resume();

    expect(calls.resume).toBe(2);
  });

  it('lets the game go on when the browser has no sound', async () => {
    vi.stubGlobal('AudioContext', MissingAudioContext);

    const sound = new Soundscape();
    expect(() => sound.start()).not.toThrow();
    expect(() => sound.start()).not.toThrow();
    await vi.waitFor(() => expect(console.warn).toHaveBeenCalledTimes(1));

    expect(sound.ready).toBe(false);
  });
});
