// THE SOUND BANK
// Loads the recordings and works out the other sounds, so all of them are ready to be played.

import { toStandard, withoutSilence } from './loudness.ts';
import { RECORDINGS } from './recordings.ts';
import * as synth from './synth.ts';

type Recipe = () => Float32Array<ArrayBuffer>;

// Several versions of common sounds keep them from getting repetitive.
const RECIPES = {
  short: [1, 2, 3, 4].map((seed) => () => synth.stepShort(seed)),
  tall: [5, 6, 7, 8].map((seed) => () => synth.stepTall(seed)),
  hoof: [1, 2, 3].map((seed) => () => synth.hoof(seed)),
  click: [() => synth.click(false)],
  clack: [() => synth.click(true)],
  heart: [synth.heartbeat],
  throat: [synth.throatClicks],
  chime: [synth.homeChime],
  chase: [synth.chaseLoop],
  monsterBreath: [() => synth.breathLoop(61, 420, 900, 2.4, 0.75)],
  ownBreath: [() => synth.breathLoop(62, 1300, 2100, 3.1, 0.12)],
  echo: [synth.echoTail],
} satisfies Record<string, Recipe[]>;

export type SoundName = keyof typeof RECIPES | keyof typeof RECORDINGS;

// These have to be heard at the very moment when a foot moves.
const STEPS: readonly string[] = ['mud', 'mudLift', 'wood'];

// The wind recording is this much longer than its loop. The rest is blended into the start, so no
// seam is heard.
const WIND_OVERLAP = 2.5;

export class SoundBank {
  private readonly buffers = new Map<SoundName, AudioBuffer[]>();

  // Every version of a sound, or none when its recording could not be loaded.
  versions(name: SoundName): readonly AudioBuffer[] {
    return this.buffers.get(name) ?? [];
  }

  async load(context: AudioContext): Promise<void> {
    await Promise.all([this.loadRecordings(context), this.makeSounds(context)]);
    this.closeWindLoop(context);
  }

  // A recording that cannot be loaded stays silent and does not take the other sounds with it.
  private async loadRecordings(context: AudioContext): Promise<void> {
    const load = async (address: string, name: string): Promise<AudioBuffer> => {
      const file = await fetch(address);
      const recorded = await context.decodeAudioData(await file.arrayBuffer());
      const data = recorded.getChannelData(0);

      return bufferOf(
        context,
        toStandard(STEPS.includes(name) ? withoutSilence(data) : data),
        recorded.sampleRate,
      );
    };

    const kinds = Object.entries(RECORDINGS).map(async ([name, addresses]) => {
      try {
        this.buffers.set(
          name as SoundName,
          await Promise.all(addresses.map((address) => load(address, name))),
        );
      } catch (problem) {
        console.warn(`The recording of the ${name} could not be loaded.`, problem);
      }
    });

    await Promise.all(kinds);
  }

  // Working out all sounds at once would freeze the page for a moment, so there is a pause after
  // each kind.
  private async makeSounds(context: AudioContext): Promise<void> {
    for (const [name, recipes] of Object.entries(RECIPES)) {
      this.buffers.set(
        name as SoundName,
        recipes.map((recipe) => bufferOf(context, recipe(), synth.RATE)),
      );

      await new Promise((resolve) => setTimeout(resolve));
    }
  }

  private closeWindLoop(context: AudioContext): void {
    const recorded = this.versions('wind')[0];
    if (recorded === undefined) return;

    const data = toStandard(
      synth.loop(recorded.getChannelData(0), recorded.duration - WIND_OVERLAP, 1),
    );

    this.buffers.set('wind', [bufferOf(context, data, recorded.sampleRate)]);
  }
}

function bufferOf(
  context: AudioContext,
  data: Float32Array<ArrayBuffer>,
  rate: number,
): AudioBuffer {
  const buffer = context.createBuffer(1, data.length, rate);
  buffer.copyToChannel(data, 0);
  return buffer;
}
