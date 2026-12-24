import { describe, expect, it } from 'vitest';
import { warningLevel } from '../../src/render/lens.ts';

describe('the warning at the edge of the screen', () => {
  it('shows while the monster comes to look, and more clearly while it chases', () => {
    expect(warningLevel('investigate', 15)).toBeGreaterThan(0.2);
    expect(warningLevel('stare', 15)).toBeGreaterThan(0.2);
    expect(warningLevel('chase', 15)).toBeGreaterThan(warningLevel('investigate', 15) * 1.3);
  });

  it('gets stronger as the monster gets closer', () => {
    const levels = [35, 25, 15, 5].map((away) => warningLevel('chase', away));
    for (let i = 1; i < levels.length; i++) expect(levels[i]!).toBeGreaterThan(levels[i - 1]!);
  });

  it('gives nothing away about a monster that is not hunting', () => {
    for (const state of ['wander', 'mimic', 'search'] as const) {
      expect(warningLevel(state, 5)).toBe(0);
    }
  });
});
