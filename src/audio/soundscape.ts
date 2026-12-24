// THE SOUNDSCAPE
// Decides what is heard and places it around the shepherd. Left and right follow the screen,
// distance makes a sound quieter and duller, and anything behind the shepherd is muffled.

import { monsterDread } from '../sim/dread.ts';
import { MUD, TALL } from '../sim/field.ts';
import type { Base } from '../sim/layout/base.ts';
import { floorAt } from '../sim/layout/boards.ts';
import {
  angleDelta,
  approach,
  clamp,
  distance,
  headingOf,
  lerp,
  smoothstep,
} from '../sim/maths.ts';
import { Rng } from '../sim/rng.ts';
import type { Simulation } from '../sim/simulation.ts';
import type { GameEvent, Spot } from '../sim/types.ts';
import { Insects } from './insects.ts';
import {
  breathLevel,
  CALLS,
  type CallName,
  callLevel,
  callTone,
  insectLevel,
  windLevel,
} from './loudness.ts';
import { type BedName, Mixer } from './mixer.ts';
import type { SoundName } from './soundBank.ts';

// How long the wind and the insects stay quieter after a call, in seconds.
const DIP_SECONDS = 1.6;

// The steps in mud are those of a person. Goats are lighter and the monster is heavier, so they
// sound higher and lower.
const GOAT_STEP_RATE = 1.25;
const MONSTER_STEP_RATE = 0.78;

// How loud steps in mud are, next to those in grass. The shepherd's own are softer, because soft
// mud makes little noise and they are heard all the time.
const MUD_LEVEL = 0.85;
const OWN_MUD_LEVEL = 0.55;

// Hooves on the boards of the barn are short and hard. They are clearly heard, but stay softer than
// the shepherd's steps.
const HOOF_ON_WOOD_RATE = 1.45;
const HOOF_ON_WOOD_LEVEL = 0.35;

// How far away steps are heard, in metres. The monster cannot move through tall grass quietly.
const GOAT_STEP_REACH = 20;
const MONSTER_STEP_REACH = 17;
const MONSTER_GRASS_REACH = 26;

// The gecko does not call at the start of a night, when the player listens for a goat.
const GECKO_QUIET_START = 60;

// A sound this many metres to the side would only come from one speaker, so a little of it is always
// left for the other one.
const FULL_SIDE = 13;
const MOST_SIDE = 0.92;

// How a sound at a place in the field is played.
interface PlacedShot {
  level: number;

  // The distance at which it can no longer be heard, in metres.
  reach: number;
  rate?: number;
  echo?: number;
}

export class Soundscape {
  private readonly rng = new Rng(99);
  private readonly mixer = new Mixer(this.rng);
  private insects: Insects | null = null;

  // Where the shepherd is and which way they face.
  private readonly ear = { x: 0, z: 0, heading: 0 };
  private base: Base | null = null;

  // How near the monster is, and how frightening the moment is, both from 0 to 1.
  private hush = 0;
  private dread = 0;
  private untilHeartbeat = 0;
  private sinceCall = Infinity;

  // How often each sound was played.
  get played(): Partial<Record<SoundName, number>> {
    return this.mixer.played;
  }

  get ready(): boolean {
    return this.mixer.ready;
  }

  start(): void {
    this.mixer.start();
  }

  setVolume(volume: number): void {
    this.mixer.setVolume(volume);
  }

  pause(): void {
    this.mixer.pause();
  }

  resume(): void {
    this.mixer.resume();
  }

  // SINGLE SOUNDS

  react(event: GameEvent): void {
    switch (event.kind) {
      case 'step':
        this.playOwnStep(event);
        break;

      case 'lift':
        this.playLift(event);
        break;

      case 'lightOn':
        this.mixer.play('click', { level: 0.6 });
        break;

      case 'lightOff':
        this.mixer.play('clack', { level: 0.6 });
        break;

      case 'batteryEmpty':
        this.mixer.play('clack', { level: 0.7, rate: 0.6 });
        break;

      case 'bleat':
        this.call('bleat', 'bleat', event, event.amount, 0.4);
        break;

      case 'goatStep':
        this.playGoatStep(event);
        break;

      case 'bolt':
        this.call('fright', 'fright', event, 1, 0.4);
        break;

      case 'monsterStep':
        this.playMonsterStep(event);
        break;

      case 'notice':
        this.call('growl', 'growl', event, event.amount, 0.6);
        break;

      case 'growl':
        this.call('attack', 'growl', event, event.amount, 0.5);
        break;

      case 'giveUp':
        this.playAt('throat', event, { level: 0.35, reach: 30, rate: 0.7, echo: 0.4 });
        break;

      case 'caught':
        this.mixer.play('mauling', { level: 2.6, echo: 0.25, varied: false });
        break;

      case 'won':
        this.mixer.play('chime', { level: 0.8 });
        break;

      // These are only seen.
      case 'wake':
      case 'join':
      case 'freeze':
      case 'goatHome':
        break;
    }
  }

  private playOwnStep(event: GameEvent): void {
    const level = 0.12 + event.amount * 0.5;
    if (this.isOnBoards(event)) {
      this.mixer.play('wood', { level });
      return;
    }

    this.mixer.play(groundSound(event), {
      level: level * (event.terrain === MUD ? OWN_MUD_LEVEL : 1),
    });
  }

  // Only mud holds on to a boot.
  private playLift(event: GameEvent): void {
    if (event.terrain !== MUD || this.isOnBoards(event)) return;
    this.mixer.play('mudLift', { level: (0.1 + event.amount * 0.2) * OWN_MUD_LEVEL });
  }

