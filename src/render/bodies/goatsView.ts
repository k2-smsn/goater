// THE GOATS IN THE PICTURE

import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import type { Goat, Herd } from '../../sim/herd.ts';
import { floorAt } from '../../sim/layout/boards.ts';
import { angleDelta, approach, clamp, lerp, smoothstep } from '../../sim/maths.ts';
import type { Player } from '../../sim/player.ts';
import type { Eyesight } from '../eyesight.ts';
import { BAR_HEIGHT } from '../light/lightBars.ts';
import type { SharedUniforms } from '../light/materials.ts';
import type { Moment } from '../moment.ts';
import type { Surroundings } from '../surroundings.ts';
import { createFace, DarkEyes, EYE_SHINE } from './eyes.ts';
import { GOAT_HEAD, goatShape } from './goatBody.ts';
import { GoatModel } from './goatModel.ts';

export const GOAT_SHADOW = { halfWidth: 0.5, halfLength: 0.9, height: 1.2 };

interface Shown {
  model: GoatModel;
  eyes: DarkEyes;

  // How well it can be seen, from 0 to 1.
  fade: number;
}

export class GoatsView {
  readonly group = new THREE.Group();

  private readonly shared: SharedUniforms;
  private readonly eyesight: Eyesight;
  private readonly around: Surroundings;

  // One shape for each goat there can be. They are built when they are first needed, and then stay
  // for the next nights.
  private readonly shapes: THREE.BufferGeometry[] = [];
  private shown: Shown[] = [];
  private readonly face = createFace();
  private readonly spot = new THREE.Vector3();
  private readonly facing = new THREE.Vector3();

  constructor(shared: SharedUniforms, eyesight: Eyesight, around: Surroundings) {
    this.shared = shared;
    this.eyesight = eyesight;
    this.around = around;
  }

  shapeOf(id: number): THREE.BufferGeometry {
    this.shapes[id] ??= goatShape(id);
    return this.shapes[id];
  }

  load(goats: readonly Goat[]): void {
    this.group.clear();
    for (const { model } of this.shown) model.dispose();

    this.shown = goats.map(({ id }) => ({
      model: new GoatModel(id, this.shapeOf(id), this.shared),
      eyes: new DarkEyes(),
      fade: 0,
    }));

    for (const { model } of this.shown) this.group.add(model.rig.mesh);
  }

  isSeen(goat: Goat): boolean {
    return this.shown[goat.id]!.fade > 0.3;
  }

  draw(moment: Moment): void {
    for (const herd of moment.sim.herds) {
      for (const goat of herd.goats) this.drawGoat(moment, herd, goat);
    }
  }

  private drawGoat(moment: Moment, herd: Herd, goat: Goat): void {
    const { eyesight, around } = this;
    const { sim, alpha, dt, onlooker, mauling } = moment;
    const { base } = sim.layout;
    const shown = this.shown[goat.id]!;
    const { model } = shown;
    const x = lerp(goat.prevX, goat.x, alpha);
    const z = lerp(goat.prevZ, goat.z, alpha);
    const heading = goat.prevHeading + angleDelta(goat.prevHeading, goat.heading) * alpha;
    const stance = { x, z, heading };
    const seen = goat.home
      ? 1
      : eyesight.visibility(sim.field, x, z, CONFIG.vision.animalGrassDepth);
    const fade = approach(shown.fade, seen, dt * 7);

    shown.fade = fade;
    model.rig.show(fade);
    model.rig.standOn(floorAt(base, x, z), dt);
    model.pose(goat, herd, stance, onlooker.shepherd, moment);
    around.shade(base, stance, model.rig.lift, GOAT_SHADOW, fade);
    this.addEyeShine(sim.player, model, fade);
    if (goat.speed > 0.2) around.trail.push(x, z, 0.55, 0.8);
    if (goat.home) return;

    around.grass.openFor(x, z, fade);
    if (mauling === null) {
      const looks = { red: 0, lit: eyesight.beamAt(sim.field, x, z) };
      shown.eyes.draw(around.eyeGlows, model.face(this.face), stance, onlooker, looks, dt);
    }

    eyesight.castShadow(x, z, 0.3, fade);
    const wanted = herd.awake || goat.lit || herd.bar > 0.02 ? 1 : 0;

    around.bars.add(x, BAR_HEIGHT + model.rig.lift, z, herd.bar, clamp(fade * wanted, 0, 1));
  }

  // Eyes shine back at the flashlight, a little further than the beam can wake a goat.
  private addEyeShine(player: Player, model: GoatModel, fade: number): void {
    if (this.eyesight.light < 0.5 || fade < 0.1) return;

    const head = model.rig.bone(GOAT_HEAD).matrixWorld;
    this.facing.set(0, 0, 1).transformDirection(head);
    this.spot.setFromMatrixPosition(head);

    const dx = player.x - this.spot.x;
    const dz = player.z - this.spot.z;
    const away = Math.hypot(dx, dz);

    const inBeam = smoothstep(
      0.92,
      0.97,
      -(dx * Math.sin(player.facing) + dz * Math.cos(player.facing)) / Math.max(away, 0.01),
    );

    const towards = smoothstep(
      -0.1,
      0.45,
      (this.facing.x * dx + this.facing.z * dz) / Math.max(away, 0.01),
    );

    const power =
      inBeam * towards * fade * smoothstep(1.5, 4, away) * this.shared.night.uBeam.value.w;

    for (const side of [-0.085, 0.085]) {
      this.spot.set(side, 0.05, 0.1).applyMatrix4(head);
      this.around.glows.add(this.spot, 0.42, EYE_SHINE, power);
    }
  }
}
