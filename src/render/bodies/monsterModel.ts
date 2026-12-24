// THE MONSTER MODEL
// A thin human who moves in ways a person should not be able to. Long black hair hangs over the
// face, the arms are too long, and the back bends too far. It is almost black, so even the
// flashlight only picks out some hair, a shoulder or a hand. It crawls on hands and feet, gets up
// to run, and stands up straight to stare and to growl.

import * as THREE from 'three';
import { angleDelta, approach, clamp, headingOf, lerp, smoothstep } from '../../sim/maths.ts';
import { bobHeight, type Monster } from '../../sim/monster.ts';
import type { Spot } from '../../sim/types.ts';
import type { SharedUniforms } from '../light/materials.ts';
import type { Moment, Stance } from '../moment.ts';
import { type Face, readFace } from './eyes.ts';
import type { Mauling } from './mauling.ts';
import {
  ARMS,
  BELLY,
  BONES,
  CHEST,
  FOREARM,
  HAIR_BACK,
  HAIR_FRONT,
  HEAD,
  JAW,
  LEGS,
  monsterShape,
  NECK,
  PELVIS,
  SCALE,
  SHANK,
} from './monsterBody.ts';
import {
  BREATH,
  createPosture,
  ENDS,
  HIP_Y,
  HIP_Z,
  LOOKS_TO,
  mix,
  OPEN,
  PITCH_BELLY,
  PITCH_CHEST,
  PITCH_HEAD,
  PITCH_HIPS,
  PITCH_NECK,
  type Posture,
  ROLL,
  setEnd,
  setSpine,
  TILT,
  TWIST,
} from './posture.ts';
import { Rig } from './rig.ts';

// How high the wrist and the ankle are above the ground.
const WRIST = 0.055;
const ANKLE = 0.052;

// Metres for one full round of all limbs while it crawls and while it hunts, and the share of that
// round in which a hand or foot stays on the ground. The last numbers are for a fast crawl.
const ROUND = [1.4, 2.7, 1.9] as const;
const GROUNDED = [0.62, 0.36, 0.5] as const;

// When each hand and foot takes its turn. Crawling, a hand moves with the foot of the other side.
// Hunting, it gallops.
const TURN_CRAWL = [0, 0.5, 0.5, 1] as const;
const TURN_HUNT = [0, 0.13, 0.5, 0.62] as const;

// How long it takes to stand up for a stare, and to bend down into a run, in seconds.
const GETS_UP = 0.6;
const BENDS = 0.22;

// How much of its movement the hair makes by itself. The rest it takes over from the head.
const HANGS = 0.82;

// What the monster does in the picture after it has caught the shepherd, which the rules know
// nothing about.
export interface Attack {
  // How high it is above the ground while it leaps.
  lift: number;

  // How far each hand has come down in its strike, from 0 for raised to 1 for down, and the other
  // movements of the mauling.
  blows: Pick<Mauling, 'strikes' | 'rakes' | 'bite' | 'grip' | 'lifted'>;
}

// What it walks on, which decides how it moves in a chase. In tall grass it runs up and down, and
// drops to its hands in between. In mud it stays on its hands, which share its weight on the soft
// ground.
export type Footing = 'open' | 'grass' | 'mud';

export class MonsterModel {
  readonly rig: Rig;

  // The height of the highest point, which decides whether it shows above the grass.
  rise = 0;

  // How loud it growls right now in the picture, from 0 to 1.
  growling = 0;

  // How far its eyes have turned red, from 0 to 1. They do as long as it knows of the shepherd.
  glare = 0;

  private readonly now = createPosture();
  private readonly other = createPosture();
  private phase = 0;
  private lastWalked = 0;
  private lastHeading = 0;
  private going = 0;

  // How much of a fast crawl it uses, from 0 to 1.
  private haste = 0;
  private hunt = 0;
  private sniff = 0;

  // How far it has got up to run, from 0 for on its hands to 1.
  private upright = 0;
  private attacking = 0;
  private roll = 0;
  private look = 0;

