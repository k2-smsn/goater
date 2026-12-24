// THE SOUNDSCAPE
// Plays the recorded and the synthesised sounds and places them around the shepherd. Left and right follow the
// screen, distance makes a sound quieter and duller, and anything behind the shepherd is muffled.

import { floorAt } from '../sim/boards.ts';
import { MUD, TALL } from '../sim/field.ts';
import type { Base } from '../sim/layout.ts';
import { angleDelta, approach, clamp, distance, headingOf, lerp, smoothstep } from '../sim/maths.ts';
import { Rng } from '../sim/rng.ts';
import type { Simulation } from '../sim/simulation.ts';
import type { GameEvent } from '../sim/types.ts';
import { Chorus, CRICKETS } from './chorus.ts';
import { breathLevel, CALLS, callLevel, callTone, type CallName, insectLevel, toStandard, windLevel } from './loudness.ts';
import { RECORDINGS } from './recordings.ts';
import * as synth from './synth.ts';

interface Bed {
  gain: GainNode;
  pan: StereoPannerNode;
  tone: BiquadFilterNode;
}

type Recipe = () => Float32Array<ArrayBuffer>;

// Several versions of common sounds keep them from getting repetitive.
const RECIPES: Record<string, Recipe[]> = {
  short: [1, 2, 3, 4].map((seed) => () => synth.stepShort(seed)),
  tall: [5, 6, 7, 8].map((seed) => () => synth.stepTall(seed)),
  hoof: [1, 2, 3].map((seed) => () => synth.hoof(seed)),
  whistle: [synth.whistle],
  click: [() => synth.click(false)],
  clack: [() => synth.click(true)],
  heart: [synth.heartbeat],
  throat: [synth.throatClicks],
  chime: [synth.homeChime],
  chase: [synth.chaseLoop],
  monsterBreath: [() => synth.breathLoop(61, 420, 900, 2.4, 0.75)],
  ownBreath: [() => synth.breathLoop(62, 1300, 2100, 3.1, 0.12)],
  echo: [synth.echoTail],
};

// The wind recording is this much longer than its loop. The rest is blended into the start, so no seam is heard.
const WIND_OVERLAP = 2.5;
// How long the wind and the insects stay quieter after a call, in seconds.
const DIP_SECONDS = 1.6;
// The steps in mud are those of a person. Goats are lighter and the monster is heavier, so they sound higher and lower.
const GOAT_STEP_RATE = 1.25;
const MONSTER_STEP_RATE = 0.78;
// The steps in mud are low and padded. The ear hears low sounds as quieter, so they are played at a higher level. The
// shepherd's own steps get less of that, because soft mud makes little noise.
const MUD_LEVEL = 1.25;
const OWN_MUD_LEVEL = 0.83;
// Hooves on the boards of the barn are short and hard. They are clearly heard, but stay softer than the shepherd's steps.
const HOOF_ON_WOOD_RATE = 1.45;
const HOOF_ON_WOOD_LEVEL = 0.35;
const BEDS = ['wind', 'chase', 'monsterBreath', 'ownBreath'];
// A tokay gecko calls once in a while, but not at the start of a night, when the player listens for a goat.
const GECKO_QUIET_START = 60;
const GECKO_EVERY_MIN = 60;
const GECKO_EVERY_MAX = 150;

export class Soundscape {
  private context: AudioContext | null = null;
  private started = false;
  private paused = false;
  private master: GainNode | null = null;
  private echo: ConvolverNode | null = null;
  private readonly buffers = new Map<string, AudioBuffer[]>();
  private readonly beds = new Map<string, Bed>();
  private readonly rng = new Rng(99);
  private volume = 0.8;
  private hush = 0;
  private dread = 0;
  private untilHeartbeat = 0;
  private sinceCall = 99;
  // Crickets and the gecko play through one volume control, so they all fall silent together.
  private insects: GainNode | null = null;
  private chorus: Chorus | null = null;
  private untilGecko = 10;
  private earX = 0;
  private earZ = 0;
  private earHeading = 0;
  private base: Base | null = null;
  // For checks: how often each sound was played.
  readonly played: Record<string, number> = {};
  analyser: AnalyserNode | null = null;

  // Browsers only allow sound after a click, a tap or a key press, so this is called from every one of them. The first one
  // sets everything up. The game goes on without sound when that fails.
  start(): void {
    if (!this.started) {
      this.started = true;
      this.setUp().catch((problem: unknown) => console.warn('The sound could not be started.', problem));
    }
    this.wake();
  }

  // A browser can refuse this until the next press, which is no reason to complain.
  private wake(): void {
    if (this.context === null || this.paused || this.context.state === 'running') return;
    this.context.resume().catch(() => {});
  }

