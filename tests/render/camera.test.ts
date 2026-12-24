// WHAT FITS ON THE SCREEN

import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/config.ts';
import { CameraRig } from '../../src/render/cameraRig.ts';
import { EDGE } from '../../src/sim/field.ts';

// One very long step, which lets the picture settle.
const LATER = { time: 0, dt: 60 };

const SHAPES: [string, number, number][] = [
  ['a wide desktop screen', 1920, 1080],
  ['a very wide screen', 2560, 1080],
  ['an old desktop screen', 1280, 960],
  ['a square window', 900, 900],
  ['a tablet held upright', 768, 1024],
  ['a phone held sideways', 844, 390],
  ['a phone held upright', 390, 844],
];

// The furthest a point on the ground gets towards the edge of the screen over all directions. 1 is
// the edge itself.
function furthest(width: number, height: number, light: number, reach: number): number {
  const rig = new CameraRig();
  rig.resize(width, height);

  let worst = 0;
  for (let i = 0; i < 72; i++) {
    const heading = (i / 72) * Math.PI * 2;
    rig.jumpTo(50, 50);
    rig.update({ x: 50, z: 50, heading }, { light, title: 0 }, LATER);

    const at = rig.screenPoint(50 + Math.sin(heading) * reach, 50 + Math.cos(heading) * reach);
    worst = Math.max(worst, Math.abs(at.x), Math.abs(at.y));
  }

  return worst;
}

const SIZE = 100;

// A camera that has settled on a shepherd somewhere in the field.
function settled(
  width: number,
  height: number,
  x: number,
  z: number,
  heading: number,
  light: number,
): CameraRig {
  const rig = new CameraRig();
  rig.resize(width, height);
  rig.keepInside(SIZE);
  rig.jumpTo(x, z);
  rig.update({ x, z, heading }, { light, title: 0 }, LATER);

  return rig;
}

// Places all along the wall and a little further inside, each with every direction to look.
function eachPlaceAtTheEdge(visit: (x: number, z: number, heading: number) => void): void {
  for (const gap of [EDGE, 6]) {
    for (const along of [EDGE, 5, 12, 50, 88, 95, SIZE - EDGE]) {
      for (let i = 0; i < 24; i++) {
        const heading = (i / 24) * Math.PI * 2;
        visit(along, gap, heading);
        visit(along, SIZE - gap, heading);
        visit(gap, along, heading);
        visit(SIZE - gap, along, heading);
      }
    }
  }
}

describe('the camera at the edge of the field', () => {
  it.each(SHAPES)('shows the flashlight up to the wall on %s', (_, width, height) => {
    let worst = 0;
    eachPlaceAtTheEdge((x, z, heading) => {
      const rig = settled(width, height, x, z, heading, 1);
      for (let reach = 0; reach <= CONFIG.light.range; reach += 1) {
        const px = x + Math.sin(heading) * reach;
        const pz = z + Math.cos(heading) * reach;
        if (px < 0 || pz < 0 || px > SIZE || pz > SIZE) break;

        const at = rig.screenPoint(px, pz);
        worst = Math.max(worst, Math.abs(at.x), Math.abs(at.y));
      }
    });

    expect(worst).toBeLessThan(1);
  });

  it.each(SHAPES)(
    'keeps the shepherd away from the sides of the screen on %s',
    (_, width, height) => {
      let worst = 0;
      eachPlaceAtTheEdge((x, z, heading) => {
        for (const light of [0, 1]) {
          const at = settled(width, height, x, z, heading, light).screenPoint(x, z);
          worst = Math.max(worst, Math.abs(at.x), Math.abs(at.y));
        }
      });

      expect(worst).toBeLessThan(0.8);
    },
  );

  // A phone held upright is too narrow for that, because the light would not fit beside the wall.
  it.each(SHAPES.slice(0, -1))(
    'shows hardly any ground beyond the lower wall on %s',
    (_, width, height) => {
      const point = { x: 0, z: 0 };
      settled(width, height, 50, SIZE - EDGE, 0, 1).groundPoint(0, -1, point);
      expect(point.z).toBeLessThan(SIZE + 3);
    },
  );
});

describe('the camera', () => {
  it.each(SHAPES)('shows the whole reach of the flashlight on %s', (_, width, height) => {
    expect(furthest(width, height, 1, CONFIG.light.range)).toBeLessThan(1);
  });

  it.each(SHAPES)('shows as far as the shepherd sees in the dark on %s', (_, width, height) => {
    expect(furthest(width, height, 0, CONFIG.vision.darkRange)).toBeLessThan(1);
  });

  it('finds the place on the ground under the mouse', () => {
    const rig = new CameraRig();
    rig.resize(1920, 1080);
    rig.jumpTo(50, 50);
    rig.update({ x: 50, z: 50, heading: 0 }, { light: 1, title: 0 }, LATER);

    const point = { x: 0, z: 0 };
    rig.groundPoint(0.4, -0.3, point);

    const back = rig.focus.clone().set(point.x, 1, point.z).project(rig.camera);
    expect(back.x).toBeCloseTo(0.4);
    expect(back.y).toBeCloseTo(-0.3);
  });
});
