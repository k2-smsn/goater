// THE VIEW
// Draws one night. It only reads the simulation and never changes it. Positions are blended between
// the last two steps, so motion stays smooth at any frame rate.

import * as THREE from 'three';
import type { Goat } from '../sim/herd.ts';
import { floorAt } from '../sim/layout/boards.ts';
import { angleDelta, approach, lerp, smoothstep } from '../sim/maths.ts';
import type { Player } from '../sim/player.ts';
import type { Simulation } from '../sim/simulation.ts';
import { gustAt } from '../wind.ts';
import { GoatsView } from './bodies/goatsView.ts';
import { Mauling } from './bodies/mauling.ts';
import { MonsterView } from './bodies/monsterView.ts';
import { ShepherdModel } from './bodies/shepherdModel.ts';
import { CameraRig } from './cameraRig.ts';
import { Eyesight } from './eyesight.ts';
import { isUnderRoof, lampPlace } from './land/barn.ts';
import { Ground } from './land/ground.ts';
import { LandMaps } from './land/landMaps.ts';
import { Scenery } from './land/scenery.ts';
import { NoiseTiles } from './land/terrainMap.ts';
import { Lens } from './lens.ts';
import { Beam } from './light/beam.ts';
import type { SharedUniforms } from './light/materials.ts';
import { Motes } from './light/motes.ts';
import { createNightUniforms } from './light/nightShader.ts';
import type { Moment, Stance } from './moment.ts';
import type { Quality } from './quality.ts';
import type { Rgb } from './shapes.ts';
import { Surroundings } from './surroundings.ts';

// The light of the lantern comes from this far before it.
const LAMP_AHEAD = 0.3;

// Goats that are home can be seen from this close, in metres to the middle of the barn.
const ROOF_OPENS_WITHIN = 10;

const HAND_GLOW: Rgb = [1, 0.86, 0.6];
const LAMP_GLOW: Rgb = [1, 0.55, 0.2];

// The breath of a shepherd who is as exhausted as they can be.
const PANTS = { speed: 0.9, strength: 0.09, rate: 9 };

// How large the dark ground under the shepherd is, and how tall they are, in metres.
const SHEPHERD_SHADOW = { halfWidth: 0.38, halfLength: 0.36, height: 1.75 };
const LYING_SHADOW = { halfWidth: 0.42, halfLength: 1, height: 0.35 };

export class View {
  readonly renderer: THREE.WebGLRenderer;
  readonly cameraRig = new CameraRig();

  // 1 moves the base to the side of the picture, to leave room for the title.
  framing = 0;

  private readonly shared: SharedUniforms = {
    night: createNightUniforms(),
    uFrameSeed: { value: 0 },
  };

  readonly eyesight = new Eyesight(this.shared);

  private readonly noise = new NoiseTiles();
  private readonly land = new LandMaps(this.noise);
  private readonly scene = new THREE.Scene();
  private readonly ground = new Ground(this.land.uniforms, this.shared);
  private readonly scenery = new Scenery(this.shared);
  private readonly around: Surroundings;
  private readonly shepherd = new ShepherdModel(this.shared);
  private readonly goats: GoatsView;
  private readonly monster: MonsterView;
  private readonly motes = new Motes(this.shared);
  private readonly beam = new Beam(this.shared);
  private readonly lens = new Lens();
  private readonly mouth = new THREE.Vector3();
  private sim: Simulation | null = null;
  private time = 0;

  // How far the grass has closed over the shepherd, from 0 to 1.
  private covered = 0;

  // Only exists after the monster has caught the shepherd.
  private mauling: Mauling | null = null;

