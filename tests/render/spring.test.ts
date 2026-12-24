import { describe, expect, it } from 'vitest';
import { Spring } from '../../src/render/bodies/spring.ts';

describe('a spring', () => {
  it('swings past its target and settles there', () => {
    const spring = new Spring(12, 0.4);
    let most = 0;

    for (let i = 0; i < 180; i++) most = Math.max(most, spring.follow(1, 1 / 60));
    expect(most).toBeGreaterThan(1.1);
    expect(spring.value).toBeCloseTo(1, 3);
  });

  it('moves the same at every frame rate, and stays calm in a very long frame', () => {
    const [often, seldom, once] = [new Spring(12, 0.4), new Spring(12, 0.4), new Spring(12, 0.4)];
    for (let i = 0; i < 48; i++) often.follow(1, 1 / 144);

    for (let i = 0; i < 10; i++) seldom.follow(1, 1 / 30);
    expect(often.value).toBeCloseTo(seldom.value, 6);
    expect(Math.abs(once.follow(1, 5))).toBeLessThan(1.01);
  });
});
