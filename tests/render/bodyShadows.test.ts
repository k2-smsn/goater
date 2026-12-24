import { describe, expect, it } from 'vitest';
import { BodyShadows } from '../../src/render/bodies/bodyShadows.ts';
import { FLOOR, floorAt } from '../../src/sim/layout/boards.ts';
import { scene } from '../scene.ts';

const { base } = scene().layout;
const { pen } = base;
const front = pen.z + pen.halfDepth;
const shape = { halfWidth: 0.5, halfLength: 0.9, height: 1.2 };

// The heights of the four corners of every shadow that is drawn.
function heights(shadows: BodyShadows): number[] {
  shadows.end();
  const corners = shadows.mesh.geometry.getAttribute('position');
  const count = (shadows.mesh.geometry.drawRange.count / 6) * 4;

  return Array.from({ length: count }, (_, i) => corners.getY(i));
}

function drawn(add: (shadows: BodyShadows) => void): number[] {
  const shadows = new BodyShadows();
  shadows.begin();
  add(shadows);

  return heights(shadows);
}

describe('shadows under bodies', () => {
  it('are not there for an animal that cannot be seen', () => {
    const shadows = new BodyShadows();
    shadows.begin();
    shadows.add(base, { x: 50, z: 60, heading: 0 }, 0, shape, 0, 1);

    expect(heights(shadows)).toHaveLength(0);
    expect(shadows.mesh.visible).toBe(false);
  });

  it('lie flat on the field, one below the body and one from the moon', () => {
    const corners = drawn((shadows) =>
      shadows.add(base, { x: 50, z: 60, heading: 1 }, 0, shape, 1, 1),
    );
    expect(corners).toHaveLength(8);
    for (const y of corners) expect(y).toBeCloseTo(0.03);
  });

  it('have no moon under the roof and lie on the floor there', () => {
    const corners = drawn((shadows) =>
      shadows.add(base, { x: pen.x, z: pen.z, heading: 0 }, FLOOR, shape, 1, 0),
    );
    expect(corners).toHaveLength(4);
    for (const y of corners) expect(y).toBeCloseTo(FLOOR + 0.03);
  });

  it('follow the slope of the ramp', () => {
    const z = front + 1.4;
    const corners = drawn((shadows) =>
      shadows.add(base, { x: pen.x, z, heading: 0 }, floorAt(base, pen.x, z), shape, 1, 0),
    );
    expect(Math.max(...corners) - Math.min(...corners)).toBeGreaterThan(0.3);
  });

  it('do not hang down where the floor ends', () => {
    const corners = drawn((shadows) =>
      shadows.add(
        base,
        { x: pen.x + pen.halfWidth - 0.3, z: pen.z, heading: 0 },
        FLOOR,
        shape,
        1,
        0,
      ),
    );
    for (const y of corners) expect(y).toBeCloseTo(FLOOR + 0.03);
  });

  it('are left out when there are too many', () => {
    const corners = drawn((shadows) => {
      for (let i = 0; i < 20; i++)
        shadows.add(base, { x: 40 + i, z: 60, heading: 0 }, 0, shape, 1, 1);
    });
    expect(corners.length).toBeLessThanOrEqual(48);
  });
});
