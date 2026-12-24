// FRAME TIMES
// Remembers how long the last few seconds of pictures took, for the resolution and for the debug
// overlay.

const SAMPLES = 240;

export class FrameStats {
  private readonly gaps = new Float32Array(SAMPLES);
  private readonly work = new Float32Array(SAMPLES);
  private count = 0;

  // Gap is the time since the picture before, and work the part of it that the script took, in
  // milliseconds.
  add(gap: number, work: number): void {
    this.gaps[this.count % SAMPLES] = gap;
    this.work[this.count % SAMPLES] = work;
    this.count++;
  }

  summary(): { fps: number; mean: number; p95: number; work: number } {
    const used = Math.min(this.count, SAMPLES);
    if (used === 0) return { fps: 0, mean: 0, p95: 0, work: 0 };

    const sorted = this.gaps.slice(0, used).sort();
    const mean = sorted.reduce((sum, gap) => sum + gap, 0) / used;
    const work = this.work.slice(0, used).reduce((sum, value) => sum + value, 0) / used;

    return { fps: 1000 / mean, mean, p95: sorted[Math.floor(used * 0.95)]!, work };
  }
}
