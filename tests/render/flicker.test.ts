import { describe, expect, it } from 'vitest';
import { batteryLight, Flicker } from '../../src/render/light/flicker.ts';
import { TALL } from '../../src/sim/field.ts';
import type { MonsterState } from '../../src/sim/monster.ts';
import type { Simulation } from '../../src/sim/simulation.ts';
import { type Patch, type SceneOptions, scene } from '../scene.ts';

const FRAME = 1 / 60;
const AT_IT = Math.PI / 2;
const AWAY = -Math.PI / 2;

// The flashlight points at the monster, which stands this many metres from the shepherd.
function aimedAt({
  night = 1,
  away = 6,
  state = 'chase' as MonsterState,
  ...options
}: SceneOptions & { away?: number; state?: MonsterState } = {}): Simulation {
  const sim = scene({
    ...options,
    night,
    player: { x: 50, z: 50 },
    monster: { x: 50 + away, z: 50 },
  });

  Object.assign(sim.player, { lightOn: true, facing: AT_IT });
  sim.monster.state = state;

  return sim;
}

// The light in every frame. Before each one, the scene can be changed.
function watch(
  sim: Simulation,
  seconds: number,
  { gentle = false, flicker = new Flicker(), change = (_: number) => {} } = {},
): number[] {
  const light: number[] = [];
  for (let i = 0; i < seconds / FRAME; i++) {
    change(i * FRAME);
    light.push(flicker.update(sim, i * FRAME, FRAME, gentle));
  }

  return light;
}

// When the light fails each time, in seconds. Between two times it has to come back to at least a
// third.
function failures(light: number[]): number[] {
  const starts: number[] = [];
  let on = true;

  light.forEach((now, i) => {
    if (on && now < 0.2) starts.push(i * FRAME);
    on = now < 0.2 ? false : now > 0.33 ? true : on;
  });

  return starts;
}

function mostInOneSecond(starts: number[]): number {
  return Math.max(
    0,
    ...starts.map((from) => starts.filter((at) => at >= from && at < from + 1).length),
  );
}

const secondsDark = (light: number[]) => light.filter((now) => now < 0.1).length * FRAME;

// When the light falls by at least a tenth of its strength, whatever causes it. It has to rise by
// as much before the next one.
function drops(light: number[]): number[] {
  const starts: number[] = [];
  let falling = false;
  let turn = light[0]!;

  light.forEach((now, i) => {
    if (falling ? now < turn : now > turn) {
      turn = now;
    } else if (!falling && now < turn * 0.9) {
      starts.push(i * FRAME);
      falling = true;
      turn = now;
    } else if (falling && now > turn * 1.1 + 0.02) {
      falling = false;
      turn = now;
    }
  });

  return starts;
}

