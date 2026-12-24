import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withoutSilence } from '../../src/audio/loudness.ts';
import { Soundscape } from '../../src/audio/soundscape.ts';
import { MUD, SHORT, TALL, type Terrain } from '../../src/sim/field.ts';
import type { EventKind } from '../../src/sim/types.ts';
import { anything } from './fakeSound.ts';

const RATE = 32000;

// The buffers that were played, in order.
let started: unknown[] = [];

function bufferOf(length: number): object {
  const data = new Float32Array(length).fill(0.1);
  return {
    data,
    length,
    sampleRate: RATE,
    duration: length / RATE,
    getChannelData: () => data,
    copyToChannel: () => {},
  };
}

function fakeContext(): object {
  const own: Record<string, unknown> = {
    state: 'running',
    decodeAudioData: async () => bufferOf(RATE * 3),
    createBuffer: (_: number, length: number) => bufferOf(length),

    createBufferSource: () => {
      const source: Record<string, unknown> = {
        playbackRate: {},
        connect: () => anything(),
        start: () => started.push(source.buffer),
      };

      return source;
    },
  };

  return new Proxy({}, { get: (_, key) => own[String(key)] ?? anything() });
}

// A function that is called with `new` may return any object.
function FakeAudioContext(): object {
  return fakeContext();
}

async function listen(): Promise<Soundscape> {
  const sound = new Soundscape();
  sound.start();
  await vi.waitFor(() => expect(sound.ready).toBe(true), 8000);
  started = [];

  return sound;
}

beforeEach(() => {
  vi.stubGlobal('fetch', async () => ({ arrayBuffer: async () => new ArrayBuffer(0) }));
  vi.stubGlobal('AudioContext', FakeAudioContext);
});

afterEach(() => vi.unstubAllGlobals());

describe('a boot in mud', () => {
  const happens = (sound: Soundscape, kind: EventKind, terrain: Terrain) =>
    sound.react({ kind, x: 0, z: 0, terrain, amount: 0.7 });

  it('is heard when it lands and when it comes loose, and only mud holds on to it', async () => {
    const sound = await listen();
    for (const terrain of [MUD, SHORT, TALL] as const) {
      for (const kind of ['step', 'lift'] as const) happens(sound, kind, terrain);
    }

    expect(sound.played).toEqual({ mud: 1, mudLift: 1, short: 1, tall: 1 });
  });

  it('never sounds the same twice in a row', async () => {
    const sound = await listen();
    for (let i = 0; i < 200; i++) happens(sound, 'step', MUD);

    expect(new Set(started).size).toBe(8);
    for (let i = 1; i < started.length; i++) expect(started[i]).not.toBe(started[i - 1]);
  });
});

describe('the silence at the start of a file', () => {
  it('is cut off, and the sound itself stays as it is', () => {
    expect([...withoutSilence(new Float32Array([0, 0.001, 0, 0.25, -0.5, 0, 0.125]))]).toEqual([
      0.25, -0.5, 0, 0.125,
    ]);
  });

  it('is all there is in an empty recording, which does no harm', () => {
    expect(withoutSilence(new Float32Array(4)).every((value) => value === 0)).toBe(true);
  });
});
