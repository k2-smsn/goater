import { describe, expect, it } from 'vitest';
import { Chorus, CRICKETS, LONGEST_REST } from '../../src/audio/chorus.ts';
import { insectLevel } from '../../src/audio/loudness.ts';
import { Rng } from '../../src/sim/rng.ts';

const LENGTHS = [
  [4, 2],
  [3.5, 2.8],
  [2.6, 4.2],
];

const STEP = 1 / 60;

function sing(seconds: number): { cricket: number; start: number; end: number }[] {
  const chorus = new Chorus(new Rng(5), LENGTHS);
  const songs: { cricket: number; start: number; end: number }[] = [];

  for (let time = 0; time < seconds; time += STEP) {
    const next = chorus.update(STEP);
    if (next !== null) {
      songs.push({
        cricket: next.cricket,
        start: time,
        end: time + LENGTHS[next.cricket]![next.phrase]!,
      });
    }
  }

  return songs;
}

describe('the crickets', () => {
  const songs = sing(600);

  it('sing one at a time and take turns', () => {
    for (let i = 1; i < songs.length; i++) {
      expect(songs[i]!.start).toBeGreaterThan(songs[i - 1]!.end);
      expect(songs[i]!.cricket).not.toBe(songs[i - 1]!.cricket);
    }

    expect(new Set(songs.map((song) => song.cricket)).size).toBe(CRICKETS.length);
  });

  it('never rest for so long that it sounds like a warning', () => {
    for (let i = 1; i < songs.length; i++) {
      expect(songs[i]!.start - songs[i - 1]!.end).toBeLessThanOrEqual(LONGEST_REST + STEP * 2);
    }
  });

  it('go silent when the monster is near, but not when a goat calls', () => {
    expect(insectLevel(1, 0)).toBe(0);
    expect(insectLevel(0, 1)).toBeGreaterThan(insectLevel(0, 0) * 0.4);
  });
});
