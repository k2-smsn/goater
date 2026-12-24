import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  BENDS_AT,
  FOOT_L,
  FOOT_R,
  HEEL,
  HIPS,
  LEG_L,
  LEG_R,
  SHIN_L,
  SHIN_R,
  SOLE,
  TOES_L,
  TOES_R,
} from '../../src/render/bodies/shepherdBody.ts';
import { ShepherdModel } from '../../src/render/bodies/shepherdModel.ts';
import { createNightUniforms } from '../../src/render/light/nightShader.ts';
import { type Input, idleInput } from '../../src/sim/types.ts';
import { HEADING_EAST, type SceneOptions, scene } from '../scene.ts';

const FRAME = 1 / 60;

const LEGS = [
  [LEG_L, SHIN_L, FOOT_L, TOES_L],
  [LEG_R, SHIN_R, FOOT_R, TOES_R],
] as const;

const AHEAD: Partial<Input> = { moveX: 1 };
const RUN: Partial<Input> = { moveX: 1, run: true };

interface Leg {
  // How far the knee bends, in degrees.
  knee: number;

  // How far the ankle is behind the body, in metres.
  behind: number;

  // The lowest point of the boot above the ground, and whether the foot carries weight.
  low: number;
  down: boolean;
  ankle: THREE.Vector3;
}

interface Picture {
  hips: number;
  legs: [Leg, Leg];

  // The number of steps heard so far.
  paces: number;
}

// A shepherd in the middle of an open field who is played with the keys. They look to the east.
// Every call plays for some seconds and returns how the legs were in each picture.
function played(options: SceneOptions = {}) {
  const sim = scene(options);
  const { player } = sim;

  player.facing = HEADING_EAST;
  const model = new ShepherdModel({ night: createNightUniforms(), uFrameSeed: { value: 0 } });
  const spot = (bone: number, x = 0, y = 0, z = 0) =>
    new THREE.Vector3(x, y, z).applyMatrix4(model.rig.bone(bone).matrixWorld);

  const leg = ([thigh, shin, foot, toes]: (typeof LEGS)[number]): Leg => {
    const [hip, knee, ankle] = [spot(thigh), spot(shin), spot(foot)];
    const low = Math.min(spot(foot, 0, -SOLE, -HEEL).y, spot(toes, 0, -BENDS_AT, 0.05).y);

    return {
      knee: THREE.MathUtils.radToDeg(knee.clone().sub(hip).angleTo(ankle.clone().sub(knee))),
      behind: player.x - ankle.x,
      low,
      down: low < 0.004,
      ankle,
    };
  };

  return (seconds: number, keys: Partial<Input> = {}): Picture[] =>
    Array.from({ length: Math.round(seconds / FRAME) }, () => {
      player.update(sim, { ...idleInput(), aim: HEADING_EAST, ...keys }, FRAME);
      model.pose(
        player,
        { x: player.x, z: player.z, facing: player.facing, paces: player.paces, grass: 0 },
        0,
        FRAME,
      );

      return { hips: spot(HIPS).y, legs: [leg(LEGS[0]), leg(LEGS[1])], paces: player.paces };
    });
}

const knees = (pictures: Picture[], down: boolean) =>
  pictures.flatMap(({ legs }) => legs.filter((leg) => leg.down === down).map(({ knee }) => knee));

// The largest change of a value from one picture to the next.
const hardest = (pictures: Picture[], read: (picture: Picture) => number) =>
  Math.max(...pictures.slice(1).map((picture, i) => Math.abs(read(picture) - read(pictures[i]!))));

// The pictures in which a foot comes down.
const landings = (pictures: Picture[]) =>
  pictures
    .slice(1)
    .filter(({ legs }, i) => legs.some((leg, side) => leg.down && !pictures[i]!.legs[side]!.down));

describe('the legs of somebody who walks', () => {
  it('carry the body nearly straight, and bend at the knee to swing through', () => {
    const play = played();
    play(1, AHEAD);

    const pictures = play(2, AHEAD);
    expect(Math.max(...knees(pictures, true))).toBeLessThan(25);
    expect(Math.max(...knees(pictures, false))).toBeGreaterThan(50);
    expect(Math.max(...knees(pictures, false))).toBeLessThan(75);

    // Just before it lands, the leg reaches out.
    const lands = pictures
      .slice(1)
      .flatMap(({ legs }, i) =>
        legs.flatMap((leg, side) =>
          leg.down && !pictures[i]!.legs[side]!.down ? [pictures[i]!.legs[side]!.knee] : [],
        ),
      );

    expect(lands.length).toBeGreaterThan(4);
    for (const knee of lands) expect(knee).toBeLessThan(15);
  });

  it('spring in a run, with one knee high and the other heel up behind', () => {
    const play = played();
    play(1, RUN);

    const pictures = play(2, RUN);
    expect(Math.max(...knees(pictures, true))).toBeLessThan(60);
    expect(Math.max(...knees(pictures, false))).toBeGreaterThan(95);
    expect(pictures.some(({ legs }) => legs.every((leg) => !leg.down))).toBe(true);

    const hips = pictures.map((picture) => picture.hips);
    expect(Math.max(...hips) - Math.min(...hips)).toBeGreaterThan(0.03);
  });

  it.each([
    ['a walk', AHEAD, 0.02, 25],
    ['a run', RUN, 0.02, 27],
    ['a walk backwards', { moveX: -1 }, 0.025, 25],
    ['a run backwards', { moveX: -1, run: true }, 0.027, 25],
    ['a walk to the side', { moveZ: 1 }, 0.025, 25],
  ] as const)(
    'never jerk while the shepherd starts, keeps on and stops %s',
    (_, keys, most, turn) => {
      for (const seconds of [0.15, 0.32, 0.4, 0.8, 0.9, 1, 1.1, 1.2]) {
        const play = played();
        play(0.5);

        const pictures = [...play(seconds, keys), ...play(1)];
        expect(hardest(pictures, ({ hips }) => hips)).toBeLessThan(most);

        for (const side of [0, 1] as const) {
          expect(hardest(pictures, ({ legs }) => legs[side].knee)).toBeLessThan(turn);
        }

        for (const { legs } of pictures) {
          for (const { low } of legs) expect(low).toBeGreaterThan(-0.003);
        }
      }
    },
  );
});