describe('the flicker of the flashlight', () => {
  it.each(['wander', 'investigate', 'chase', 'search'] as const)(
    'comes as soon as the light points at the monster, in %s',
    (state) => {
      const light = watch(aimedAt({ state }), 10);
      expect(light[0]).toBeLessThan(0.05);
      expect(secondsDark(light.slice(0, 30))).toBeGreaterThan(0.2);
      expect(failures(light).length).toBeGreaterThan(12);
    },
  );

  it.each([1, 8, 13, 16, 19])(
    'comes at every distance where the red eyes can be seen, such as %s metres',
    (away) => {
      const light = watch(aimedAt({ away }), 60);
      expect(secondsDark(light.slice(0, 40))).toBeGreaterThan(0.3);
      expect(secondsDark(light) / 60).toBeGreaterThan(0.3);
    },
  );

  it('comes at a monster that roams only as far as its white eyes can be seen', () => {
    expect(failures(watch(aimedAt({ state: 'wander', away: 12 }), 5)).length).toBeGreaterThan(5);
    expect(failures(watch(aimedAt({ state: 'wander', away: 16 }), 5))).toHaveLength(0);
  });

  it('comes through tall grass, but not through a rock', () => {
    const grass: Patch[] = [{ x: 57, z: 50, radius: 3, terrain: TALL }];
    expect(failures(watch(aimedAt({ away: 12, patches: grass }), 5)).length).toBeGreaterThan(5);
    expect(failures(watch(aimedAt({ away: 12, rocks: [{ x: 56, z: 50, r: 1 }] }), 5))).toHaveLength(
      0,
    );
  });

  it('does not come with the growl or in a chase when the light points somewhere else', () => {
    for (const state of ['chase', 'investigate', 'search'] as const) {
      const sim = aimedAt({ state });
      sim.player.facing = AWAY;
      sim.monster.growl = 0.5;

      expect(watch(sim, 10).every((light) => light === 1)).toBe(true);
    }
  });

  it('does not give away a monster that pretends to be a goat', () => {
    expect(watch(aimedAt({ state: 'mimic' }), 10).every((light) => light === 1)).toBe(true);
  });

  it('leaves the shepherd in the dark for a good part of the time, but never for long', () => {
    for (const away of [2, 6, 12]) {
      const light = watch(aimedAt({ away }), 120);
      expect(secondsDark(light) / 120).toBeGreaterThan(0.35);
      expect(light.filter((now) => now > 0.5).length / light.length).toBeGreaterThan(0.3);

      let length = 0;
      for (const now of light) {
        length = now < 0.5 ? length + 1 : 0;
        expect(length * FRAME).toBeLessThan(0.72);
      }
    }
  });

  it('comes back with a different strength', () => {
    const light = watch(aimedAt(), 30);
    const strengths = new Set(
      light.filter((now, i) => now > 0.5 && now === light[i - 1]).map((now) => now.toFixed(3)),
    );
    expect(strengths.size).toBeGreaterThan(15);
  });

  it('fails more often when the monster is close', () => {
    const count = (away: number) => failures(watch(aimedAt({ away }), 300)).length;
    expect(count(3)).toBeGreaterThan(count(18) * 1.1);
  });

  it('never fails more than three times in a second, however close the monster is', () => {
    for (const away of [1, 4, 12]) {
      expect(mostInOneSecond(failures(watch(aimedAt({ away }), 600)))).toBeLessThanOrEqual(3);
    }
  });

  it('keeps to that when the light sweeps over the monster all the time, and with an empty battery', () => {
    const sim = aimedAt({ night: 5, away: 3 });
    for (const speed of [2.3, 9, 25]) {
      const light = watch(sim, 200, {
        change: (time) => (sim.player.facing = Math.sin(time * speed) > 0 ? AT_IT : AWAY),
      });
      expect(failures(light).length).toBeGreaterThan(50);
      expect(mostInOneSecond(failures(light))).toBeLessThanOrEqual(3);
    }

    sim.player.battery = 0.02;
    for (const speed of [0.7, 2.3, 9]) {
      const both = watch(sim, 200, {
        change: (time) => (sim.player.facing = Math.sin(time * speed) > 0 ? AT_IT : AWAY),
      });
      expect(drops(both).length).toBeGreaterThan(150);
      expect(mostInOneSecond(drops(both))).toBeLessThanOrEqual(3);
    }
  });

  it('is steady again a moment after the light has left the monster, and fails at once when it comes back', () => {
    const sim = aimedAt();
    const flicker = new Flicker();

    watch(sim, 5, { flicker });
    sim.player.facing = AWAY;

    const after = watch(sim, 3, { flicker });
    expect(after.slice(Math.ceil(1.1 / FRAME)).every((light) => light === 1)).toBe(true);
    sim.player.facing = AT_IT;

    expect(secondsDark(watch(sim, 0.5, { flicker }))).toBeGreaterThan(0.2);
  });

  it('is off while the flashlight is off, and during the mauling', () => {
    const dark = aimedAt();
    dark.player.lightOn = false;

    expect(watch(dark, 2).every((light) => light === 1)).toBe(true);
    const over = aimedAt({ state: 'chase' });

    over.status = 'caught';
    expect(watch(over, 2).every((light) => light === 1)).toBe(true);
  });

  it('tells how far the light has failed, without the battery', () => {
    const sim = aimedAt({ night: 5 });
    sim.player.battery = 0.02;

    const flicker = new Flicker();
    watch(sim, 0.1, { flicker });

    expect(flicker.out).toBeGreaterThan(0.95);
    sim.player.facing = AWAY;
    watch(sim, 2, { flicker });

    expect(flicker.out).toBe(0);

    // Only a little is left of it, because the battery is low.
    expect(flicker.dark).toBeLessThan(0.9);
  });

  it('only sinks slowly with reduced motion', () => {
    const light = watch(aimedAt({ away: 3 }), 30, { gentle: true });
    for (let i = 1; i < light.length; i++) {
      expect(Math.abs(light[i]! - light[i - 1]!)).toBeLessThan(0.03);
    }

    expect(Math.min(...light)).toBeLessThan(0.3);
    expect(Math.max(...light.slice(120))).toBeLessThan(0.35);
  });
});

