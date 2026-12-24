// THE MONSTER IN THE PICTURE
// Draws its body, its eyes and its growl. While it pretends to be a goat, a real goat is drawn in
// its place.

import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import { MUD, TALL } from '../../sim/field.ts';
import { angleDelta, approach, lerp, smoothstep } from '../../sim/maths.ts';
import type { CameraRig } from '../cameraRig.ts';
import type { Eyesight } from '../eyesight.ts';
import { BAR_HEIGHT } from '../light/lightBars.ts';
import type { SharedUniforms } from '../light/materials.ts';
import type { Moment, Surroundings } from '../surroundings.ts';
import { blendFaces, createFace, DarkEyes, drawCloseEyes } from './eyes.ts';
import { GoatModel } from './goatModel.ts';
import { GOAT_SHADOW } from './goatsView.ts';
import { MonsterModel } from './monsterModel.ts';

const CRAWLING_SHADOW = { halfWidth: 0.6, halfLength: 0.8, height: 0.8 };
const UPRIGHT_SHADOW = { halfWidth: 0.46, halfLength: 0.55, height: 1.8 };

// From here on it stands high enough to be seen over the grass, as a share of its full height.
const UPRIGHT = 0.55;

// A goat that is not one is this much darker than a real goat, and has less of the mist over it.
const DISGUISE_TINT = 0.045;
const DISGUISE_HAZE = 0.4;
const PRETENDS = { state: 'frozen' } as const;

// Where the monster is drawn.
interface Place {
  x: number;
  z: number;
  heading: number;
}

export class MonsterView {
  readonly group = new THREE.Group();

  // How much the shepherd starts at a growl that begins in this picture, from 0 to 1. It is 0 when
  // none begins.
  startles = 0;

  private readonly model: MonsterModel;
  private readonly eyesight: Eyesight;
  private readonly around: Surroundings;
  private readonly camera: CameraRig;

  // The goat that the monster pretends to be, and how far it has turned into it, from 0 to 1.
  private readonly disguise: GoatModel;
  private pretence = 0;

  // How well it can be seen, from 0 to 1.
  private fade = 0;

  // How far the empty bar over the goat has appeared, from 0 to 1.
  private bar = 0;
  private eyes = new DarkEyes();

  // Whether the shepherd has heard the growl that is going on.
  private heard = false;
  private readonly face = createFace();
  private readonly goatFace = createFace();
  private readonly mouth = new THREE.Vector3();

  constructor(
    goat: THREE.BufferGeometry,
    shared: SharedUniforms,
    eyesight: Eyesight,
    around: Surroundings,
    camera: CameraRig,
  ) {
    this.eyesight = eyesight;
    this.around = around;
    this.camera = camera;
    this.model = new MonsterModel(shared);
    this.disguise = new GoatModel(0, goat, shared);
    this.disguise.rig.uniforms.uTint.value.setScalar(DISGUISE_TINT);
    this.disguise.rig.uniforms.uHaze.value = DISGUISE_HAZE;
    this.group.add(this.model.rig.mesh, this.disguise.rig.mesh);
  }

  reset(): void {
    this.eyes = new DarkEyes();
    this.fade = 0;
    this.pretence = 0;
  }

