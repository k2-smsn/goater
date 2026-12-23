// TRACKS IN THE MUD
// Mud keeps the last few hundred prints. The arrays are reused in a ring, so walking never allocates memory.

export const BOOT = 0;
export const HOOF = 1;
export const HAND = 2;
export type PrintKind = typeof BOOT | typeof HOOF | typeof HAND;

const CAPACITY = 600;

export class Tracks {
  readonly capacity = CAPACITY;
  readonly x = new Float32Array(CAPACITY);
  readonly z = new Float32Array(CAPACITY);
  readonly heading = new Float32Array(CAPACITY);
  readonly time = new Float32Array(CAPACITY);
  readonly kind = new Uint8Array(CAPACITY);
  count = 0;
  // Goes up with every print, so drawing code can tell when something is new.
  version = 0;
  private next = 0;

  add(kind: PrintKind, x: number, z: number, heading: number, time: number): void {
    const i = this.next;
    this.x[i] = x;
    this.z[i] = z;
    this.heading[i] = heading;
    this.time[i] = time;
    this.kind[i] = kind;
    this.next = (i + 1) % CAPACITY;
    this.count = Math.min(this.count + 1, CAPACITY);
    this.version++;
  }

  // The newest boot print near a point that is newer than the given time, or -1 when there is none.
  newestBoot(x: number, z: number, radius: number, after: number): number {
    let best = -1;
    let bestTime = after;
    for (let i = 0; i < this.count; i++) {
      if (this.kind[i] !== BOOT || this.time[i]! <= bestTime) continue;
      const dx = this.x[i]! - x;
      const dz = this.z[i]! - z;
      if (dx * dx + dz * dz > radius * radius) continue;
      best = i;
      bestTime = this.time[i]!;
    }
    return best;
  }
}