describe('the flicker of a weak battery', () => {
  // The light points away from the monster, with this much left in the battery.
  function weak(battery: number, night = 5): Simulation {
    const sim = aimedAt({ night });
    Object.assign(sim.player, { battery, facing: AWAY });
    return sim;
  }

  it('comes only when the battery is low, and only on nights where it runs out', () => {
    expect(new Set(watch(weak(0.35), 30)).size).toBe(1);
    expect(watch(weak(0.05, 4), 30).every((light) => light === 1)).toBe(true);
    expect(drops(watch(weak(0.25), 30)).length).toBeGreaterThan(5);
  });

  it('comes more often and gets deeper until the battery is empty', () => {
    const [early, middle, late] = [0.27, 0.15, 0.02].map((battery) => {
      const light = watch(weak(battery), 120);
      return { count: drops(light).length, deepest: Math.min(...light) / batteryLight(battery) };
    });

    expect(middle!.count).toBeGreaterThan(early!.count * 1.3);
    expect(late!.count).toBeGreaterThan(middle!.count * 1.5);
    expect(late!.deepest).toBeLessThan(middle!.deepest);
    expect(middle!.deepest).toBeLessThan(early!.deepest);
  });

  it('is easy to see, but never leaves the shepherd in the dark like the monster does', () => {
    for (const battery of [0.25, 0.1, 0.01]) {
      const flicker = new Flicker();
      let darkest = 0;

      const change = () => {
        darkest = Math.max(darkest, flicker.dark);
        expect(flicker.out).toBe(0);
      };

      const light = watch(weak(battery), 120, { flicker, change }).map(
        (now) => now / batteryLight(battery),
      );

      expect(darkest).toBeGreaterThan(0.45);
      expect(darkest).toBeLessThan(0.92);
      expect(Math.min(...light)).toBeLessThan(0.45);
      expect(Math.min(...light)).toBeGreaterThan(0.03);
    }
  });

  it('never dips more than three times in a second while the battery runs down', () => {
    const sim = weak(0.3);
    for (let i = 0; i < 20; i++) {
      const light = watch(sim, 22, {
        change: (time) => (sim.player.battery = Math.max(0, 0.3 - time / 75)),
      });
      expect(drops(light).length).toBeGreaterThan(12);
      expect(mostInOneSecond(drops(light))).toBeLessThanOrEqual(3);
    }
  });

  it('makes room for the monster', () => {
    const sim = weak(0.02);
    const flicker = new Flicker();

    watch(sim, 10, { flicker });
    sim.player.facing = AT_IT;

    expect(secondsDark(watch(sim, 1, { flicker }))).toBeGreaterThan(0.3);
    expect(flicker.out).toBeGreaterThanOrEqual(0);
  });

  it('only dims the light with reduced motion', () => {
    const sim = weak(0.05);
    expect(watch(sim, 20, { gentle: true }).every((light) => light === batteryLight(0.05))).toBe(
      true,
    );
  });
});