  private async setUp(): Promise<void> {
    // The echo needs its samples at the rate of the context, so the context takes the rate of the sounds.
    const context = new AudioContext({ sampleRate: synth.RATE });
    this.context = context;
    this.master = context.createGain();
    this.master.gain.value = this.volume;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.ratio.value = 8;
    this.analyser = context.createAnalyser();
    this.master.connect(limiter).connect(this.analyser).connect(context.destination);
    this.echo = context.createConvolver();
    this.echo.connect(this.master);
    await Promise.all([this.loadRecordings(context), this.makeBuffers(context)]);
    this.closeWindLoop(context);
    this.echo.buffer = this.buffers.get('echo')![0]!;
    this.insects = context.createGain();
    this.insects.gain.value = 0;
    this.insects.connect(this.master);
    this.chorus = this.createChorus();
    for (const name of BEDS) this.addBed(name);
  }

  // A recording that cannot be loaded stays silent and does not take the other sounds with it.
  private async loadRecordings(context: AudioContext): Promise<void> {
    const load = async (address: string): Promise<AudioBuffer> => {
      const file = await fetch(address);
      const recorded = await context.decodeAudioData(await file.arrayBuffer());
      const buffer = context.createBuffer(1, recorded.length, recorded.sampleRate);
      buffer.copyToChannel(toStandard(recorded.getChannelData(0)), 0);
      return buffer;
    };
    const kinds = Object.entries(RECORDINGS).map(async ([name, addresses]) => {
      try {
        this.buffers.set(name, await Promise.all(addresses.map(load)));
      } catch (problem) {
        console.warn(`The recording of the ${name} could not be loaded.`, problem);
      }
    });
    await Promise.all(kinds);
  }

  private closeWindLoop(context: AudioContext): void {
    const recorded = this.buffers.get('wind')?.[0];
    if (recorded === undefined) return;
    const data = toStandard(synth.loop(recorded.getChannelData(0), recorded.duration - WIND_OVERLAP, 1));
    const buffer = context.createBuffer(1, data.length, recorded.sampleRate);
    buffer.copyToChannel(data, 0);
    this.buffers.set('wind', [buffer]);
  }

  // Working out all sounds at once would freeze the page for a moment, so there is a pause after each kind.
  private async makeBuffers(context: AudioContext): Promise<void> {
    for (const [name, recipes] of Object.entries(RECIPES)) {
      const made = recipes.map((recipe) => {
        const data = recipe();
        const buffer = context.createBuffer(1, data.length, synth.RATE);
        buffer.copyToChannel(data, 0);
        return buffer;
      });
      this.buffers.set(name, made);
      await new Promise((resolve) => setTimeout(resolve));
    }
  }

  // Without all of the recordings there are no crickets.
  private createChorus(): Chorus | null {
    const lengths = CRICKETS.map(({ name, rate }) => (this.buffers.get(name) ?? []).map((phrase) => phrase.duration / rate));
    return lengths.every((phrases) => phrases.length > 0) ? new Chorus(this.rng, lengths) : null;
  }

  private addBed(name: string): void {
    const context = this.context!;
    const source = context.createBufferSource();
    // Without its recording, a bed plays a moment of silence.
    source.buffer = this.buffers.get(name)?.[0] ?? context.createBuffer(1, synth.RATE, synth.RATE);
    source.loop = true;
    const tone = context.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 16000;
    const gain = context.createGain();
    gain.gain.value = 0;
    const pan = context.createStereoPanner();
    source.connect(tone).connect(gain).connect(pan).connect(this.master!);
    source.start(0, this.rng.next() * source.buffer.duration);
    this.beds.set(name, { gain, pan, tone });
  }

  get ready(): boolean {
    return this.beds.size === BEDS.length;
  }

  setVolume(volume: number): void {
    this.volume = volume;
    if (this.master !== null) this.master.gain.setTargetAtTime(volume, this.context!.currentTime, 0.05);
  }

  pause(): void {
    this.paused = true;
    this.context?.suspend().catch(() => {});
  }

  resume(): void {
    this.paused = false;
    this.wake();
  }

  // ONE SHOT SOUNDS

  // Plays a sound at a place in the field. Reach is the distance at which it can no longer be heard.
  private playAt(name: string, x: number, z: number, level: number, reach: number, rate = 1, echo = 0): void {
    const away = distance(x, z, this.earX, this.earZ);
    if (away >= reach) return;
    const fade = (1 - away / reach) ** 1.7;
    const behind = Math.abs(angleDelta(this.earHeading, headingOf(x - this.earX, z - this.earZ))) > 1.9 && away > 2;
    const dull = lerp(14000, 1500, clamp(away / reach, 0, 1)) * (behind ? 0.6 : 1);
    this.play(name, level * fade, clamp((x - this.earX) / 13, -0.92, 0.92), dull, rate, echo * (0.4 + away / reach));
  }