  constructor(canvas: HTMLCanvasElement, quality: Quality) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: quality.antialias,
      powerPreference: 'high-performance',
      stencil: false,
    });

    this.renderer.setClearColor(0x020304);

    // Shaders write finished screen colours themselves.
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.info.autoReset = false;
    this.shared.night.uNoise.value = this.noise.texture;
    this.shared.night.uMist.value = quality.mist;
    this.around = new Surroundings(this.land.uniforms, this.eyesight, this.shared, quality);
    this.goats = new GoatsView(this.shared, this.eyesight, this.around);

    this.monster = new MonsterView(
      this.goats.shapeOf(0),
      this.shared,
      this.eyesight,
      this.around,
      this.cameraRig,
    );

    this.scene.add(
      this.ground.mesh,
      this.scenery.group,
      this.shepherd.rig.mesh,
      this.monster.group,
      this.goats.group,
    );

    this.scene.add(...this.around.objects, this.motes.points, this.beam.mesh, this.lens.mesh);
  }

  // Gets everything ready for a new night. Only what differs between two nights is built again.
  load(sim: Simulation): void {
    const { field, player } = sim;
    const { base } = sim.layout;

    this.sim = sim;
    this.mauling = null;
    this.land.load(field, base);
    this.ground.load(field.size);
    this.scenery.load(field, base);
    this.around.load(field, player.x, player.z);
    this.goats.load(sim.goats);
    this.monster.reset();
    this.eyesight.reset();
    this.lens.reset();
    this.shepherd.standUp();

    // The light comes from just before the lantern, so its front is lit as well.
    const [lampX, lampY, lampZ] = lampPlace(base);

    this.shared.night.uLamp.value.set(lampX, lampY, lampZ + LAMP_AHEAD, 1);
    this.cameraRig.close = 0;
    this.cameraRig.keepInside(field.size);
    this.cameraRig.jumpTo(player.x, player.z);
  }

  // Gives up the connection to the graphics card, which frees everything on it at once.
  dispose(): void {
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  resize(width: number, height: number, ratio: number): void {
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.cameraRig.resize(width, height);

    const pixels = this.cameraRig.pixelsPerMetre(height * ratio);
    this.around.resize(pixels);
    this.motes.resize(pixels);
    this.lens.uniforms.uAspect.value = width / height;
  }

  // Alpha says how far time has moved from the previous step to the current one, from 0 to 1.
  draw(alpha: number, dt: number): void {
    const { sim, cameraRig, around, eyesight } = this;
    if (sim === null) return;

    this.time += dt;
    const { player } = sim;
    const x = lerp(player.prevX, player.x, alpha);
    const z = lerp(player.prevZ, player.z, alpha);
    const facing = player.prevFacing + angleDelta(player.prevFacing, player.facing) * alpha;
    const stance = { x, z, heading: facing };

    if (sim.status === 'caught') {
      this.mauling ??= new Mauling({ x, z }, sim.monster, (atX, atZ) =>
        sim.field.isBlocked(atX, atZ, 0.2),
      );
    }

    const onlooker = {
      field: sim.field,
      shepherd: { x, z },
      camera: cameraRig.camera.position,
      base: sim.layout.base,
    };

    const moment: Moment = { sim, alpha, dt, time: this.time, onlooker, mauling: this.mauling };

    this.updateNight();
    this.poseShepherd(moment, facing, lerp(player.prevPaces, player.paces, alpha));
    eyesight.update(moment, this.shepherd, facing, cameraRig.still);
    around.begin(x, z);
    this.shadeShepherd(moment, stance);
    this.partGrass(player, stance, dt);
    this.monster.draw(moment);
    if (this.monster.startles > 0) this.shepherd.flinch(this.monster.startles);
    this.goats.draw(moment);
    this.openRoof(sim, x, z, dt);
    this.addLampGlows();
    around.end(dt);
    eyesight.finish();

    this.beam.mesh.visible = eyesight.light > 0.01;
    cameraRig.update(stance, { light: eyesight.light, title: this.framing }, moment);
    this.updateLens(moment);
    this.scenery.update(cameraRig.focus.x, cameraRig.focus.z, cameraRig.shows);
    around.grass.update(cameraRig.camera, cameraRig.focus.x, cameraRig.focus.z);
    this.renderer.info.reset();
    this.renderer.render(this.scene, cameraRig.camera);
  }

  // How strong the wind blows right now, from 0 to 1.
  get gust(): number {
    return this.shared.night.uGust.value;
  }

  // Leaves one part of the scene out until the returned function is called, to find out what that
  // part costs.
  hideForMeasuring(part: string): () => void {
    const [tall, short] = this.around.grass.group.children;
    const targets: Record<string, THREE.Object3D | undefined> = {
      tall,
      short,
      ground: this.ground.mesh,
      scenery: this.scenery.group,
      beam: this.beam.mesh,
      lens: this.lens.mesh,
      everything: this.scene,
    };

    const target = targets[part];
    if (target === undefined) return () => {};

    target.traverse((object) => object.layers.set(5));
    return () => target.traverse((object) => object.layers.set(0));
  }

  // THE NIGHT

  private updateNight(): void {
    const { time } = this;
    const { night, uFrameSeed } = this.shared;

    night.uTime.value = time;
    night.uGust.value = gustAt(time);
    night.uLamp.value.w = 1 + Math.sin(time * 9.1) * 0.03 + Math.sin(time * 23.7) * 0.025;
    uFrameSeed.value = (time * 13.7) % 1;
  }

  private addLampGlows(): void {
    const { glows } = this.around;
    const { uHand, uBeam, uLamp } = this.shared.night;

    // On the ground the halo has to be small, or the ground cuts through it.
    const size = this.mauling === null ? 0.75 : lerp(0.75, 0.22, this.mauling.torch.free);

    const { x, y, z, w } = uLamp.value;

    glows.add(uHand.value, size, HAND_GLOW, uBeam.value.w * 0.9);
    glows.add({ x, y, z: z - LAMP_AHEAD }, 2.4, LAMP_GLOW, w * 0.5);
  }

  private updateLens(moment: Moment): void {
    const { lens, cameraRig } = this;
    lens.update(moment, cameraRig.focus);
    this.shared.night.uDread.value = lens.dread;
    if (lens.dread > 0.55 && moment.sim.monster.state === 'chase') {
      cameraRig.bump(lens.dread * 0.35);
    }
  }

  // The roof opens over the shepherd and over any goat that can be seen. Goats that are home are
  // shown while the shepherd is close, and from further away the barn has its whole roof.
  private openRoof(sim: Simulation, x: number, z: number, dt: number): void {
    const { base } = sim.layout;
    const close = Math.hypot(x - base.pen.x, z - base.pen.z) < ROOF_OPENS_WITHIN;
    const shows = (goat: Goat) =>
      goat.home ? close : this.goats.isSeen(goat) && isUnderRoof(base, goat.x, goat.z);
    const open = isUnderRoof(base, x, z) || sim.goats.some(shows);

    this.scenery.roofOpen = approach(this.scenery.roofOpen, open ? 1 : 0, dt * 2.5);
  }

  // THE SHEPHERD

  private poseShepherd(
    { sim, dt, time, onlooker, mauling }: Moment,
    facing: number,
    paces: number,
  ): void {
    const { shepherd } = this;
    const { x, z } = onlooker.shepherd;

    shepherd.rig.standOn(floorAt(sim.layout.base, x, z), dt);
    if (mauling === null) {
      shepherd.pose(sim.player, { x, z, facing, paces, grass: sim.isTall(x, z) ? 1 : 0 }, time, dt);
    } else {
      this.maul(mauling, dt);
    }

    if (shepherd.puffs > 0.1) {
      const cloud = { ...PANTS, strength: PANTS.strength * shepherd.puffs };
      this.around.breath.blow(shepherd.mouth(this.mouth), facing, cloud, dt);
    }
  }

  private maul(mauling: Mauling, dt: number): void {
    mauling.update(dt);
    const lies = mauling.shepherd;

    this.shepherd.fall(mauling, lies.x, lies.z, this.time);
    this.around.trail.push(lies.x, lies.z, 2.6 * Math.min(1, 0.4 + mauling.fallen), 1);
    this.cameraRig.bump(mauling.hits());
    this.cameraRig.close = mauling.close;
  }

  private shadeShepherd({ sim, mauling }: Moment, stance: Stance): void {
    const { rig } = this.shepherd;
    const { base } = sim.layout;

    if (mauling !== null && mauling.fallen > 0.6) {
      const lies = { ...stance, heading: rig.root.rotation.y };
      this.around.shade(base, lies, rig.lift, LYING_SHADOW);
    } else {
      this.around.shade(base, stance, rig.lift, SHEPHERD_SHADOW);
    }
  }

  // Somebody who walks upright leaves a path. In a crouch they only part the blades a little, and
  // the grass closes over them when they keep still.
  private partGrass(player: Player, { x, z, heading }: Stance, dt: number): void {
    const { trail, grass } = this.around;
    if (player.speed > 0.2) {
      trail.push(x, z, player.crouching ? 0.55 : 0.62, player.crouching ? 0.4 : 1);
    } else if (player.crouching) {
      trail.close(x, z, 1, dt);
    }

    this.covered = approach(
      this.covered,
      player.hidden ? (player.speed > 0.2 ? 0.35 : 1) : 0,
      dt * 1.6,
    );

    grass.closeOver(
      x + Math.sin(heading) * 0.2,
      z + Math.cos(heading) * 0.2,
      smoothstep(0, 1, this.covered),
    );
  }
}
