// RECORDED SOUNDS
// The goat, the voice of the monster, the steps in mud and on wood, the wind, the crickets and the gecko are real
// recordings. Where each one comes from and its licence are listed in `CREDITS.md`. Every address is written out in full,
// because the build only finds files that way.

export const RECORDINGS = {
  // Both bleats come from the same animal, so a goat does not change its voice between calls.
  bleat: [
    new URL('./recordings/goat-bleat-1.mp3', import.meta.url).href,
    new URL('./recordings/goat-bleat-2.mp3', import.meta.url).href,
  ],
  fright: [
    new URL('./recordings/goat-fright-1.mp3', import.meta.url).href,
    new URL('./recordings/goat-fright-2.mp3', import.meta.url).href,
  ],
  // The voice of the monster, put together from a bull, a lion and two tigers, all played much lower. The roar means that
  // it is after the shepherd, and the short one that it is after them again. The growl means that it comes to look. It is
  // the goat of the bleats, a lion and a tiger, so it sounds like an angry bleat from a rough throat. It stays far below a
  // real bleat, because the shepherd finds the goat by that.
  roar: [
    new URL('./recordings/monster-roar-1.mp3', import.meta.url).href,
    new URL('./recordings/monster-roar-2.mp3', import.meta.url).href,
  ],
  roarShort: [
    new URL('./recordings/monster-roar-short-1.mp3', import.meta.url).href,
    new URL('./recordings/monster-roar-short-2.mp3', import.meta.url).href,
  ],
  growl: [
    new URL('./recordings/monster-growl-1.mp3', import.meta.url).href,
    new URL('./recordings/monster-growl-2.mp3', import.meta.url).href,
  ],
  // What is heard while the picture shows the mauling: the monster, a fall, blows, cloth and a short cry. The blows land at
  // the times in `mauling.ts`.
  mauling: [new URL('./recordings/mauling.mp3', import.meta.url).href],
  // Boots that sink into moist ground, one step in each file. They are steps on a wet field, with the soft weight of a foot on an
  // air mattress and a little air from a wet sponge.
  mud: [
    new URL('./recordings/step-mud-1.mp3', import.meta.url).href,
    new URL('./recordings/step-mud-2.mp3', import.meta.url).href,
    new URL('./recordings/step-mud-3.mp3', import.meta.url).href,
    new URL('./recordings/step-mud-4.mp3', import.meta.url).href,
    new URL('./recordings/step-mud-5.mp3', import.meta.url).href,
    new URL('./recordings/step-mud-6.mp3', import.meta.url).href,
    new URL('./recordings/step-mud-7.mp3', import.meta.url).href,
    new URL('./recordings/step-mud-8.mp3', import.meta.url).href,
  ],
  // Boots that come loose from the same ground.
  mudLift: [
    new URL('./recordings/lift-mud-1.mp3', import.meta.url).href,
    new URL('./recordings/lift-mud-2.mp3', import.meta.url).href,
    new URL('./recordings/lift-mud-3.mp3', import.meta.url).href,
    new URL('./recordings/lift-mud-4.mp3', import.meta.url).href,
    new URL('./recordings/lift-mud-5.mp3', import.meta.url).href,
    new URL('./recordings/lift-mud-6.mp3', import.meta.url).href,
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
} satisfies Record<string, string[]>;
