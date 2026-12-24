// BREATH
// Small clouds of breath in the cold air. They are faint, and they only show where the shepherd can
// see.

import type { Glows } from '../light/glows.ts';
import type { Rgb } from '../shapes.ts';

const MOST = 40;
const SECONDS = 1.1;
const BREATH_COLOR: Rgb = [0.62, 0.72, 0.8];

interface Puff {
  x: number;
  y: number;
  z: number;

  // Metres per second over the ground.
  vx: number;
  vz: number;
  strength: number;
  age: number;
}

// How fast the clouds leave the mouth in metres per second, how well they can be seen, from 0 to 1,
// and how many there are in a second.
interface Blow {
  speed: number;
  strength: number;
  rate: number;
}

export class Breath {
  private readonly puffs: Puff[] = [];
  private waiting = 0;

  clear(): void {
    this.puffs.length = 0;
  }

  // Breathes out for this moment, in the direction of a heading.
  blow(
    place: { x: number; y: number; z: number },
    heading: number,
    { speed, strength, rate }: Blow,
    dt: number,
  ): void {
    this.waiting += dt * rate;
    while (this.waiting >= 1) {
      this.waiting--;
      if (this.puffs.length >= MOST) this.puffs.shift();

      // Neighbouring clouds go slightly different ways.
      const turn = Math.sin(this.puffs.length * 2.4 + place.x * 9) * 0.3;

      this.puffs.push({
        x: place.x,
        y: place.y,
        z: place.z,
        vx: Math.sin(heading + turn) * speed,
        vz: Math.cos(heading + turn) * speed,
        strength,
        age: 0,
      });
    }
  }

  draw(glows: Glows, dt: number): void {
    for (const puff of this.puffs) {
      puff.age += dt;
      const slower = Math.exp(-dt * 3);

      puff.vx *= slower;
      puff.vz *= slower;
      puff.x += puff.vx * dt;
      puff.z += puff.vz * dt;
      puff.y += dt * 0.25;

      const t = puff.age / SECONDS;
      const power = Math.min(1, t * 6) * Math.max(0, 1 - t) ** 1.5 * puff.strength;

      glows.add(puff, 0.35 + t * 0.9, BREATH_COLOR, power, 0);
    }

    while (this.puffs.length > 0 && this.puffs[0]!.age > SECONDS) this.puffs.shift();
  }
}
