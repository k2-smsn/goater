// TUNING
// Every number that shapes how the game plays lives in this file. Distances are in metres, times in
// seconds, speeds in metres per second and angles in degrees, unless a name says otherwise.

export const CONFIG = {
  // TIMING
  // Game logic runs at a fixed rate. The monster thinks and lines of sight are checked less often
  // than that.
  time: {
    step: 1 / 60,
    thinkEvery: 6,
    maxStepsPerFrame: 5,
  },

  player: {
    radius: 0.35,
    walkSpeed: 3.0,
    runSpeed: 5.4,
    crouchSpeed: 1.6,
    acceleration: 14,
    turnSpeed: 540,

    // How much of the normal speed is left on each terrain.
    tallGrassFactor: 0.82,
    mudFactor: 0.58,
  },

  // How far each footstep can be heard by the monster.
  noise: {
    strideWalk: 0.8,
    strideRun: 1.25,
    strideCrouch: 0.7,
    shortGrass: { crouch: 0, walk: 4, run: 15 },
    tallGrass: { crouch: 2.2, walk: 8, run: 17 },
    mud: { crouch: 7, walk: 14, run: 21 },
  },

  // The flashlight beam, and what the player can see with it on and off.
  light: {
    range: 12,
    halfAngle: 19,

    // How far ahead the middle of the light is. Awake goats walk there, so this is how the player
    // leads them.
    middle: 6,

    // The share of the light that is lost in every metre of tall grass.
    grassLoss: 0.15,

    // Light of at least the strong share works on animals as well as the full beam, which is the
    // case behind 3 metres of grass. Below that it works slower, and below the weakest share it is
    // too faint to matter.
    strong: 0.6,
    weakest: 0.2,

    // Rocks lower than this do not stop the beam. They only throw a low shadow, where some of the
    // light is left. The higher the hand holds the flashlight, the shorter that shadow is.
    lowRock: 0.9,
    handHeight: 1.25,
    leftInShadow: 0.35,
    switchTime: 0.18,
  },

  vision: {
    lightRange: 13.5,
    lightHalfAngle: 25,
    darkRange: 6,
    darkHalfAngle: 42,

    // A small circle around the player is always visible.
    nearRadius: 2.8,
    crouchFactor: 0.8,

    // Without a light, the eyes are blocked after this much tall grass.
    grassDepth: 3.2,

    // Animals stand taller than the ground, so they are seen through a little more grass than the
    // ground is.
    animalGrassDepth: 5,
  },

  battery: {
    seconds: 75,
    rechargeSeconds: 8,
    dimBelow: 0.4,
    flickerBelow: 0.3,
  },

  goat: {
    radius: 0.4,

    // Seconds for the light bar to go from empty to full, and from full to empty. Weak light fills
    // it slower.
    fillSeconds: 3,
    drainSeconds: 6,

    // The goat counts as lit for this long after the beam leaves it, so a shaky hand does not
    // confuse it.
    litGrace: 0.35,
    slowSpeed: 0.6,
    fullSpeed: 1.6,
    turnSpeed: 200,

    // It walks right onto the middle of the light. A light that shakes by less than this does not
    // make it move.
    middleGap: 0.12,
    mudFactor: 0.7,
    boltSpeed: 5.6,
    boltSecondsMin: 2,
    boltSecondsMax: 2.8,
    boltRadius: 7.5,
    boltCooldown: 7,

    // The bar can hold no more than this after a scare.
    boltBarLeft: 0.45,

    // Goats this close to each other become one herd when both are awake, or when one of them
    // wakes.
    joinRadius: 4,

    // A goat bleats when the player comes this close, a few times each night, with a pause in
    // seconds after each one.
    bleatRadius: 30,
    bleatsPerNight: 2,
    bleatCooldown: 25,

    // How far a bleat carries to the player. It gives a direction.
    earshot: 45,
  },

  monster: {
    radius: 0.45,
    wanderSpeed: 3.2,

    // Outside tall grass it has no cover, so it roams much faster there and is hard to see.
    openWanderSpeed: 6.3,
    investigateSpeed: 5.1,
    searchSpeed: 3.7,
    chaseSpeed: 7.2,
    grassFactor: 0.88,
    mudFactor: 0.75,
    turnSpeed: 420,

    // The flashlight is noticed within this range. Closer light is noticed sooner.
    lightRange: 42,
    lightNoticeNear: 0.8,
    lightNoticeFar: 7,

    // How far off its first guess about a light or a sound can be, as a share of the distance.
    guessError: 0.12,
    sightWalk: 9,
    sightRun: 13,
    sightCrouch: 5,
    sightLit: 20,
    sightBehind: 3.5,
    sightHalfAngle: 100,

    // The flashlight is aimed at it up to this distance, which is how far its white and its red
    // eyes can be seen. That also counts beyond the end of the beam, because the player only sees
    // that the light points at the eyes. It then stands up, stares and attacks.
    aimedAtWhite: 14,
    aimedAtRed: 20,

    // Once it stares or chases, it follows the light. Without one it only sees the shepherd from
    // this close, so they can turn the light off and go another way.
    sightChase: 3,

    // It sees the shepherd through this much tall grass, and through more of it when the flashlight
    // is on.
    sightGrassDepth: 2,
    sightLitGrassDepth: 3.2,

    // A hidden player is noticed at once when touched. Inside the wider radius the monster slowly
    // notices them, much sooner when they move. The seconds are for a monster standing right beside
    // them.
    touchRadius: 0.6,
    noticeHiddenRadius: 1.8,
    noticeStillSeconds: 1.5,
    noticeMovingSeconds: 0.45,

    // A monster that sees the player or is after them, faces them and is this close has them, also
    // while it stares or growls. The distance is from the middle of one body to the middle of the
    // other, and the angle is to each side.
    catchRadius: 1,
    catchHalfAngle: 60,

    // It stands up and stares before a chase, and then stands still for the start of its growl.
    // Together they give a player who runs a head start of about 9 metres. This soon after a chase,
    // it only stares for the given share of the time.
    stareSeconds: 1.3,
    stareAgain: 0.6,
    stareAgainWithin: 12,
    growlSeconds: 0.5,

    // When the light goes out, it runs to where it last saw it. If it has not got there after this
    // time, it searches from where it is.
    loseSightSeconds: 6,

    // How much of its sight in the dark and of its hearing is left while it searches.
    searchSenses: 0.35,
    lookSeconds: 1.4,
    searchSeconds: 8,
    searchRadius: 9,
    searchPointSeconds: 0.9,
    calmSeconds: 12,
    calmSenses: 0.35,
    roamNear: 20,
    roamFar: 44,

    // One full rise and drop while chasing.
    bobSeconds: 1.15,

    // The monster keeps out of the warm light of the base.
    baseRadius: 11,
  },

  // Extra behaviour for the smarter monster of the later nights.
  smart: {
    mimicChance: 0.55,
    mimicSecondsMin: 14,
    mimicSecondsMax: 26,
    mimicNear: 13,
    mimicFar: 24,
    mimicBreakRadius: 4.5,
    mimicLitSeconds: 1.7,
    searchSeconds: 14,
    searchRadius: 9,

    // How strongly tall grass is preferred when it picks a place to check. The basic monster has no
    // preference.
    grassPreference: 1,

    // Chance that it checks tall grass within a few metres of where the player really is, instead
    // of a random place.
    searchHunch: 0.4,
  },

  base: {
    radius: 6.5,

    // An awake goat this close to the lantern stays awake without the flashlight and walks into the
    // barn by itself.
    goatLight: 11,

    // It only gives that up when it is this far away, because the way round the barn leads out of
    // the light for a moment.
    goatGivesUp: 16,
    lightRadius: 17,
  },

  layout: {
    tallGrassShare: 0.33,
    mudShare: 0.06,
    grassPatchScale: 13,
    mudPatchScale: 10,

    // Tall grass is never further than this from any open spot. This close to the base it is
    // nearer, because somebody who comes home with a goat cannot run far. The light of the lantern
    // needs no cover, because the monster stays out of it.
    maxGrassGap: 11,
    nearBase: 20,
    maxGapNearBase: 7,

    // The yard stays free of tall grass this far from the base, and so does a strip along the walls
    // of the barn. The worn paths stay open near the base, this far to each side.
    yard: 9,
    besideBarn: 1.5,
    besidePath: 1.8,

    // Patches near the base with fewer cells than this are taken away, because they are too small
    // to hide in.
    smallestPatch: 8,

    // The closest a goat may start to the base after the first night, as a share of the field size.
    goatMinHome: 0.46,
    goatMinApart: 20,
    monsterMinPlayer: 0.5,
    monsterMinGoat: 18,
    rocksPer1000: 4.2,
    treesPer1000: 5.2,
    maxAttempts: 60,
  },

  // How the field grows across the nights.
  nights: {
    firstSize: 100,
    secondSize: 120,
    growth: 5,
    maxSize: 135,
    maxGoats: 3,

    // On the first night the goat starts between these distances from the base, so it is not far to
    // walk. Any closer, and it would be home before the monster stops keeping its distance.
    firstGoatNear: 40,
    firstGoatFar: 50,

    // On the first night the monster takes this much longer to notice light, and hears this much
    // less.
    firstNightCalm: 1.5,

    // For these many seconds at the start of a night, the monster does not wander closer than the
    // gap. Light and noise still draw it.
    firstQuietStart: 45,
    quietStart: 20,
    quietGap: 27,

    // The monster gets this much faster each night after the sixth, up to a limit.
    speedGrowth: 0.02,
    maxSpeedUp: 0.08,
  },
} as const;
