// SOUND SYNTHESIS
// Every sound in the game is worked out here as plain numbers, so there are no audio files to load. Each function
// returns samples between -1 and 1. Sounds that loop end where they began.

import { Rng } from '../sim/rng.ts';

export const RATE = 32000;
const TURN = Math.PI * 2;

type Shape = (t: number) => number;

function samples(seconds: number): Float32Array<ArrayBuffer> {
  return new Float32Array(Math.round(seconds * RATE));
}

// BUILDING BLOCKS

class Filter {
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;
  private b0 = 0;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private readonly kind: 'low' | 'high' | 'band';

  constructor(kind: 'low' | 'high' | 'band', frequency: number, sharpness = 0.8) {
    this.kind = kind;
    this.tune(frequency, sharpness);
  }

  tune(frequency: number, sharpness: number): void {
    const w = (TURN * Math.min(frequency, RATE * 0.45)) / RATE;
    const alpha = Math.sin(w) / (2 * sharpness);
    const cos = Math.cos(w);
    const a0 = 1 + alpha;
    if (this.kind === 'band') {
      this.b0 = alpha / a0;
      this.b1 = 0;
      this.b2 = -alpha / a0;
    } else {
      const edge = this.kind === 'low' ? 1 - cos : 1 + cos;
      this.b0 = this.b2 = edge / 2 / a0;
      this.b1 = (this.kind === 'low' ? edge : -edge) / a0;
    }
    this.a1 = (-2 * cos) / a0;
    this.a2 = (1 - alpha) / a0;
  }

