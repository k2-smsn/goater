// RECORDED SOUNDS
// The goat, the steps in mud and on wood, the wind, the crickets and the gecko are real recordings. Where each one comes from and
// its licence are listed in `CREDITS.md`. Every address is written out in full, because the build only finds files
// that way.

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
  // Steps on moist ground with air inside, one in each file. They are put together from an air mattress and a wet
  // sponge, not recorded in mud.
  mud: [
    new URL('./recordings/step-mud-1.mp3', import.meta.url).href,
    new URL('./recordings/step-mud-2.mp3', import.meta.url).href,
    new URL('./recordings/step-mud-3.mp3', import.meta.url).href,
    new URL('./recordings/step-mud-4.mp3', import.meta.url).href,
    new URL('./recordings/step-mud-5.mp3', import.meta.url).href,
    new URL('./recordings/step-mud-6.mp3', import.meta.url).href,
  ],
  // Steps on a hollow plank, one in each file.
  wood: [
    new URL('./recordings/step-wood-1.mp3', import.meta.url).href,
    new URL('./recordings/step-wood-2.mp3', import.meta.url).href,
    new URL('./recordings/step-wood-3.mp3', import.meta.url).href,
    new URL('./recordings/step-wood-4.mp3', import.meta.url).href,
    new URL('./recordings/step-wood-5.mp3', import.meta.url).href,
    new URL('./recordings/step-wood-6.mp3', import.meta.url).href,
  ],
  wind: [new URL('./recordings/wind-in-grass.mp3', import.meta.url).href],
  // One list for each cricket, with its phrases.
  cricket1: [
    new URL('./recordings/cricket-1a.mp3', import.meta.url).href,
    new URL('./recordings/cricket-1b.mp3', import.meta.url).href,
  ],
  cricket2: [
    new URL('./recordings/cricket-2a.mp3', import.meta.url).href,
    new URL('./recordings/cricket-2b.mp3', import.meta.url).href,
  ],
  cricket3: [
    new URL('./recordings/cricket-3a.mp3', import.meta.url).href,
    new URL('./recordings/cricket-3b.mp3', import.meta.url).href,
  ],
  gecko: [new URL('./recordings/tokay-gecko.mp3', import.meta.url).href],
};