  draw(moment: Moment): void {
    const { model, eyesight, around } = this;
    const { sim, alpha, dt, time, mauling } = moment;
    const { monster, field } = sim;

    const place = mauling?.monster ?? {
      x: lerp(monster.prevX, monster.x, alpha),
      z: lerp(monster.prevZ, monster.z, alpha),
      heading: monster.prevHeading + angleDelta(monster.prevHeading, monster.heading) * alpha,
    };

    const { x, z, heading } = place;
    const risen = model.rise > UPRIGHT;
    const flat = !risen && monster.state !== 'mimic';

    const seen =
      mauling !== null
        ? 1
        : eyesight.visibility(field, x, z, risen ? 99 : CONFIG.vision.animalGrassDepth * 0.5, flat);

    this.fade = approach(this.fade, seen, dt * 7);
    const terrain = field.terrainAt(x, z);
    const footing = terrain === TALL ? 'grass' : terrain === MUD ? 'mud' : 'open';

    model.pose(
      monster,
      x,
      z,
      heading,
      alpha,
      time,
      dt,
      sim.player,
      footing,
      mauling && { lift: mauling.monster.y, blows: mauling },
    );

    this.pretend(moment, place);
    const shadow =
      this.pretence > 0.5 ? GOAT_SHADOW : model.rise > UPRIGHT ? UPRIGHT_SHADOW : CRAWLING_SHADOW;

    around.shade(sim.layout.base, x, z, heading, 0, shadow, this.fade);
    this.addEyes(moment, place);
    around.trail.push(x, z, 0.75, 0.95);
    around.grass.openFor(x, z, this.fade);
    this.showGrowl(moment, place);
    eyesight.castShadow(x, z, 0.4, this.fade);
  }

  // While it pretends, the picture shows a real goat instead. When the disguise breaks, the goat
  // turns into the monster.
  private pretend({ sim, dt, time }: Moment, { x, z, heading }: Place): void {
    const { monster, player } = sim;
    const pretends = monster.state === 'mimic';

    this.pretence = approach(this.pretence, pretends ? 1 : 0, dt * (pretends ? 1.6 : 2.8));
    this.model.rig.show(this.fade * (1 - smoothstep(0.3, 0.9, this.pretence)));
    this.disguise.rig.show(this.fade * smoothstep(0.1, 0.7, this.pretence));

    if (this.pretence > 0) {
      const { speed, walked, lit } = monster;
      this.disguise.pose(
        { speed, walked, lit, home: false },
        PRETENDS,
        x,
        z,
        heading,
        player.x,
        player.z,
        time,
        dt,
      );
    }

    // It gets a bar like any goat would, but the bar stays empty.
    const lit = pretends && monster.lit;

    this.bar = approach(this.bar, lit ? 1 : 0, dt * (lit ? 5 : 3));
    this.around.bars.add(x, BAR_HEIGHT, z, 0, this.bar * this.fade);
  }

  // While it pretends, its eyes are where those of the goat are.
  private addEyes({ sim, dt, onlooker, mauling }: Moment, { x, z }: Place): void {
    const { model, around, eyesight } = this;
    const face = model.face(this.face);

    if (mauling !== null) {
      drawCloseEyes(around.glows, face, model.glare, eyesight.light);
      return;
    }

    if (this.pretence > 0) {
      blendFaces(face, this.disguise.face(this.goatFace), smoothstep(0.1, 0.7, this.pretence));
    }

    this.eyes.draw(
      around.eyeGlows,
      face,
      { x, z },
      onlooker,
      model.glare,
      eyesight.beamAt(sim.field, x, z),
      dt,
    );
  }

  // The growl that begins a chase shows in the air, bends the grass around the monster, and shakes
  // the picture when it is close.
  private showGrowl({ sim, dt, time }: Moment, { x, z, heading }: Place): void {
    const { growling } = this.model;
    const { trail, breath } = this.around;
    const away = Math.hypot(x - sim.player.x, z - sim.player.z);
    const growls = growling >= 0.1;

    this.startles = growls && !this.heard ? 1 - smoothstep(10, 45, away) * 0.7 : 0;
    this.heard = growls;
    if (!growls) return;

    this.camera.bump(growling * 0.3 * (1 - smoothstep(6, 26, away)));
    trail.push(
      x + Math.sin(heading) * 1.1,
      z + Math.cos(heading) * 1.1,
      2.2 * growling,
      0.7 + 0.2 * Math.sin(time * 31),
    );

    if (this.fade > 0.5) {
      breath.blow(this.model.mouth(this.mouth), heading, 3.2, 0.16 * growling, 22, dt);
    }
  }
}