  // Plays the call of an animal, which stays clear over a longer way than other sounds and gives a direction. The sound can
  // be another version of the same call.
  private call(name: CallName, x: number, z: number, amount: number, echo: number, sound: string = name): void {
    const away = distance(x, z, this.earX, this.earZ);
    const turn = angleDelta(this.earHeading, headingOf(x - this.earX, z - this.earZ));
    const pan = clamp((x - this.earX) / 13, -0.92, 0.92);
    if (away < CALLS[name].reach) this.sinceCall = 0;
    this.play(sound, callLevel(name, amount, away, turn), pan, callTone(name, away, turn), 1, echo);
  }

  // Most sounds are played a little higher or lower each time. One that has to fit the picture is not.
  private play(name: string, level: number, pan: number, dull: number, rate: number, echo: number, varied = true): void {
    const { context, master } = this;
    const choices = this.buffers.get(name);
    if (context === null || master === null || choices === undefined || level < 0.002) return;
    this.played[name] = (this.played[name] ?? 0) + 1;
    const source = context.createBufferSource();
    source.buffer = choices[this.rng.int(choices.length)]!;
    source.playbackRate.value = varied ? rate * this.rng.range(0.95, 1.05) : rate;
    const tone = context.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = dull;
    const gain = context.createGain();
    gain.gain.value = level;
    const panner = context.createStereoPanner();
    panner.pan.value = pan;
    source.connect(tone).connect(gain).connect(panner).connect(master);
    if (echo > 0 && this.echo !== null) {
      const send = context.createGain();
      send.gain.value = echo;
      gain.connect(send).connect(this.echo);
      source.onended = () => send.disconnect();
    }
    source.start();
  }

  private playHere(name: string, level: number, rate = 1): void {
    this.play(name, level, 0, 16000, rate, 0);
  }

  react(event: GameEvent): void {
    const { x, z, amount } = event;
    const onBoards = this.base !== null && floorAt(this.base, x, z) > 0;
    switch (event.kind) {
      case 'step':
        if (onBoards) return this.playHere('wood', 0.12 + amount * 0.5);
        return this.playHere(groundName(event), (0.12 + amount * 0.5) * (event.terrain === MUD ? OWN_MUD_LEVEL : 1));
      case 'whistle':
        return this.play('whistle', 0.5, 0, 16000, 1, 0.5);
      case 'lightOn':
        return this.playHere('click', 0.6);
      case 'lightOff':
        return this.playHere('clack', 0.6);
      case 'batteryEmpty':
        return this.playHere('clack', 0.7, 0.6);
      case 'bleat':
        return this.call('bleat', x, z, amount, 0.4);
      case 'goatStep':
        if (onBoards) return this.playAt('wood', x, z, (0.15 + amount * 0.55) * HOOF_ON_WOOD_LEVEL, 20, HOOF_ON_WOOD_RATE);
        if (event.terrain === MUD) return this.playAt('mud', x, z, (0.15 + amount * 0.55) * MUD_LEVEL, 20, GOAT_STEP_RATE);
        return this.playAt('hoof', x, z, 0.15 + amount * 0.55, 20);
      case 'bolt':
        return this.call('fright', x, z, 1, 0.4);
      case 'monsterStep':
        return this.playAt(groundName(event), x, z, (0.25 + amount * 0.85) * (event.terrain === MUD ? MUD_LEVEL : 1), event.terrain === TALL ? 26 : 17, MONSTER_STEP_RATE);
      case 'notice':
        return this.call('growl', x, z, amount, 0.6);
      case 'roar':
        return this.call('roar', x, z, 0.4 + amount * 0.6, 0.5, amount < 1 ? 'roarShort' : 'roar');
      case 'giveUp':
        return this.playAt('throat', x, z, 0.35, 30, 0.7, 0.4);
      case 'caught':
        return this.play('mauling', 2.6, 0, 16000, 1, 0.25, false);
      case 'won':
        return this.playHere('chime', 0.8);
      case 'wake':
      case 'join':
      case 'freeze':
      case 'goatHome':
        return;
    }
  }

  // CONTINUOUS SOUNDS