  private playGoatStep(event: GameEvent): void {
    const level = 0.15 + event.amount * 0.55;
    const reach = GOAT_STEP_REACH;

    if (this.isOnBoards(event)) {
      this.playAt('wood', event, {
        level: level * HOOF_ON_WOOD_LEVEL,
        reach,
        rate: HOOF_ON_WOOD_RATE,
      });
    } else if (event.terrain === MUD) {
      this.playAt('mud', event, { level: level * MUD_LEVEL, reach, rate: GOAT_STEP_RATE });
    } else {
      this.playAt('hoof', event, { level, reach });
    }
  }

  private playMonsterStep(event: GameEvent): void {
    this.playAt(groundSound(event), event, {
      level: (0.25 + event.amount * 0.85) * (event.terrain === MUD ? MUD_LEVEL : 1),
      reach: event.terrain === TALL ? MONSTER_GRASS_REACH : MONSTER_STEP_REACH,
      rate: MONSTER_STEP_RATE,
    });
  }

  private isOnBoards({ x, z }: Spot): boolean {
    return this.base !== null && floorAt(this.base, x, z) > 0;
  }

  private playAt(name: SoundName, place: Spot, shot: PlacedShot): void {
    const { level, reach, rate, echo = 0 } = shot;
    const { away, turn, side } = this.hear(place);
    if (away >= reach) return;

    const share = away / reach;
    const behind = Math.abs(turn) > 1.9 && away > 2;

    this.mixer.play(name, {
      level: level * (1 - share) ** 1.7,
      pan: clamp(side, -MOST_SIDE, MOST_SIDE),
      tone: lerp(14000, 1500, share) * (behind ? 0.6 : 1),
      rate,
      echo: echo * (0.4 + share),
    });
  }

  // Plays the call of an animal, which stays clear over a longer way than other sounds and gives a
  // direction. The name of the call says how loud it is.
  private call(name: CallName, sound: SoundName, place: Spot, amount: number, echo: number): void {
    const { away, turn, side } = this.hear(place);
    if (away < CALLS[name].reach) this.sinceCall = 0;

    this.mixer.play(sound, {
      level: callLevel(name, amount, away, turn),
      pan: clamp(side, -MOST_SIDE, MOST_SIDE),
      tone: callTone(name, away, turn),
      echo,
    });
  }

  // How far away a place is, how far the shepherd would have to turn to face it, and how far to the
  // side of the screen it is.
  private hear({ x, z }: Spot): { away: number; turn: number; side: number } {
    const { ear } = this;
    return {
      away: distance(x, z, ear.x, ear.z),
      turn: angleDelta(ear.heading, headingOf(x - ear.x, z - ear.z)),
      side: (x - ear.x) / FULL_SIDE,
    };
  }

  // SOUNDS THAT GO ON

  // The field goes quiet when the monster is near. That silence is the earliest warning the player
  // gets. The gust is how strong the wind blows, from 0 to 1.
  update(sim: Simulation, dt: number, gust: number): void {
    const { player, monster } = sim;
    Object.assign(this.ear, { x: player.x, z: player.z, heading: player.facing });
    this.base = sim.layout.base;
    if (!this.ready) return;

    const playing = sim.status === 'playing';
    const away = distance(player.x, player.z, monster.x, monster.z);

    this.hush = approach(this.hush, playing ? 1 - smoothstep(13, 30, away) : 0, dt * 0.55);
    this.dread = approach(this.dread, playing ? monsterDread(sim, away) : 0, dt * 0.8);
    this.sinceCall += dt;

    this.playField(sim, dt, gust);
    this.playMonster(sim, away);
    this.playShepherd(sim, dt);
  }

  // The wind and the insects.
  private playField(sim: Simulation, dt: number, gust: number): void {
    const dip = 1 - smoothstep(DIP_SECONDS * 0.5, DIP_SECONDS, this.sinceCall);

    // A stronger wind is also brighter, because it reaches the tips of the grass.
    this.mixer.setBed('wind', windLevel(gust, dip), 0, lerp(900, 7000, gust));
    this.mixer.setInsects(insectLevel(this.hush, dip));

    this.insects ??= new Insects(this.mixer, this.rng);
    this.insects.update(dt, this.hush, sim.status === 'playing' && sim.time > GECKO_QUIET_START);
  }

  private playMonster({ status, monster }: Simulation, away: number): void {
    const playing = status === 'playing';

    // A mimic holds its breath, but the insects still know.
    const breathes = playing && monster.state !== 'mimic';
    this.setPlacedBed('monsterBreath', monster, breathes ? 0.75 : 0, 13);

    const chases = playing && monster.state === 'chase';
    const chase = chases ? 0.5 * (1 - smoothstep(8, 40, away)) + 0.12 : 0;
    this.mixer.setBed('chase', chase, 0, 9000);
  }

  // The breath and the heart of the shepherd.
  private playShepherd({ status, player }: Simulation, dt: number): void {
    const playing = status === 'playing';
    this.mixer.setBed('ownBreath', playing && player.hidden ? breathLevel(this.dread) : 0, 0, 6000);

    this.untilHeartbeat -= dt;
    if (!playing || this.dread < 0.12 || this.untilHeartbeat > 0) return;

    this.untilHeartbeat = lerp(1.15, 0.46, this.dread);
    this.mixer.play('heart', { level: 0.15 + this.dread * 0.6 });
  }

  private setPlacedBed(name: BedName, place: Spot, level: number, reach: number): void {
    const { away, side } = this.hear(place);
    const share = clamp(away / reach, 0, 1);

    this.mixer.setBed(
      name,
      level * (1 - share) ** 1.7,
      clamp(side, -0.9, 0.9),
      lerp(9000, 1200, share),
    );
  }
}

function groundSound({ terrain }: GameEvent): SoundName {
  if (terrain === TALL) return 'tall';
  return terrain === MUD ? 'mud' : 'short';
}