  // How far it has stood up like a person, from 0 to 1.
  private stood = 0;
  private lastGrowl = 0;
  private growlTotal = 1;

  // How far the hair swings back and to the side, in radians.
  private hairBack = 0;
  private hairSide = 0;
  private readonly end = new THREE.Vector3();
  private readonly pole = new THREE.Vector3();
  private readonly toParent = new THREE.Matrix4();
  private readonly unscaled = new THREE.Matrix4();
  private readonly turned = new THREE.Quaternion();
  private readonly wanted = new THREE.Quaternion();
  private readonly angles = new THREE.Euler();

  constructor(shared: SharedUniforms) {
    this.rig = new Rig(BONES, monsterShape(), shared);
    this.rig.uniforms.uRim.value = 0.05;
    this.rig.uniforms.uHaze.value = 0.04;
    this.rig.root.scale.setScalar(SCALE);
  }

  // The player is given to let it look at them.
  pose(
    monster: Monster,
    { x, z, heading }: Stance,
    player: Spot,
    { alpha, time, dt }: Pick<Moment, 'alpha' | 'time' | 'dt'>,
    footing: Footing = 'open',
    attack: Attack | null = null,
  ): void {
    const { rig, now, other } = this;
    const chasing = monster.state === 'chase';

    this.follow(monster, heading, dt, attack !== null);
    const bob =
      footing === 'grass' ? bobHeight(lerp(monster.prevBobPhase, monster.bobPhase, alpha)) : 1;
    const rear = this.rearing(monster, dt);

    const wanted =
      attack !== null || rear > 0.4
        ? 1.25
        : chasing
          ? bob
          : monster.state === 'search'
            ? 0.12
            : lerp(0.34, 0, this.haste);

    this.rise = lerp(this.rise, wanted, 1 - Math.exp(-dt * (chasing ? 16 : 4)));
    this.upright = lerp(
      this.upright,
      chasing && footing !== 'mud' ? smoothstep(0.15, 0.6, bob) : 0,
      1 - Math.exp(-dt * (chasing ? 13 : 5)),
    );

    const red = monster.hunts || attack !== null;
    this.glare = approach(this.glare, red ? 1 : 0, dt * (red ? 3.5 : 0.8));

    const aware = attack !== null || (monster.isAfterPlayer && monster.seesPlayer);
    const towards = clamp(angleDelta(heading, headingOf(player.x - x, player.z - z)), -1.15, 1.15);

    this.look = lerp(this.look, aware && attack === null ? towards : 0, 1 - Math.exp(-dt * 7));

    this.crawl(monster, time);
    this.run(other, time);
    mix(now, other, this.upright);
    this.standUp(other, time);
    mix(now, other, rear);

    if (attack !== null) {
      this.strike(other, attack, time);
      mix(now, other, this.attacking);
    }

    rig.root.position.set(x, attack?.lift ?? 0, z);
    rig.root.rotation.y = heading;
    this.apply(Math.max(rear, this.attacking, this.upright));
    this.hangLoose(time, dt);
    rig.sync();
  }

  // Slowly changes how much of each movement it uses.
  private follow(monster: Monster, heading: number, dt: number, attacks: boolean): void {
    const chasing = monster.state === 'chase';
    this.hunt = approach(this.hunt, chasing ? 1 : 0, dt * 4);
    this.sniff = approach(this.sniff, monster.state === 'search' ? 1 : 0, dt * 2.5);
    this.attacking = approach(this.attacking, attacks ? 1 : 0, dt * 9);
    this.going = approach(this.going, clamp(monster.speed / 1.3, 0, 1), dt * 5);
    this.haste = approach(this.haste, chasing ? 0 : smoothstep(2.4, 4.2, monster.speed), dt * 4);
    this.phase += clamp(monster.walked - this.lastWalked, 0, 1) / this.stride(ROUND);
    this.lastWalked = monster.walked;

    // It leans into its turns.
    const turning = dt > 0 ? clamp(angleDelta(this.lastHeading, heading) / dt, -5, 5) : 0;

    this.roll = lerp(this.roll, -turning * 0.075 * this.going, 1 - Math.exp(-dt * 8));
    this.lastHeading = heading;

    // The air pushes the hair back while it runs.
    const wind = clamp(monster.speed / 6, 0, 1) * 0.85 * this.going;

    this.hairBack = lerp(this.hairBack, wind, 1 - Math.exp(-dt * 5));
    this.hairSide = lerp(this.hairSide, clamp(turning * 0.12, -0.5, 0.5), 1 - Math.exp(-dt * 5));
  }

