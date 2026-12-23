import { describe, expect, it } from 'vitest';
import { breathLevel, loudnessOf, toStandard, windLevel } from '../src/audio/loudness.ts';
import * as synth from '../src/audio/synth.ts';

const ONE_SHOTS: Record<string, () => Float32Array> = {
  whistle: synth.whistle,
  stepShort: () => synth.stepShort(1),
  stepTall: () => synth.stepTall(5),
  stepMud: () => synth.stepMud(9),
  hoof: () => synth.hoof(1),
  clickOn: () => synth.click(false),
  clickOff: () => synth.click(true),
  heartbeat: synth.heartbeat,
  scream: synth.scream,
  throatClicks: synth.throatClicks,
  caught: synth.caught,
  homeChime: synth.homeChime,
  echoTail: synth.echoTail,
};

const LOOPS: Record<string, () => Float32Array> = {
  chase: synth.chaseLoop,
  monsterBreath: () => synth.breathLoop(61, 420, 900, 2.4, 0.75),
  ownBreath: () => synth.breathLoop(62, 1300, 2100, 3.1, 0.12),
};

function loudness(data: Float32Array): number {
  return Math.sqrt(data.reduce((sum, value) => sum + value * value, 0) / data.length);
}

// Counts how often the signal changes sign, which is a simple measure of how high it sounds. Silence is left out.
function brightness(data: Float32Array): number {
  let crossings = 0;
  let sounding = 0;
  for (let i = 1; i < data.length; i++) {
    if (Math.abs(data[i]!) + Math.abs(data[i - 1]!) < 0.004) continue;
    sounding++;
    if (data[i]! >= 0 !== data[i - 1]! >= 0) crossings++;
  }
  return (crossings / 2 / sounding) * synth.RATE;
}

describe('synthesised sounds', () => {
  it.each(Object.entries({ ...ONE_SHOTS, ...LOOPS }))('%s is audible and never too loud', (_, make) => {
    const data = make();
    expect(data.every(Number.isFinite)).toBe(true);
    expect(data.reduce((peak, value) => Math.max(peak, Math.abs(value)), 0)).toBeLessThanOrEqual(1);
    expect(loudness(data)).toBeGreaterThan(0.01);
  });

  it.each(Object.entries(ONE_SHOTS))('%s starts and ends in silence, so it does not click', (_, make) => {
    const data = make();
    expect(Math.abs(data[0]!)).toBeLessThan(0.02);
    expect(Math.abs(data.at(-1)!)).toBeLessThan(0.02);
  });

  it.each(Object.entries(LOOPS))('%s repeats without a jump', (_, make) => {
    const data = make();
    let largest = 0;
    for (let i = 1; i < data.length; i++) largest = Math.max(largest, Math.abs(data[i]! - data[i - 1]!));
    expect(Math.abs(data[0]! - data.at(-1)!)).toBeLessThanOrEqual(largest * 1.05 + 0.01);
  });

  it('sounds as high or as low as it should', () => {
    expect(brightness(synth.whistle())).toBeGreaterThan(1300);
    expect(brightness(synth.heartbeat())).toBeLessThan(90);
    expect(brightness(synth.stepTall(5))).toBeGreaterThan(brightness(synth.stepMud(9)));
  });
});

describe('the breath of the shepherd', () => {
  it('is silent when nothing is near, and stays quieter than the wind when the monster is', () => {
    const breath = LOOPS.ownBreath!();
    const wind = loudnessOf(toStandard(Float32Array.from(breath))) * windLevel(0.5, 0);
    expect(breathLevel(0)).toBe(0);
    expect(breathLevel(1)).toBeGreaterThan(0);
    expect(loudnessOf(breath) * breathLevel(1)).toBeLessThan(wind);
  });
});