  run(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

// Goes up, stays, and comes down again. All values are in seconds.
function swell(length: number, attack: number, release: number): Shape {
  return (t) => Math.min(1, t / attack) * Math.min(1, Math.max(0, (length - t) / release));
}

function saw(phase: number): number {
  return 2 * (phase - Math.floor(phase + 0.5));
}

function glide(points: readonly (readonly [number, number])[]): Shape {
  return (t) => {
    for (let i = 1; i < points.length; i++) {
      const [t1, v1] = points[i]!;
      const [t0, v0] = points[i - 1]!;
      if (t <= t1) return v0 + (v1 - v0) * Math.max(0, (t - t0) / (t1 - t0));
    }
    return points.at(-1)![1];
  };
}

// Scales a sound so its loudest point has the given height, and softens its first and last moments.
function finish(out: Float32Array<ArrayBuffer>, peak: number, looped = false): Float32Array<ArrayBuffer> {
  let loudest = 1e-6;
  for (const value of out) loudest = Math.max(loudest, Math.abs(value));
  const edge = looped ? 0 : Math.min(160, out.length / 8);
  for (let i = 0; i < out.length; i++) {
    const soft = edge === 0 ? 1 : Math.min(1, i / edge, (out.length - 1 - i) / edge);
    out[i] = (out[i]! / loudest) * peak * soft;
  }
  return out;
}

// Blends the end of a longer sound into its beginning, so it can repeat without a seam.
function loop(source: Float32Array, seconds: number, peak: number): Float32Array<ArrayBuffer> {
  const out = samples(seconds);
  const overlap = source.length - out.length;
  for (let i = 0; i < out.length; i++) {
    const t = Math.min(1, i / overlap);
    const tail = i < overlap ? source[out.length + i]! * Math.cos((t * Math.PI) / 2) : 0;
    out[i] = source[i]! * Math.sin((t * Math.PI) / 2) + tail;
  }
  return finish(out, peak, true);
}

// ANIMALS

// A bleat is a buzzing voice with a fast shake in loudness and pitch. The shake grows towards the end.
export function bleat(seed: number, pitch: number, seconds: number, fear = 0): Float32Array<ArrayBuffer> {
  const rng = new Rng(seed);
  const out = samples(seconds);
  const formants = [new Filter('band', 640, 4), new Filter('band', 1650, 6), new Filter('band', 2700, 7)];
  const mouth = new Filter('low', 500, 0.7);
  const envelope = swell(seconds, 0.05, 0.2);
  const contour = glide([[0, 0.88], [seconds * 0.25, 1.06], [seconds * 0.7, 1], [seconds, 0.8]]);
  const shakeRate = 8.2 + fear * 3 + rng.next();
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    const shake = Math.sin(TURN * shakeRate * t);
    const depth = 0.25 + 0.55 * Math.min(1, (t / seconds) * 1.6);
    phase += (pitch * contour(t) * (1 + shake * 0.045 + (rng.next() - 0.5) * 0.02)) / RATE;
    const voice = saw(phase) * 0.8 + (rng.next() - 0.5) * (0.28 + fear * 0.4);
    // The mouth is closed for the first moment, which gives the sound its m.
    mouth.tune(420 + 5200 * Math.min(1, Math.max(0, (t - 0.05) / 0.09)), 0.7);
    const shaped = mouth.run(voice);
    const sung = formants[0]!.run(shaped) * 1.5 + formants[1]!.run(shaped) * 1.1 + formants[2]!.run(shaped) * 0.5;
    out[i] = sung * envelope(t) * (1 - depth * (0.5 + 0.5 * shake));
  }
  return finish(out, 0.8);
}

export function bell(seed: number): Float32Array<ArrayBuffer> {
  const rng = new Rng(seed);
  const out = samples(1.3);
  const base = 830 * (0.96 + rng.next() * 0.08);
  const partials = [[1, 1, 3.2], [2.04, 0.7, 4.5], [2.77, 0.55, 6], [3.95, 0.35, 9], [5.6, 0.22, 14]] as const;
  const strikes = [[0, 1], [0.11 + rng.next() * 0.05, 0.55]] as const;
  for (const [start, force] of strikes) {
    for (let i = Math.round(start * RATE); i < out.length; i++) {
      const t = i / RATE - start;
      let sum = (rng.next() - 0.5) * Math.exp(-t * 260) * 0.8;
      for (const [ratio, level, fade] of partials) sum += Math.sin(TURN * base * ratio * t) * level * Math.exp(-t * fade);
      out[i]! += sum * force;
    }
  }
  return finish(out, 0.6);
}

// THE SHEPHERD

// Two rising calls, the way a shepherd whistles for a flock.
export function whistle(): Float32Array<ArrayBuffer> {
  const rng = new Rng(3);
  const out = samples(0.95);
  const pitch = glide([[0, 1450], [0.16, 1950], [0.32, 1880], [0.4, 1500], [0.62, 2350], [0.8, 2250], [0.95, 1900]]);
  const breath = new Filter('band', 2000, 3);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    phase += pitch(t) / RATE;
    const gap = t > 0.33 && t < 0.42 ? 0.12 : 1;
    const tone = Math.sin(TURN * phase) + Math.sin(TURN * phase * 2) * 0.08;
    out[i] = (tone + breath.run(rng.next() - 0.5) * 0.9) * gap * swell(0.95, 0.03, 0.12)(t);
  }
  return finish(out, 0.55);
}

export function stepShort(seed: number): Float32Array<ArrayBuffer> {
  return brushed(seed, 0.16, 900, 0.8, 95);
}

export function stepTall(seed: number): Float32Array<ArrayBuffer> {
  return brushed(seed, 0.42, 2600, 0.25, 80);
}

// Grass is many tiny rubs that start and stop at random, over a dull thud from the foot.
function brushed(seed: number, seconds: number, tone: number, thud: number, thudPitch: number): Float32Array<ArrayBuffer> {
  const rng = new Rng(seed);
  const out = samples(seconds);
  const hiss = new Filter('band', tone, 0.7);
  const air = new Filter('high', tone * 0.7, 0.7);
  let rub = 0;
  let target = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    if (i % 190 === 0) target = rng.next() ** 2;
    rub += (target - rub) * 0.02;
    const noise = air.run(hiss.run(rng.next() - 0.5));
    const envelope = Math.min(1, t / 0.03) * Math.exp((-t * 4.2) / seconds);
    out[i] = noise * rub * envelope * 6 + Math.sin(TURN * thudPitch * t) * Math.exp(-t * 42) * thud * 0.25;
  }
  return finish(out, 0.7);
}

