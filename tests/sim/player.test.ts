import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/config.ts';
import { MUD, SHORT, TALL, type Terrain } from '../../src/sim/field.ts';
import { kinds, parkMonster, run, scene } from '../scene.ts';

function walkOver(terrain: Terrain, input = {}) {
  const sim = scene({ patches: [{ x: 50, z: 50, radius: 30, terrain }] });
  parkMonster(sim);
  run(sim, 0.5, { moveX: 1, ...input });

  const from = sim.player.x;
  run(sim, 2, { moveX: 1, ...input });

  return { sim, speed: (sim.player.x - from) / 2 };
}

describe('the player', () => {
  it('runs faster than walking and walks faster than crouching', () => {
    const run2 = walkOver(SHORT, { run: true }).speed;
    const walk = walkOver(SHORT).speed;
    const crouch = walkOver(SHORT, { crouch: true }).speed;

    expect(run2).toBeCloseTo(CONFIG.player.runSpeed, 1);
    expect(walk).toBeCloseTo(CONFIG.player.walkSpeed, 1);
    expect(crouch).toBeCloseTo(CONFIG.player.crouchSpeed, 1);
  });

  it('is slowed by tall grass and more by mud', () => {
    const open = walkOver(SHORT).speed;
    const tall = walkOver(TALL).speed;
    const mud = walkOver(MUD).speed;

    expect(tall).toBeLessThan(open);
    expect(mud).toBeLessThan(tall);
  });

  it('cannot walk through rocks or out of the field', () => {
    const sim = scene({ player: { x: 50, z: 50 }, rocks: [{ x: 53, z: 50, r: 1 }] });
    parkMonster(sim);
    run(sim, 3, { moveX: 1 });

    expect(Math.hypot(sim.player.x - 53, sim.player.z - 50)).toBeGreaterThanOrEqual(1.3);
    run(sim, 30, { moveX: -1, run: true });

    expect(sim.player.x).toBeGreaterThan(1);
  });

  it('is not faster on a diagonal', () => {
    const sim = scene();
    parkMonster(sim);
    run(sim, 1, { moveX: 1, moveZ: 1 });

    expect(sim.player.speed).toBeLessThanOrEqual(CONFIG.player.walkSpeed * 1.01);
  });
});

describe('the steps of the player', () => {
  const crosses = (input: object) => {
    const sim = scene({ player: { x: 30, z: 50 } });
    parkMonster(sim);

    const noises: number[] = [];
    sim.makeNoise = (x) => void noises.push(x);

    const feet = kinds(run(sim, 5, { moveX: 1, ...input })).filter(
      (kind) => kind === 'step' || kind === 'lift',
    );

    return {
      player: sim.player,
      noises,
      feet,
      heard: feet.filter((kind) => kind === 'step').length,
    };
  };

  it.each([
    ['walk', {}],
    ['run', { run: true }],
    ['crouch', { crouch: true }],
  ] as const)('are heard whenever a foot lands in a %s', (_, input) => {
    const { player, heard } = crosses(input);
    expect(heard).toBeGreaterThan(4);
    expect(heard).toBe(Math.floor(player.paces));
  });

  it.each([
    ['walk', {}],
    ['run', { run: true }],
    ['crouch', { crouch: true }],
  ] as const)(
    'begin with a foot that comes loose, and then feet land and come loose in turns in a %s',
    (_, input) => {
      const { feet } = crosses(input);
      expect(feet).toEqual(feet.map((_, i) => (i % 2 === 0 ? 'lift' : 'step')));
    },
  );

  it.each([
    ['strideWalk', {}],
    ['strideRun', { run: true }],
    ['strideCrouch', { crouch: true }],
  ] as const)('reach the ears of the monster every %s', (stride, input) => {
    const { noises } = crosses(input);
    const gaps = noises.slice(2).map((x, i) => x - noises[i + 1]!);

    expect(gaps.length).toBeGreaterThan(4);
    for (const gap of gaps) expect(Math.abs(gap - CONFIG.noise[stride])).toBeLessThan(0.1);
  });

  it('start with a foot that lifts at once', () => {
    const sim = scene();
    parkMonster(sim);
    run(sim, 2, { moveX: 1 });
    run(sim, 1);

    expect(sim.player.paces % 1).toBeCloseTo(0.2, 5);
    expect(sim.player.prevPaces).toBe(sim.player.paces);
  });
});

describe('the battery', () => {
  const atNight5 = (player: { x: number; z: number }) => {
    const sim = scene({ night: 5, player });
    parkMonster(sim);
    return sim;
  };

  it('never drains before night 5', () => {
    const sim = scene({ night: 4 });
    parkMonster(sim);
    run(sim, 20, { toggleLight: true });

    expect(sim.player.battery).toBe(1);
  });

  it('drains only while the light is on', () => {
    const sim = atNight5({ x: 50, z: 50 });
    run(sim, 10);

    expect(sim.player.battery).toBe(1);
    run(sim, 10, { toggleLight: true });

    expect(sim.player.battery).toBeCloseTo(1 - 10 / CONFIG.battery.seconds, 1);
  });

  it('puts the light out when empty, without ending the night', () => {
    const sim = atNight5({ x: 50, z: 50 });
    const events = run(sim, CONFIG.battery.seconds + 1, { toggleLight: true });

    expect(kinds(events)).toContain('batteryEmpty');
    expect(sim.player.lightOn).toBe(false);
    expect(sim.status).toBe('playing');
    run(sim, 0.2, { toggleLight: true });

    expect(sim.player.lightOn).toBe(false);
  });

  it('recharges at the base', () => {
    const sim = atNight5({ x: 50, z: 13 });
    sim.player.battery = 0;
    run(sim, CONFIG.battery.rechargeSeconds + 0.5);

    expect(sim.player.battery).toBe(1);
  });
});
