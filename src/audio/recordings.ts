// RECORDED SOUNDS
// The goat, its bell and the wind are real recordings. Where each one comes from and its licence are listed in `CREDITS.md`.
// Every address is written out in full, because the build only finds files that way.

export const RECORDINGS: Record<string, string[]> = {
  // Both bleats come from the same animal, so a goat does not change its voice between calls.
  bleat: [
    new URL('./recordings/goat-bleat-1.mp3', import.meta.url).href,
    new URL('./recordings/goat-bleat-2.mp3', import.meta.url).href,
  ],
  fright: [
    new URL('./recordings/goat-fright-1.mp3', import.meta.url).href,
    new URL('./recordings/goat-fright-2.mp3', import.meta.url).href,
  ],
  bell: [
    new URL('./recordings/goat-bell-1.mp3', import.meta.url).href,
    new URL('./recordings/goat-bell-2.mp3', import.meta.url).href,
    new URL('./recordings/goat-bell-3.mp3', import.meta.url).href,
  ],
  wind: [new URL('./recordings/wind-in-grass.mp3', import.meta.url).href],
};