export function stepMud(seed: number): Float32Array<ArrayBuffer> {
  const rng = new Rng(seed);
  const seconds = 0.36;
  const out = samples(seconds);
  const wet = new Filter('band', 480, 1.6);
  const suck = 0.17 + rng.next() * 0.05;
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    // First the foot sinks in, then the mud lets go of it with a small pop.
    wet.tune(t < suck ? 620 - t * 1700 : 380 + (t - suck) * 3800, 2.2);
    const sink = Math.exp(-t * 16);
    const pull = t > suck ? Math.exp(-(t - suck) * 26) * 0.9 : 0;
    phase += (t > suck ? 170 + (t - suck) * 1500 : 120) / RATE;
    const bubbles = rng.next() < 0.004 ? 2.5 : 1;
    out[i] = wet.run((rng.next() - 0.5) * bubbles) * (sink + pull) * 3 + Math.sin(TURN * phase) * (sink * 0.16 + pull * 0.2);
  }
  return finish(out, 0.75);
}

export function hoof(seed: number): Float32Array<ArrayBuffer> {
  const rng = new Rng(seed);
  const out = samples(0.1);
  const dull = new Filter('low', 700, 0.8);
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    out[i] = dull.run(rng.next() - 0.5) * Math.exp(-t * 55) + Math.sin(TURN * 140 * t) * Math.exp(-t * 60) * 0.5;
  }
  return finish(out, 0.55);
}

export function click(low: boolean): Float32Array<ArrayBuffer> {
  const rng = new Rng(low ? 5 : 6);
  const out = samples(0.06);
  const body = new Filter('band', low ? 1500 : 2500, 2.5);
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    const second = t > 0.018 ? Math.exp(-(t - 0.018) * 420) * 0.6 : 0;
    out[i] = body.run((rng.next() - 0.5) * (Math.exp(-t * 520) + second));
  }
  return finish(out, 0.45);
}

export function heartbeat(): Float32Array<ArrayBuffer> {
  const out = samples(0.5);
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    for (const [start, force] of [[0, 1], [0.19, 0.7]] as const) {
      if (t < start) continue;
      const s = t - start;
      out[i]! += Math.sin(TURN * (62 - s * 70) * s) * Math.exp(-s * 21) * Math.min(1, s / 0.008) * force;
    }
  }
  return finish(out, 0.9);
}

// Shaky breathing through the nose, heard while hiding.
export function breathLoop(seed: number, low: number, high: number, cycle: number, rasp: number): Float32Array<ArrayBuffer> {
  const rng = new Rng(seed);
  const out = samples(cycle);
  const inward = new Filter('band', high, 1.4);
  const outward = new Filter('band', low, 1.1);
  for (let i = 0; i < out.length; i++) {
    const at = i / out.length;
    const noise = rng.next() - 0.5;
    const drawIn = at > 0.04 && at < 0.4 ? Math.sin(((at - 0.04) / 0.36) * Math.PI) ** 1.5 : 0;
    const letOut = at > 0.48 && at < 0.95 ? Math.sin(((at - 0.48) / 0.47) * Math.PI) ** 0.8 : 0;
    const rough = 1 - rasp * (0.5 + 0.5 * Math.sin((TURN * 27 * i) / RATE + Math.sin((TURN * 3 * i) / RATE) * 2));
    out[i] = (inward.run(noise) * drawIn * 0.8 + outward.run(noise) * letOut * 1.3) * rough;
  }
  return finish(out, 0.7, true);
}

// THE MONSTER

