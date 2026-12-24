// QUALITY LEVELS
// Each level sets how many blades of grass are drawn, whether edges are smoothed, and how sharp the
// picture is.

import type { FrameStats } from './frameStats.ts';

export type QualityName = 'low' | 'medium' | 'high';

export interface Quality {
  antialias: boolean;

  // The highest number of drawn pixels per screen pixel, in one direction.
  maxRatio: number;
  tallPerMetre: number;
  shortPerMetre: number;
  mist: number;
}

export const QUALITY: Record<QualityName, Quality> = {
  low: { antialias: false, maxRatio: 0.8, tallPerMetre: 15, shortPerMetre: 12, mist: 0.8 },
  medium: { antialias: false, maxRatio: 1, tallPerMetre: 21, shortPerMetre: 19, mist: 1 },
  high: { antialias: true, maxRatio: 1.5, tallPerMetre: 32, shortPerMetre: 30, mist: 1 },
};

// The limits suit a full size screen. A small one, such as a phone, may use more pixels per point,
// because it still ends up with fewer pixels in total.
export function pixelRatio(
  limit: number,
  width: number,
  height: number,
  screenRatio: number,
): number {
  const sameEffort = limit * Math.sqrt((1920 * 1080) / Math.max(1, width * height));
  return Math.min(screenRatio, Math.max(limit, Math.min(sameEffort, 1.5)));
}

export function isQualityName(value: unknown): value is QualityName {
  return value === 'low' || value === 'medium' || value === 'high';
}

// ADAPTIVE RESOLUTION
// Draws fewer pixels when frames take too long. It drops quickly and recovers slowly, and gives up
// on a sharper picture after it has failed twice, so the resolution does not keep jumping.
const LONGEST_GOOD_FRAME = 18.5;
const LOWEST = 0.6;

export class AdaptiveResolution {
  scale = 1;

  private wait = 3;
  private goodFor = 0;
  private failures = 0;

  // Returns true when the scale has changed and the picture has to be resized.
  update(stats: FrameStats, dt: number): boolean {
    this.wait -= dt;
    if (this.wait > 0) return false;

    this.wait = 1;
    const { mean } = stats.summary();
    if (mean > LONGEST_GOOD_FRAME) return this.lower(mean);

    this.goodFor += 1;
    if (this.scale >= 1 || this.goodFor < 12 || this.failures >= 2) return false;

    this.goodFor = 0;
    this.wait = 3;
    this.scale = Math.min(1, this.scale + 0.1);

    return true;
  }

  private lower(mean: number): boolean {
    if (this.goodFor < 4 && this.scale < 1) this.failures++;
    this.goodFor = 0;
    if (this.scale <= LOWEST) return false;

    // Very slow frames take a bigger step down.
    this.scale = Math.max(LOWEST, this.scale - (mean > 30 ? 0.2 : 0.1));
    this.wait = 3;

    return true;
  }
}