  // Mixes the numbers of a crawl, a hunt and a fast crawl.
  private stride([crawl, hunt, fast]: readonly [number, number, number]): number {
    return lerp(lerp(crawl, fast, this.haste), hunt, this.hunt);
  }

  // How far it has stood up, from 0 to 1. It gets up slowly to stare, throws its head back for the
  // growl, and bends down to run while the growl ends.
  private rearing(monster: Monster, dt: number): number {
    if (monster.growl > this.lastGrowl + 0.01) this.growlTotal = monster.growl;
    this.lastGrowl = monster.growl;

    const stands = monster.state === 'stare' || monster.growl > BENDS;
    this.stood = approach(this.stood, stands ? 1 : 0, dt / (stands ? GETS_UP : BENDS));

    const passed = this.growlTotal - monster.growl;
    const growls = monster.growl > 0 ? smoothstep(0, 0.14, passed) : 0;

    this.growling = growls > this.growling ? growls : approach(this.growling, growls, dt * 3);
    return smoothstep(0, 1, this.stood);
  }

  // On hands and feet, from a slow crawl to a gallop. The back sags between the hips and the
  // shoulders.
  private crawl(monster: Monster, time: number): void {
    const { now: s, hunt, sniff, going, haste } = this;
    const up = Math.min(1, this.rise);
    const turn = this.phase * Math.PI * 2;
    const curious = monster.state === 'investigate' ? 1 : 0;

    setSpine(s, {
      hipY: 0.45 + up * 0.05 + curious * 0.05 + hunt * 0.03 - haste * 0.07,
      hipZ: -0.3,
      hips: 0.34 - up * 0.08,
      belly: -0.36,
      chest: -0.24 - up * 0.06 + sniff * 0.16,
      neck: -0.1 + sniff * 0.5 - curious * 0.15,
      head: 0.26 + sniff * 0.2,
    });

    s[HIP_Y]! +=
      Math.cos(turn * 2) * 0.012 * going * (1 - hunt) + Math.sin(turn) * 0.045 * hunt * going;
    s[PITCH_HIPS]! += Math.sin(turn + 0.6) * 0.2 * hunt * going;
    s[PITCH_CHEST]! -= Math.sin(turn + 0.1) * 0.26 * hunt * going;
    s[PITCH_NECK]! += Math.sin(turn) * 0.12 * hunt * going;
    s[TWIST] = Math.sin(turn) * 0.2 * going * (1 - hunt);
    s[ROLL] = this.roll + Math.cos(turn) * 0.07 * going * (1 - hunt);

    // It looks around while it wanders, and sweeps its face over the ground while it searches.
    const scan = lerp(
      Math.sin(time * 0.43) * Math.sin(time * 0.71) * 0.7,
      Math.sin(time * 2.3) * 0.75,
      sniff,
    );

    s[LOOKS_TO] = scan * (1 - hunt) * (1 - Math.min(1, Math.abs(this.look) * 4)) + this.look;

    // The head hangs to one side and jerks upright now and then.
    s[TILT] =
      (0.24 + Math.sin(time * 0.6) * 0.2) *
        (1 - hunt) *
        smoothstep(-0.96, -0.8, Math.sin(time * 1.13)) +
      sniff * Math.sin(time * 1.1) * 0.15;

    s[OPEN] = 0.05 + hunt * 0.25 + this.growling * 0.75;
    s[BREATH] = Math.sin(time * lerp(2.1, 8, hunt)) * 0.5;

    const round = this.stride(ROUND);
    const grounded = this.stride(GROUNDED);
    const half = ((round * grounded) / SCALE) * 0.5 * going;

    for (let i = 0; i < 4; i++) {
      const { z, lift } = pace(
        this.phase + lerp(TURN_CRAWL[i]!, TURN_HUNT[i]!, hunt),
        grounded,
        half,
      );

      const high = lift * going;
      const side = i % 2 === 0 ? 1 : -1;

      if (i < 2) {
        setEnd(s, i, {
          x: side * (0.27 - hunt * 0.05),
          y: WRIST + high * lerp(0.1, 0.17, hunt),
          z: 0.38 + z,
          pitch: high * 0.9,
        });
      } else {
        setEnd(s, i, {
          x: side * (0.24 - hunt * 0.05),
          y: ANKLE + high * lerp(0.08, 0.15, hunt),
          z: -0.24 + z,
          pitch: high * 0.8 + Math.max(0, -z) * 0.9,
        });
      }
    }
  }