// It starts as a bleat that is almost right, and tears open into something else.
export function scream(): Float32Array<ArrayBuffer> {
  const rng = new Rng(66);
  const seconds = 1.7;
  const out = samples(seconds);
  const pitch = glide([[0, 240], [0.28, 270], [0.45, 640], [0.85, 830], [1.3, 520], [seconds, 210]]);
  const formants = [new Filter('band', 800, 2.5), new Filter('band', 1900, 3), new Filter('band', 3200, 4)];
  let phase = 0;
  let second = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    const torn = Math.min(1, Math.max(0, (t - 0.28) / 0.25));
    const rough = Math.sin(TURN * 73 * t) * 0.16 * torn;
    phase += (pitch(t) * (1 + rough + (rng.next() - 0.5) * 0.12 * torn)) / RATE;
    second += (pitch(t) * 1.47) / RATE;
    const voice = saw(phase) + saw(second) * 0.6 * torn + (rng.next() - 0.5) * (0.3 + torn * 1.3);
    const sung = formants[0]!.run(voice) * 1.3 + formants[1]!.run(voice) * 1.2 + formants[2]!.run(voice) * 0.7;
    const shake = 1 - (1 - torn * 0.7) * 0.6 * (0.5 + 0.5 * Math.sin(TURN * 9 * t));
    out[i] = Math.tanh(sung * 2.4) * shake * swell(seconds, 0.04, 0.5)(t);
  }
  return finish(out, 0.95);
}

// Dry clicks in the throat, for the moment it notices something far away.
export function throatClicks(): Float32Array<ArrayBuffer> {
  const rng = new Rng(8);
  const out = samples(1.1);
  const throat = new Filter('band', 430, 3);
  const mouth = new Filter('band', 1250, 4);
  let next = 0;
  let pulse = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    if (t >= next) {
      pulse = 1;
      next = t + 0.034 + t * 0.045 + rng.next() * 0.012;
    }
    pulse *= 0.985;
    const noise = (rng.next() - 0.5) * pulse;
    out[i] = (throat.run(noise) * 2 + mouth.run(noise)) * swell(1.1, 0.05, 0.4)(t);
  }
  return finish(out, 0.7);
}

export function chaseLoop(): Float32Array<ArrayBuffer> {
  const seconds = 4;
  const source = samples(seconds + 0.6);
  const rng = new Rng(12);
  const dark = new Filter('low', 260, 0.9);
  const thin = new Filter('band', 620, 5);
  for (let i = 0; i < source.length; i++) {
    const t = i / RATE;
    const throb = 0.55 + 0.45 * Math.sin(TURN * 2 * t - 1.2) ** 3;
    const low = saw(41 * t) + saw(43.25 * t) + saw(61.5 * t) * 0.5;
    const high = Math.sin(TURN * 311 * t) + Math.sin(TURN * 329.5 * t) + Math.sin(TURN * 466 * t) * 0.6;
    source[i] = dark.run(low) * throb + high * 0.06 * (0.6 + 0.4 * Math.sin(TURN * 0.5 * t)) + thin.run(rng.next() - 0.5) * 0.5;
  }
  return loop(source, seconds, 0.8);
}

export function caught(): Float32Array<ArrayBuffer> {
  const rng = new Rng(13);
  const seconds = 2.2;
  const out = samples(seconds);
  const tear = new Filter('band', 1100, 0.8);
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    tear.tune(400 + 2600 * Math.exp(-t * 5), 0.9);
    const boom = Math.sin(TURN * (34 + 60 * Math.exp(-t * 9)) * t) * Math.exp(-t * 2.3);
    const rip = tear.run(rng.next() - 0.5) * Math.exp(-t * 4.5) * 5;
    out[i] = Math.tanh(boom * 1.6 + rip);
  }
  return finish(out, 0.95);
}

// SURROUNDINGS

