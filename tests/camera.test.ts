// WHAT FITS ON THE SCREEN

import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config.ts';
import { CameraRig } from '../src/render/cameraRig.ts';

const SHAPES: [string, number, number][] = [
  ['a wide desktop screen', 1920, 1080],
  ['a very wide screen', 2560, 1080],
  ['an old desktop screen', 1280, 960],
  ['a square window', 900, 900],
  ['a tablet held upright', 768, 1024],
  ['a phone held sideways', 844, 390],
  ['a phone held upright', 390, 844],
];

// The furthest a point on the ground gets towards the edge of the screen over all directions. 1 is the edge itself.
function furthest(width: number, height: number, light: number, reach: number): number {
  const rig = new CameraRig();
  rig.resize(width, height);
  let worst = 0;
  for (let i = 0; i < 72; i++) {
    const heading = (i / 72) * Math.PI * 2;
    rig.jumpTo(50, 50);
    // One very long step lets the picture settle.
    rig.update(50, 50, heading, light, 0, 0, 60);
    const at = rig.screenPoint(50 + Math.sin(heading) * reach, 50 + Math.cos(heading) * reach);
    worst = Math.max(worst, Math.abs(at.x), Math.abs(at.y));
  }
  return worst;
}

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
    rig.update(50, 50, 0, 1, 0, 0, 60);
    const point = { x: 0, z: 0 };
    rig.groundPoint(0.4, -0.3, point);
    const back = rig.focus.clone().set(point.x, 1, point.z).project(rig.camera);
    expect(back.x).toBeCloseTo(0.4);
    expect(back.y).toBeCloseTo(-0.3);
  });
});