  // The field goes quiet when the monster is near. That silence is the earliest warning the player gets.
  // The gust is how strong the wind blows, from 0 to 1.
  update(sim: Simulation, dt: number, gust: number): void {
    const { player, monster } = sim;
    this.earX = player.x;
    this.earZ = player.z;
    this.earHeading = player.facing;
    this.base = sim.layout.base;
    if (!this.ready) return;
    const away = distance(player.x, player.z, monster.x, monster.z);
    const playing = sim.status === 'playing';
    const hunting = playing && monster.state === 'chase';
    this.hush = approach(this.hush, playing ? 1 - smoothstep(13, 30, away) : 0, dt * 0.55);
    this.dread = approach(this.dread, playing ? monsterDread(sim, away) : 0, dt * 0.8);
    this.sinceCall += dt;
    const dip = 1 - smoothstep(DIP_SECONDS * 0.5, DIP_SECONDS, this.sinceCall);
    // A stronger wind is also brighter, because it reaches the tips of the grass.
    this.setBed('wind', windLevel(gust, dip), 0, lerp(900, 7000, gust));
    this.insects!.gain.setTargetAtTime(insectLevel(this.hush, dip), this.context!.currentTime, 0.18);
    this.singInsects(dt, playing && sim.time > GECKO_QUIET_START);
    // A mimic holds its breath, but the insects still know.
    this.setPlaced('monsterBreath', monster.x, monster.z, playing && monster.state !== 'mimic' ? 0.75 : 0, 13);
    this.setBed('chase', hunting ? 0.5 * (1 - smoothstep(8, 40, away)) + 0.12 : 0, 0, 9000);
    this.setBed('ownBreath', playing && player.hidden ? breathLevel(this.dread) : 0, 0, 6000);
    this.beatHeart(dt, playing);
  }

  private singInsects(dt: number, geckoAllowed: boolean): void {
    const next = this.chorus?.update(dt) ?? null;
    if (next !== null) {
      const { name, pan, rate, level } = CRICKETS[next.cricket]!;
      this.playInsect(this.buffers.get(name)![next.phrase]!, level, pan, rate);
    }
    // The gecko waits while the monster is near, so its call never sounds like a warning.
    if (!geckoAllowed || this.hush > 0.05) return;
    this.untilGecko -= dt;
    if (this.untilGecko > 0) return;
    this.untilGecko = this.rng.range(GECKO_EVERY_MIN, GECKO_EVERY_MAX);
    const gecko = this.buffers.get('gecko')?.[0];
    if (gecko !== undefined) this.playInsect(gecko, 1.3, this.rng.range(-0.8, 0.8), 1);
  }

  private playInsect(buffer: AudioBuffer, level: number, pan: number, rate: number): void {
    const context = this.context!;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = context.createGain();
    gain.gain.value = level;
    const panner = context.createStereoPanner();
    panner.pan.value = pan;
    source.connect(gain).connect(panner).connect(this.insects!);
    source.start();
  }

  private beatHeart(dt: number, playing: boolean): void {
    this.untilHeartbeat -= dt;
    if (!playing || this.dread < 0.12 || this.untilHeartbeat > 0) return;
    this.untilHeartbeat = lerp(1.15, 0.46, this.dread);
    this.playHere('heart', 0.15 + this.dread * 0.6);
  }

  private setPlaced(name: string, x: number, z: number, level: number, reach: number): void {
    const away = distance(x, z, this.earX, this.earZ);
    const fade = Math.max(0, 1 - away / reach) ** 1.7;
    this.setBed(name, level * fade, clamp((x - this.earX) / 13, -0.9, 0.9), lerp(9000, 1200, clamp(away / reach, 0, 1)));
  }

  private setBed(name: string, level: number, pan: number, dull: number): void {
    const bed = this.beds.get(name)!;
    const now = this.context!.currentTime;
    bed.gain.gain.setTargetAtTime(level, now, 0.18);
    bed.pan.pan.setTargetAtTime(pan, now, 0.1);
    bed.tone.frequency.setTargetAtTime(dull, now, 0.1);
  }

  // For checks: how loud the mix is right now, and how loud the insects are.
  measure(): { level: number; insects: number; chase: number; wind: number } {
    const data = new Float32Array(2048);
    this.analyser?.getFloatTimeDomainData(data);
    const level = Math.sqrt(data.reduce((sum, value) => sum + value * value, 0) / data.length);
    const gainOf = (name: string) => this.beds.get(name)?.gain.gain.value ?? 0;
    return { level, insects: this.insects?.gain.value ?? 0, chase: gainOf('chase'), wind: gainOf('wind') };
  }
}

function groundName(event: GameEvent): string {
  if (event.terrain === TALL) return 'tall';
  return event.terrain === MUD ? 'mud' : 'short';
}

// How frightening the moment is, from 0 to 1.
export function monsterDread(sim: Simulation, away: number): number {
  const near = 1 - smoothstep(4, 24, away);
  const { state, warns } = sim.monster;
  if (state === 'chase' || warns) return Math.max(0.6, near);
  if (state === 'search') return near * 0.85;
  return state === 'investigate' ? near * 0.7 : near * 0.45;
}