  // On its feet but bent over, with the long arms hanging in front of it.
  private run(s: Posture, time: number): void {
    const { going } = this;
    const turn = this.phase * Math.PI * 2;

    setSpine(s, {
      hipY: 0.76 + Math.cos(turn * 2) * 0.02 * going,
      hipZ: -0.14,
      hips: -0.5,
      belly: -0.24,
      chest: -0.2,
      neck: 0.42,
      head: 0.42,
    });
    s[TWIST] = Math.sin(turn) * 0.2 * going;
    s[ROLL] = this.roll;
    s[LOOKS_TO] = this.look + Math.sin(time * 9.7) * 0.05;
    s[TILT] = 0.18 + Math.sin(time * 1.9) * 0.14;
    s[OPEN] = 0.3 + 0.1 * Math.sin(time * 9);
    s[BREATH] = Math.sin(time * 8) * 0.5;

    const half = ((ROUND[1] * GROUNDED[1]) / SCALE) * 0.5 * going;
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? 1 : -1;
      const { z, lift } = pace(this.phase + i * 0.5, GROUNDED[1], half);
      const high = lift * going;

      setEnd(s, 2 + i, {
        x: side * 0.1,
        y: ANKLE + high * 0.24,
        z: -0.1 + z,
        pitch: high * 0.7 + Math.max(0, -z) * 1.1,
      });

      setEnd(s, i, {
        x: side * (0.25 + Math.sin(time * 3.1 + i) * 0.02),
        y: 0.52 + Math.abs(z) * 0.18,
        z: 0.42 - z * 0.75,
        pitch: 0.85 - z * 0.7,
      });
    }
  }

  // It stands up straight like a person and stares, with its hands hanging open beside it. For the
  // growl it bends back.
  private standUp(s: Posture, time: number): void {
    const { growling } = this;
    const shake = Math.sin(time * 43) * growling;

    setSpine(s, {
      hipY: 0.872,
      hipZ: -0.02,
      hips: -1.26,
      belly: -0.16 - growling * 0.08,
      chest: -0.1 - growling * 0.14,
      neck: 0.42 - growling * 0.1,
      head: 1.06 - growling * 0.22,
    });

    s[LOOKS_TO] = this.look + shake * 0.08 + Math.sin(time * 5.3) * 0.12 * growling;
    s[TILT] = 0.16 + Math.sin(time * 37 + 1) * 0.06 * growling;
    s[OPEN] = 0.1 + growling * 0.95;
    s[BREATH] = 1.3 - growling * 0.9;

    for (const side of [1, -1]) {
      const tremble = Math.sin(time * 39 + side) * 0.012 * growling;
      setEnd(s, side > 0 ? 0 : 1, {
        x: side * (0.3 + growling * 0.16),
        y: 0.7 + growling * 0.08 + tremble,
        z: 0.06 + growling * 0.1 + tremble,
        pitch: 1.25 - growling * 0.45,
      });

      setEnd(s, side > 0 ? 2 : 3, {
        x: side * 0.12,
        y: ANKLE,
        z: 0.02 + side * 0.05,
        pitch: 0,
      });
    }
  }

  // Crouched beside the shepherd. It rears up before every strike and comes down with its whole
  // body, drags its claws towards itself, and snaps down with its head in between.
  private strike(s: Posture, attack: Attack, time: number): void {
    const { strikes, rakes, bite, grip, lifted } = attack.blows;
    const hit = Math.max(strikes[0], strikes[1]);
    const down = Math.max(hit, bite, grip * 0.6);
    const thrash = bite * (1 - grip);

    setSpine(s, {
      hipY: 0.54 - down * 0.08,
      hipZ: -0.24 + down * 0.05,
      hips: lerp(-1.02, -0.32, down) + bite * 0.3 - lifted * 0.45,
      belly: -0.24 + down * 0.1,
      chest: -0.12 + down * 0.4,
      neck: 0.3 + bite * 0.3,
      head: 0.5 - bite * 0.2,
    });

    s[TWIST] = (strikes[1] - strikes[0]) * 0.5 * (1 - grip);
    s[ROLL] = (strikes[0] - strikes[1]) * 0.16;

    // It shakes its head like a dog with something in its mouth.
    s[LOOKS_TO] = (strikes[0] - strikes[1]) * 0.2 + Math.sin(time * 34) * 0.5 * thrash;
    s[TILT] = Math.sin(time * 6.1) * 0.15 + Math.sin(time * 29 + 1) * 0.4 * thrash;
    s[OPEN] = lerp(1.05, 0.2, bite);
    s[BREATH] = 1;

    for (const side of [1, -1]) {
      const end = side > 0 ? 0 : 1;
      const share = strikes[end as 0 | 1];
      const rake = rakes[end as 0 | 1];

      // The hand goes up and back in a bow, comes down in front, and rakes across the chest.
      const x = side * lerp(0.5, lerp(0.2, -0.16, rake), share);
      const y = lerp(1.42, 0.24 + Math.sin(rake * Math.PI) * 0.05, share);
      const z = lerp(-0.06, lerp(0.74, 0.46, rake), share) + Math.sin(share * Math.PI) * 0.22;

      setEnd(s, end, {
        x: lerp(x, side * 0.15, grip),
        y: lerp(y, 0.26 + lifted * 0.46, grip),
        z: lerp(z, 0.6 - lifted * 0.1, grip),
        pitch: lerp(lerp(-1.1, 0.5, share), 0.2 - lifted * 0.7, grip),
      });

      setEnd(s, end + 2, {
        x: side * 0.27,
        y: ANKLE,
        z: -0.16 + side * 0.09,
        pitch: 0,
      });
    }
  }

  // Turns the bones into the shape, and lets the hands and feet reach their places. Upright goes
  // from 0 to 1.
  private apply(upright: number): void {
    const { rig, now: s } = this;
    rig.bone(PELVIS).position.set(0, s[HIP_Y]!, s[HIP_Z]!);
    rig.turn(PELVIS, s[PITCH_HIPS]!, s[TWIST]!, s[ROLL]!);
    rig.turn(BELLY, s[PITCH_BELLY]!, -s[TWIST]! * 0.8, 0);
    rig.turn(CHEST, s[PITCH_CHEST]!, -s[TWIST]!, -s[ROLL]! * 0.4);
    rig.turn(NECK, s[PITCH_NECK]!, s[LOOKS_TO]! * 0.4, 0);
    rig.turn(HEAD, s[PITCH_HEAD]!, s[LOOKS_TO]! * 0.6, s[TILT]!);
    rig.turn(JAW, s[OPEN]!);

    const wide = 1 + s[BREATH]! * 0.035;
    rig.bone(CHEST).scale.set(wide, wide, 1);
    rig.root.updateMatrixWorld(true);

    for (let end = 0; end < 4; end++) {
      const side = end % 2 === 0 ? 1 : -1;
      const hand = end < 2;

      // Crawling, the elbows and knees stick out and up like the legs of a spider. Upright they
      // bend like those of a person.
      if (hand) {
        this.pole.set(side * 0.9, lerp(0.5, -0.5, upright), lerp(-0.4, -0.7, upright));
      } else {
        this.pole.set(
          side * lerp(0.8, 0.25, upright),
          lerp(0.75, 0.1, upright),
          lerp(0.6, 1, upright),
        );
      }

      this.reach(hand ? ARMS[end]! : LEGS[end - 2]!, hand, end, upright);
    }
  }

  private reach(first: number, hand: boolean, end: number, upright: number): void {
    const { rig, now: s, toParent } = this;
    const joint = rig.bone(first);

    toParent.copy(joint.parent!.matrixWorld).invert().multiply(rig.root.matrixWorld);
    const at = ENDS + end * 4;

    this.end
      .set(s[at]!, s[at + 1]!, s[at + 2]!)
      .applyMatrix4(toParent)
      .sub(joint.position);

    rig.reach(
      first,
      first + 1,
      this.end,
      this.pole.transformDirection(toParent),
      hand ? FOREARM : SHANK,
      hand ? 'elbow' : 'knee',
    );

    // The hand keeps its own direction, whatever the arm does.
    this.turned.setFromRotationMatrix(this.unscaled.extractRotation(toParent)).invert();

    this.turned
      .multiply(joint.quaternion)
      .multiply(rig.bone(first + 1).quaternion)
      .invert();

    this.wanted.setFromEuler(
      this.angles.set(
        s[at + 3]!,
        (end % 2 === 0 ? 1 : -1) * (hand ? 0.22 : 0.3) * (1 - upright * 0.7),
        0,
        'YXZ',
      ),
    );

    rig
      .bone(first + 2)
      .quaternion.copy(this.turned)
      .multiply(this.wanted);
  }

  // The hair hangs straight down from the head, however the head is held. In front it stays before
  // the face, and at the back it flies when the monster runs.
  private hangLoose(time: number, dt: number): void {
    const { rig, now: s, toParent } = this;
    toParent.copy(rig.bone(HEAD).matrixWorld).invert().multiply(rig.root.matrixWorld);
    this.turned.setFromRotationMatrix(this.unscaled.extractRotation(toParent));

    const jerk = Math.sin(time * 41) * 0.05 * this.growling;
    const ease = 1 - Math.exp(-dt * 14);

    for (const bone of [HAIR_FRONT, HAIR_BACK]) {
      const front = bone === HAIR_FRONT;
      const back = this.hairBack * (front ? 0.2 : 1) + Math.sin(time * 1.3 + bone) * 0.04 + jerk;

      this.wanted.setFromEuler(
        this.angles.set(
          back,
          s[LOOKS_TO]!,
          this.hairSide + s[TILT]! * 0.3 + Math.sin(time * 1.7 + bone) * 0.035,
          'YXZ',
        ),
      );

      this.wanted.premultiply(this.turned).slerp(NO_TURN, 1 - HANGS);
      rig.bone(bone).quaternion.slerp(this.wanted, ease);
    }
  }

  // Where its breath leaves its mouth.
  mouth(place: THREE.Vector3): THREE.Vector3 {
    return place.set(0, -0.02, 0.14).applyMatrix4(this.rig.bone(HEAD).matrixWorld);
  }

  // Where its eyes glow through the hair and which way it looks.
  face(face: Face): Face {
    return readFace(this.rig.bone(HEAD).matrixWorld, 0.068, 0.14, face);
  }
}

const NO_TURN = new THREE.Quaternion();

// Where a hand or foot is in its step. On the ground it goes back as fast as the body goes forward,
// and then it swings to the front again. Lift goes from 0 to 1 and back in that swing.
function pace(at: number, grounded: number, half: number): { z: number; lift: number } {
  const part = at - Math.floor(at);
  if (part < grounded) return { z: lerp(half, -half, part / grounded), lift: 0 };

  const swing = (part - grounded) / (1 - grounded);
  return { z: lerp(-half, half, smoothstep(0, 1, swing)), lift: Math.sin(swing * Math.PI) };
}
