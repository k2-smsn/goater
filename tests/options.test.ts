import { describe, expect, it } from 'vitest';
import { readOptions } from '../src/options.ts';

const read = (address: string) => readOptions(new URLSearchParams(address));

describe('switches in the address', () => {
  it('do nothing without debug', () => {
    expect(read('seed=4&night=9&speed=3&start=1&fixed=1&quality=high')).toEqual(read(''));
  });

  it('are read with debug', () => {
    expect(read('debug=1&seed=4&night=9&speed=3&start=1&fixed=1')).toMatchObject({
      seed: 4,
      night: 9,
      speed: 3,
      skipTitle: true,
      fixedResolution: true,
    });

    expect(read('debug&quality=high&aa=0').quality).toMatchObject({
      maxRatio: 1.5,
      antialias: false,
    });
  });

  it.each(['seed=x&night=&speed=NaN', 'seed=Infinity&night=1e999&speed=-Infinity'])(
    'leave out what is not a number: %s',
    (address) => {
      expect(read(`debug=1&${address}`)).toMatchObject({ seed: null, night: null, speed: 1 });
    },
  );

  it('stay within what the game can play', () => {
    expect(read('debug=1&seed=-5&night=-3.5&speed=1000')).toMatchObject({
      seed: 0,
      night: 1,
      speed: 50,
    });

    expect(read('debug=1&night=2.9').night).toBe(2);
  });
});