export function windLoop(): Float32Array<ArrayBuffer> {
  const seconds = 9;
  const source = samples(seconds + 1.5);
  const rng = new Rng(21);
  const low = new Filter('band', 260, 0.6);
  const leaves = new Filter('band', 1500, 0.7);
  for (let i = 0; i < source.length; i++) {
    const t = i / RATE;
    const gust = 0.6 + 0.25 * Math.sin((TURN * t * 2) / seconds) + 0.15 * Math.sin((TURN * t * 5) / seconds + 1);
    const noise = rng.next() - 0.5;
    source[i] = low.run(noise) * gust * 2 + leaves.run(noise) * gust ** 3 * 0.35;
  }
  return loop(source, seconds, 0.6);
}

// A few crickets, each with its own pitch and its own rhythm.
export function cricketLoop(seed: number, seconds: number): Float32Array<ArrayBuffer> {
  const rng = new Rng(seed);
  const out = samples(seconds);
  for (let voice = 0; voice < 4; voice++) {
    const pitch = 3700 + rng.next() * 1500;
    const chirps = Math.round(seconds * (1 + rng.next() * 1.3));
    const level = 0.35 + rng.next() * 0.65;
    const offset = rng.next() / chirps;
    for (let chirp = 0; chirp < chirps; chirp++) {
      const start = (chirp / chirps + offset) * seconds;
      for (let pulse = 0; pulse < 3 + (voice % 2); pulse++) addPulse(out, start + pulse * 0.034, 0.024, pitch, level);
    }
  }
  return finish(out, 0.5, true);
}

function addPulse(out: Float32Array, start: number, length: number, pitch: number, level: number): void {
  const first = Math.round(start * RATE);
  const count = Math.round(length * RATE);
  for (let i = 0; i < count; i++) {
    const t = i / RATE;
    // Going round the end keeps the loop free of cut off chirps.
    out[(first + i) % out.length]! += Math.sin(TURN * pitch * t) * Math.sin((i / count) * Math.PI) ** 2 * level;
  }
}

export function fireLoop(): Float32Array<ArrayBuffer> {
  const seconds = 5;
  const source = samples(seconds + 0.5);
  const rng = new Rng(31);
  const roar = new Filter('low', 320, 0.7);
  const snap = new Filter('band', 2400, 1.5);
  let pop = 0;
  for (let i = 0; i < source.length; i++) {
    if (rng.next() < 0.00032) pop = 0.4 + rng.next();
    pop *= 0.993;
    const noise = rng.next() - 0.5;
    source[i] = roar.run(noise) * 0.9 + snap.run(noise) * pop * 3;
  }
  return loop(source, seconds, 0.6);
}

// Three soft bells over a warm chord, for a night that ended well.
export function homeChime(): Float32Array<ArrayBuffer> {
  const seconds = 4.2;
  const out = samples(seconds);
  const chord = [146.8, 220, 293.7, 370];
  const bells = [[0.1, 587.3], [0.55, 740], [1.05, 880]] as const;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    let sum = 0;
    for (const note of chord) sum += Math.sin(TURN * note * t + Math.sin(TURN * 4.5 * t) * 0.2) * 0.12;
    sum *= swell(seconds, 0.9, 2.4)(t);
    for (const [start, note] of bells) {
      if (t < start) continue;
      const s = t - start;
      sum += (Math.sin(TURN * note * s) + Math.sin(TURN * note * 2.76 * s) * 0.3 * Math.exp(-s * 5)) * Math.exp(-s * 2.1) * 0.3;
    }
    out[i] = sum;
  }
  return finish(out, 0.6);
}

export function echoTail(): Float32Array<ArrayBuffer> {
  const rng = new Rng(41);
  const seconds = 1.8;
  const out = samples(seconds);
  const dull = new Filter('low', 1700, 0.7);
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    out[i] = dull.run(rng.next() - 0.5) * Math.exp(-t * 3.4) * Math.min(1, t / 0.02);
  }
  return finish(out, 0.5);
}