describe('the legs of somebody who changes their way', () => {
  const ways: [string, Partial<Input>][] = [
    ['round a corner', { moveX: 0, moveZ: 1 }],
    ['sharply back', { moveX: -0.7, moveZ: 0.7 }],
    ['the other way', { moveX: -1 }],
  ];

  it.each(
    ways.flatMap(
      ([name, keys]) =>
        [
          [`a walk goes on ${name}`, AHEAD, keys],
          [`a run goes on ${name}`, RUN, { ...keys, run: true }],
        ] as const,
    ),
  )('stay smooth when %s', (_, first, then) => {
    for (const seconds of [0.8, 0.9, 1, 1.1]) {
      const play = played();
      play(0.5);
      play(seconds, first);

      const pictures = play(1, { ...then, aim: Math.atan2(then.moveX ?? 0, then.moveZ ?? 0) });
      expect(hardest(pictures, ({ hips }) => hips)).toBeLessThan(0.03);

      for (const side of [0, 1] as const) {
        expect(hardest(pictures, ({ legs }) => legs[side].knee)).toBeLessThan(35);
      }
    }
  });

  it('stay smooth while the light turns all the way round somebody who walks on', () => {
    for (const keys of [AHEAD, RUN]) {
      const play = played();
      play(1, keys);

      const pictures = Array.from({ length: 180 }, (_, i) =>
        play(FRAME, { ...keys, aim: HEADING_EAST + (i / 180) * Math.PI * 2 }),
      ).flat();

      expect(hardest(pictures, ({ hips }) => hips)).toBeLessThan(0.03);
      for (const side of [0, 1] as const) {
        expect(hardest(pictures, ({ legs }) => legs[side].knee)).toBeLessThan(35);
      }
    }
  });

  it('come down with the steps that are heard, also a moment after a turn', () => {
    const play = played();
    play(1, AHEAD);

    const offBeat = (pictures: Picture[]) =>
      Math.max(...landings(pictures).map(({ paces }) => Math.abs(paces - Math.round(paces))));

    expect(offBeat(play(1, AHEAD))).toBeLessThan(0.1);
    play(1.5, { moveX: -0.7, moveZ: 0.7 });

    expect(offBeat(play(1, { moveX: -0.7, moveZ: 0.7 }))).toBeLessThan(0.1);
  });
});

describe('the feet at the start and at the end of a walk', () => {
  it('start with the one that is further back, whichever it is', () => {
    const first = new Set<number>();
    for (let i = 0; i < 12; i++) {
      const play = played();
      play(0.8 + i * 0.04, AHEAD);

      const { legs } = play(1.5).at(-1)!;
      const back = legs[0].behind > legs[1].behind ? 0 : 1;
      const lifted = play(0.4, AHEAD).find((picture) => picture.legs.some((leg) => !leg.down))!;

      expect(lifted.legs[back].down).toBe(false);
      first.add(back);
    }

    expect(first.size).toBe(2);
  });

  it.each([
    ['a walk', AHEAD],
    ['a run', RUN],
  ])('need one last step and one to stand after %s, at whatever moment it ends', (_, keys) => {
    for (let i = 0; i < 12; i++) {
      const play = played();
      play(0.8 + i * 2 * FRAME, keys);

      const pictures = play(1);
      expect(landings(pictures).length).toBeLessThanOrEqual(3);

      // Half a second later nothing moves any more.
      const [half, end] = [pictures[40]!, pictures.at(-1)!];

      end.legs.forEach((leg, side) => {
        expect(leg.ankle.distanceTo(half.legs[side]!.ankle)).toBeLessThan(0.02);
        expect(Math.abs(leg.behind)).toBeLessThan(0.25);
        expect(leg.knee).toBeLessThan(35);
      });
    }
  });

  it('come to rest when something is in the way, and not in the middle of a step', () => {
    for (const keys of [AHEAD, RUN]) {
      const play = played({ rocks: [{ x: 54, z: 50, r: 1 }] });
      play(2, keys);

      const pictures = play(0.5, keys);
      for (const { legs } of pictures) for (const leg of legs) expect(leg.down).toBe(true);

      for (const { behind } of pictures.at(-1)!.legs) expect(Math.abs(behind)).toBeLessThan(0.25);
    }
  });
});
