// THE MIXER
// Everything between a sound that is ready and the speakers. It starts the browser's sound system,
// keeps the loops running, and plays single sounds with the loudness, direction and echo they are
// given. It knows nothing about the game.

import type { Rng } from '../sim/rng.ts';
import { SoundBank, type SoundName } from './soundBank.ts';
import { RATE } from './synth.ts';

// Loops that never stop and only change how loud they are.
const BEDS = ['wind', 'chase', 'monsterBreath', 'ownBreath'] as const;

export type BedName = (typeof BEDS)[number];

// A sound with this tone is as bright as it was recorded, in hertz.
const BRIGHT = 16000;

// The parts of the sound system that everything is connected to.
interface Desk {
  context: AudioContext;
  master: GainNode;
  echo: ConvolverNode;

  // Crickets and the gecko play through one volume control, so they all fall silent together.
  insects: GainNode;
}

interface Bed {
  gain: GainNode;
  pan: StereoPannerNode;
  tone: BiquadFilterNode;
}

// How one sound is played.
export interface Shot {
  level: number;

  // From -1 for the left to 1 for the right.
  pan?: number;

  // The highest frequency that is left, in hertz. Lower ones sound duller.
  tone?: number;

  // How fast it is played, which also makes it higher or lower.
  rate?: number;
  echo?: number;

  // Most sounds are played a little higher or lower each time. One that has to fit the picture is
  // not.
  varied?: boolean;
}

export class Mixer {
  readonly bank = new SoundBank();

  // How often each sound was played.
  readonly played: Partial<Record<SoundName, number>> = {};

  private readonly rng: Rng;
  private readonly beds = new Map<BedName, Bed>();
  private desk: Desk | null = null;
  private started = false;
  private paused = false;
  private volume = 0.8;

  // Which version of a sound was played last.
  private readonly lastVersion = new Map<SoundName, number>();

  constructor(rng: Rng) {
    this.rng = rng;
  }

  // STARTING AND STOPPING

  // Browsers only allow sound after a click, a tap or a key press, so this is called from every one
  // of them. The first one sets everything up. The game goes on without sound when that fails.
  start(): void {
    if (!this.started) {
      this.started = true;
      this.setUp().catch((problem: unknown) =>
        console.warn('The sound could not be started.', problem),
      );
    }

    this.wake();
  }

  // True once every sound is loaded and the loops are running.
  get ready(): boolean {
    return this.beds.size === BEDS.length;
  }

  setVolume(volume: number): void {
    this.volume = volume;
    if (this.desk === null) return;

    const { master, context } = this.desk;
    master.gain.setTargetAtTime(volume, context.currentTime, 0.05);
  }

  pause(): void {
    this.paused = true;
    this.desk?.context.suspend().catch(() => {});
  }

  resume(): void {
    this.paused = false;
    this.wake();
  }

  // A browser can refuse this until the next press, which is no reason to complain.
  private wake(): void {
    if (this.desk === null || this.paused || this.desk.context.state === 'running') return;
    this.desk.context.resume().catch(() => {});
  }

  private async setUp(): Promise<void> {
    const desk = createDesk(this.volume);
    this.desk = desk;

    await this.bank.load(desk.context);
    desk.echo.buffer = this.bank.versions('echo')[0]!;

    for (const name of BEDS) this.beds.set(name, this.createBed(desk, name));
  }

  private createBed({ context, master }: Desk, name: BedName): Bed {
    const source = context.createBufferSource();

    // Without its recording, a bed plays a moment of silence.
    source.buffer = this.bank.versions(name)[0] ?? context.createBuffer(1, RATE, RATE);
    source.loop = true;

    const tone = lowPass(context, BRIGHT);
    const gain = gainOf(context, 0);
    const pan = context.createStereoPanner();

    source.connect(tone).connect(gain).connect(pan).connect(master);
    source.start(0, this.rng.next() * source.buffer.duration);

    return { gain, pan, tone };
  }

  // PLAYING

  play(name: SoundName, shot: Shot): void {
    const { level, pan = 0, tone = BRIGHT, rate = 1, echo = 0, varied = true } = shot;
    const choices = this.bank.versions(name);
    if (this.desk === null || choices.length === 0 || level < 0.002) return;

    this.played[name] = (this.played[name] ?? 0) + 1;

    const { context, master } = this.desk;
    const source = context.createBufferSource();
    source.buffer = choices[this.pickVersion(name, choices.length)]!;
    source.playbackRate.value = varied ? rate * this.rng.range(0.95, 1.05) : rate;

    const gain = gainOf(context, level);
    source
      .connect(lowPass(context, tone))
      .connect(gain)
      .connect(panner(context, pan))
      .connect(master);

    if (echo > 0) {
      const send = gainOf(context, echo);
      gain.connect(send).connect(this.desk.echo);
      source.onended = () => send.disconnect();
    }

    source.start();
  }

  // A sound with more than two versions never plays the same one twice in a row, because the ear
  // notices that at once.
  private pickVersion(name: SoundName, count: number): number {
    const last = this.lastVersion.get(name);
    const version =
      last === undefined || count < 3
        ? this.rng.int(count)
        : (last + 1 + this.rng.int(count - 1)) % count;

    this.lastVersion.set(name, version);
    return version;
  }

  // Changes a loop. It takes a moment, so nothing jumps.
  setBed(name: BedName, level: number, pan: number, tone: number): void {
    const bed = this.beds.get(name);
    if (bed === undefined) return;

    const now = bed.gain.context.currentTime;
    bed.gain.gain.setTargetAtTime(level, now, 0.18);
    bed.pan.pan.setTargetAtTime(pan, now, 0.1);
    bed.tone.frequency.setTargetAtTime(tone, now, 0.1);
  }

  // How loud all insects are together.
  setInsects(level: number): void {
    if (this.desk === null) return;

    const { insects, context } = this.desk;
    insects.gain.setTargetAtTime(level, context.currentTime, 0.18);
  }

  playInsect(buffer: AudioBuffer, level: number, pan: number, rate: number): void {
    if (this.desk === null) return;

    const { context, insects } = this.desk;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;

    source.connect(gainOf(context, level)).connect(panner(context, pan)).connect(insects);
    source.start();
  }
}

// The limiter keeps loud moments from crackling.
function createDesk(volume: number): Desk {
  // The echo needs its samples at the rate of the context, so the context takes the rate of the
  // sounds.
  const context = new AudioContext({ sampleRate: RATE });

  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -9;
  limiter.ratio.value = 8;

  const master = gainOf(context, volume);
  master.connect(limiter).connect(context.destination);

  const echo = context.createConvolver();
  echo.connect(master);

  const insects = gainOf(context, 0);
  insects.connect(master);

  return { context, master, echo, insects };
}

function gainOf(context: AudioContext, level: number): GainNode {
  const gain = context.createGain();
  gain.gain.value = level;

  return gain;
}

function lowPass(context: AudioContext, highest: number): BiquadFilterNode {
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = highest;

  return filter;
}

function panner(context: AudioContext, side: number): StereoPannerNode {
  const node = context.createStereoPanner();
  node.pan.value = side;

  return node;
}
