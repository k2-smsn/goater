// THE VIEW
// Draws one night. It only reads the simulation and never changes it. Positions are blended between the last two
// steps, so motion stays smooth at any frame rate.

import * as THREE from 'three';
import { CONFIG } from '../config.ts';
import { angleDelta, approach, clamp, DEG, lerp, smoothstep } from '../sim/maths.ts';
import { MUD, TALL, type Field } from '../sim/field.ts';
import type { Simulation } from '../sim/simulation.ts';
import { FLOOR, floorAt } from '../sim/boards.ts';
import type { Goat } from '../sim/herd.ts';
import type { Player } from '../sim/player.ts';
import { monsterDread } from '../audio/soundscape.ts';
import { gustAt } from '../wind.ts';
import { isUnderRoof, lampPlace } from './barn.ts';
import { Beam } from './beam.ts';
import { BodyShadows } from './bodyShadows.ts';
import { Breath } from './breath.ts';
import { CameraRig } from './cameraRig.ts';
import { blendFaces, createFace, DarkEyes, drawCloseEyes, EYE_SHINE, type Onlooker } from './eyes.ts';
import { Glows } from './glows.ts';
import { Motes } from './motes.ts';
import { GOAT_HEAD, GoatModel } from './goatModel.ts';
import { Grass } from './grass.ts';
import { createGround } from './ground.ts';
import { createDetailTile, createWearMap } from './groundDetail.ts';
import { Lens, warningLevel } from './lens.ts';
import { LightBars } from './lightBars.ts';
import type { SharedUniforms } from './materials.ts';
import { Mauling } from './mauling.ts';
import { MonsterModel } from './monsterModel.ts';
import { createNightUniforms, DRAWN_WIDER, feetLight } from './nightShader.ts';
import { Scenery } from './scenery.ts';
import type { Quality } from './quality.ts';
import type { Rig } from './rig.ts';
import { ShepherdModel } from './shepherdModel.ts';
import { SightMap } from './sightMap.ts';
import { createTerrainMap, NoiseTiles } from './terrainMap.ts';
import { TrailMap } from './trailMap.ts';

// The light of the lantern comes from this far before it.
const LAMP_AHEAD = 0.3;
// Goats that are home can be seen from this close, in metres to the middle of the barn.
const ROOF_OPENS_WITHIN = 10;
// How large the dark ground under each body is, and how tall the body is, in metres.
const SHEPHERD_SHADOW = { halfWidth: 0.46, halfLength: 0.44, height: 1.75 };
const LYING_SHADOW = { halfWidth: 0.42, halfLength: 1, height: 0.35 };
const GOAT_SHADOW = { halfWidth: 0.5, halfLength: 0.9, height: 1.2 };
const CRAWLING_SHADOW = { halfWidth: 0.6, halfLength: 0.8, height: 0.8 };
const UPRIGHT_SHADOW = { halfWidth: 0.46, halfLength: 0.55, height: 1.8 };
// A goat that is not one is this much darker than a real goat.
const DISGUISE_TINT = 0.045;
const PRETENDS = { state: 'frozen' } as const;

export class View {
  readonly renderer: THREE.WebGLRenderer;
  readonly cameraRig = new CameraRig();
  readonly shared: SharedUniforms = { night: createNightUniforms(), uFrameSeed: { value: 0 } };
  reveal = false;
  // 1 moves the base to the side of the picture, to leave room for the title.
  framing = 0;
  private readonly noise = new NoiseTiles();
  private readonly sight = new SightMap();
  private readonly shepherd: ShepherdModel;
  private readonly monster: MonsterModel;
  // The goat that the monster pretends to be, and how far it has turned into it, from 0 to 1.
  private readonly disguise: GoatModel;
  private pretence = 0;
  private readonly bars = new LightBars();
  private readonly shadows = new BodyShadows();
  private readonly glows = new Glows();
  // The eyes in the dark, which neither the grass nor the dark edge of the picture may swallow.
  private readonly eyeGlows = new Glows(true);
  private readonly breath = new Breath();
  private readonly motes: Motes;
  private readonly lens = new Lens();
  private readonly beam: Beam;
  private readonly spot = new THREE.Vector3();
  private readonly facing = new THREE.Vector3();
  private readonly trail = new TrailMap();
  private readonly grass: Grass;
  private readonly terrain: THREE.IUniform<THREE.Texture | null> = { value: null };
  private readonly wear: THREE.IUniform<THREE.Texture | null> = { value: null };
  private readonly detail = createDetailTile();
  private readonly fieldSize: THREE.IUniform<number> = { value: 1 };
  private scene = new THREE.Scene();
  private ground: THREE.Object3D | undefined;
  private scenery: Scenery | undefined;
  private goats: GoatModel[] = [];
  private goatFade: number[] = [];
  private goatEyes: DarkEyes[] = [];
  private monsterEyes = new DarkEyes();
  private readonly face = createFace();
  private readonly otherFace = createFace();
  private monsterFade = 0;
  private mimicBar = 0;
  private sim: Simulation | null = null;
  private time = 0;
  private lightMix = 0;
  private crouchMix = 0;
  // How far the grass has closed over the shepherd, from 0 to 1.
  private covered = 0;
  // Only exists after the monster has caught the shepherd.
  private mauling: Mauling | null = null;
  // Whether the shepherd has heard the roar that is going on.
  private heard = false;

  constructor(canvas: HTMLCanvasElement, quality: Quality) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality.antialias, powerPreference: 'high-performance', stencil: false });
    this.renderer.setClearColor(0x020304);
    // Shaders write finished screen colours themselves.
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.info.autoReset = false;
    this.shared.night.uSight.value = this.sight.texture;
    this.shared.night.uNoise.value = this.noise.texture;
    this.shepherd = new ShepherdModel(this.shared);
    this.monster = new MonsterModel(this.shared);
    this.disguise = new GoatModel(0, this.shared);
    this.disguise.rig.uniforms.uTint.value.setScalar(DISGUISE_TINT);
    this.disguise.rig.uniforms.uHaze.value = 0.4;
    this.beam = new Beam(this.shared);
    this.motes = new Motes(this.shared);
    const trail = { value: this.trail.texture };
    this.grass = new Grass(this.terrain, this.fieldSize, this.wear, trail, this.shared, quality);
    this.shared.night.uMist.value = quality.mist;
  }

  // Builds everything for a new night and lets go of the old one.
  load(sim: Simulation): void {
    this.disposeScene();
    this.sim = sim;
    this.scene = new THREE.Scene();
    this.terrain.value = createTerrainMap(sim.field, sim.layout.base, this.noise);
    this.wear.value = createWearMap(sim.field, sim.layout.base, this.noise);
    this.fieldSize.value = sim.field.size;
    this.grass.load(sim.field);
    this.trail.clear(sim.player.x, sim.player.z);
    this.ground = createGround(sim.field.size, this.terrain.value, this.wear.value, this.detail, this.shared);
    this.scenery = new Scenery(sim.field, sim.layout.base, this.shared);
    this.scene.add(this.ground, this.scenery.group, this.grass.group);
    this.goats = sim.goats.map((goat) => new GoatModel(goat.id, this.shared));
    this.goatFade = sim.goats.map(() => 0);
    this.goatEyes = sim.goats.map(() => new DarkEyes());
    this.monsterEyes = new DarkEyes();
    this.monsterFade = 0;
    this.pretence = 0;
    this.breath.clear();
    this.scene.add(...this.lasting());
    this.lens.uniforms.uCaught.value = 0;
    this.lens.uniforms.uThreat.value.z = 0;
    for (const goat of this.goats) this.scene.add(goat.rig.mesh);
    // The light comes from just before the lantern, so its front is lit as well.
    const [lampX, lampY, lampZ] = lampPlace(sim.layout.base);
    this.shared.night.uLamp.value.set(lampX, lampY, lampZ + LAMP_AHEAD, 1);
    this.mauling = null;
    this.shepherd.standUp();
    this.cameraRig.close = 0;
    this.cameraRig.keepInside(sim.field.size);
    this.cameraRig.jumpTo(sim.player.x, sim.player.z);
    this.lightMix = 0;
  }

  // Parts that are used again every night.
  private lasting(): THREE.Object3D[] {
    return [this.shepherd.rig.mesh, this.monster.rig.mesh, this.disguise.rig.mesh, this.shadows.mesh, this.bars.mesh, this.glows.points, this.eyeGlows.points, this.motes.points, this.beam.mesh, this.lens.mesh];
  }

  // Frees everything, including the connection to the graphics card.
  dispose(): void {
    this.disposeScene();
    this.grass.dispose();
    for (const object of this.lasting()) {
      if (!(object instanceof THREE.Mesh || object instanceof THREE.Points)) continue;
      object.geometry.dispose();
      (object.material as THREE.Material).dispose();
    }
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  private disposeScene(): void {
    const kept = new Set<THREE.Object3D>(this.lasting());
    this.scene.remove(this.grass.group);
    this.scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || kept.has(object)) return;
      object.geometry.dispose();
      const material = object.material as THREE.ShaderMaterial;
      for (const map of ['uTerrain', 'uWear']) (material.uniforms[map]?.value as THREE.Texture | undefined)?.dispose();
      material.dispose();
    });
  }

  resize(width: number, height: number, ratio: number): void {
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.cameraRig.resize(width, height);
    this.glows.resize(height * ratio, this.cameraRig.camera.fov);
    this.eyeGlows.resize(height * ratio, this.cameraRig.camera.fov);
    this.motes.resize(height * ratio, this.cameraRig.camera.fov);
    this.lens.uniforms.uAspect.value = width / height;
  }

  // Alpha says how far time has moved from the previous step to the current one, from 0 to 1.
  draw(alpha: number, dt: number): void {
    const { sim } = this;
    if (sim === null) return;
    this.time += dt;
    const { player } = sim;
    const x = lerp(player.prevX, player.x, alpha);
    const z = lerp(player.prevZ, player.z, alpha);
    const facing = player.prevFacing + angleDelta(player.prevFacing, player.facing) * alpha;
    this.standOnFloor(sim, this.shepherd.rig, x, z, dt);
    if (sim.status === 'caught') this.maul(sim, x, z, dt);
    else this.shepherd.pose(player, x, z, facing, sim.isTall(x, z) ? 1 : 0, this.time, dt);
    if (this.shepherd.puffs > 0.1) this.breath.blow(this.shepherd.mouth(this.spot), facing, 0.9, 0.09 * this.shepherd.puffs, 9, dt);
    this.updateSight(sim, x, z, facing, dt);
    this.glows.begin();
    this.eyeGlows.begin();
    this.shadows.begin();
    const lies = this.mauling !== null && this.mauling.fallen > 0.6;
    const heading = lies ? this.shepherd.rig.root.rotation.y : facing;
    this.shadows.add(sim.layout.base, x, z, heading, this.shepherd.rig.lift, lies ? LYING_SHADOW : SHEPHERD_SHADOW, 1, this.moonAt(this.shepherd.rig));
    this.trail.follow(x, z);
    this.partGrass(player, x, z, dt);
    this.covered = approach(this.covered, player.hidden ? (player.speed > 0.2 ? 0.35 : 1) : 0, dt * 1.6);
    this.grass.closeOver(x + Math.sin(facing) * 0.2, z + Math.cos(facing) * 0.2, smoothstep(0, 1, this.covered));
    this.grass.closeAll();
    const onlooker: Onlooker = { field: sim.field, shepherd: { x, z }, camera: this.cameraRig.camera.position, base: sim.layout.base };
    this.drawMonster(sim, onlooker, alpha, dt);
    this.drawGoats(sim, onlooker, alpha, dt);
    this.shadows.end();
    this.openRoof(sim, x, z, dt);
    this.sight.finish();
    this.trail.settle(dt);
    this.addLampGlows();
    this.breath.draw(this.glows, dt);
    this.glows.end();
    this.eyeGlows.end();
    this.beam.mesh.visible = this.lightMix > 0.01;
    this.cameraRig.update(x, z, facing, this.lightMix, this.framing, this.time, dt);
    this.updateLens(sim, x, z, dt);
    this.scenery?.update(this.cameraRig.focus.x, this.cameraRig.focus.z, this.cameraRig.shows);
    this.grass.update(this.cameraRig.camera, this.cameraRig.focus.x, this.cameraRig.focus.z);
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.cameraRig.camera);
  }

  // Somebody who walks upright leaves a path. In a crouch they only part the blades a little, and the grass closes over them
  // when they keep still.
  private partGrass(player: Player, x: number, z: number, dt: number): void {
    if (player.speed > 0.2) this.trail.push(x, z, player.crouching ? 0.55 : 0.62, player.crouching ? 0.4 : 1);
    else if (player.crouching) this.trail.close(x, z, 1, dt);
  }

  // How strong the wind blows right now, from 0 to 1.
  get gust(): number {
    return this.shared.night.uGust.value;
  }

  // Leaves one part of the scene out until the returned function is called, to find out what that part costs.
  hideForMeasuring(part: string): () => void {
    const [tall, short] = this.grass.group.children;
    const targets: Record<string, THREE.Object3D | undefined> = {
      tall,
      short,
      ground: this.ground,
      scenery: this.scenery?.group,
      beam: this.beam.mesh,
      lens: this.lens.mesh,
      everything: this.scene,
    };
    const target = targets[part];
    if (target === undefined) return () => {};
    target.traverse((object) => object.layers.set(5));
    return () => target.traverse((object) => object.layers.set(0));
  }

  // THE MAULING

  private maul(sim: Simulation, x: number, z: number, dt: number): void {
    this.mauling ??= new Mauling({ x, z }, sim.monster, (atX, atZ) => sim.field.isBlocked(atX, atZ, 0.2));
    const { mauling } = this;
    mauling.update(dt);
    const lies = mauling.shepherd;
    this.shepherd.fall(mauling, lies.x, lies.z, this.time);
    this.trail.push(lies.x, lies.z, 2.6 * Math.min(1, 0.4 + mauling.fallen), 1);
    this.cameraRig.bump(mauling.hits());
    this.cameraRig.close = mauling.close;
  }

  // WHAT CAN BE SEEN

  private updateSight(sim: Simulation, x: number, z: number, facing: number, dt: number): void {
    const { player } = sim;
    const v = CONFIG.vision;
    const night = this.shared.night;
    this.lightMix = approach(this.lightMix, player.lightOn ? 1 : 0, dt / CONFIG.light.switchTime);
    this.crouchMix = approach(this.crouchMix, player.crouching ? 1 : 0, dt * 4);
    const sees = lerp(v.darkRange, v.lightRange, this.lightMix) * lerp(1, v.crouchFactor, this.crouchMix * (1 - this.lightMix));
    // On the ground, the shepherd only sees far where the fallen flashlight still shines.
    const range = this.mauling === null ? sees : lerp(0.1, sees, this.mauling.light);
    const half = lerp(v.darkHalfAngle, v.lightHalfAngle, this.lightMix) * DEG;
    night.uTime.value = this.time;
    night.uGust.value = gustAt(this.time);
    this.shepherd.lens(night.uHand.value);
    // A flashlight that has fallen out of the hand shows the field from where it lies.
    const dropped = this.mauling !== null && player.lightOn ? this.mauling.torch.free : 0;
    const eyeX = lerp(x, night.uHand.value.x, dropped);
    const eyeZ = lerp(z, night.uHand.value.z, dropped);
    const aim = dropped > 0 ? facing + angleDelta(facing, this.shepherd.aim()) * Math.min(1, dropped * 3) : facing;
    night.uEye.value.set(eyeX, eyeZ);
    night.uAim.value.set(Math.sin(aim), Math.cos(aim));
    night.uGlare.value = this.lightMix;
    night.uFeet.value = feetLight(Math.hypot(x - sim.layout.base.lantern.x, z - sim.layout.base.lantern.z));
    night.uCone.value.set(Math.cos(half * 0.72), Math.cos(half), range, v.nearRadius);
    const beamHalf = CONFIG.light.halfAngle * DEG * DRAWN_WIDER;
    night.uBeam.value.set(Math.cos(beamHalf * 0.8), Math.cos(beamHalf * 1.12), CONFIG.light.range, this.beamPower(sim) * (this.mauling?.light ?? 1));
    night.uReveal.value = this.reveal ? 1 : 0;
    night.uLamp.value.w = 1 + Math.sin(this.time * 9.1) * 0.03 + Math.sin(this.time * 23.7) * 0.025;
    this.shared.uFrameSeed.value = (this.time * 13.7) % 1;
    // Close to the shepherd, the cone of the flashlight is drawn a good deal to the side of where it is measured. So with
    // the light on, the sight map has to know as many directions as with the light off.
    this.sight.update(sim.field, eyeX, eyeZ, aim, v.darkHalfAngle * DEG * 1.25, Math.max(range, CONFIG.light.range));
  }

  // A tired battery dims the beam first and makes it flicker near the end.
  private beamPower(sim: Simulation): number {
    const { battery } = sim.player;
    if (!sim.rules.battery) return this.lightMix;
    const b = CONFIG.battery;
    const dim = lerp(0.42, 1, smoothstep(0, b.dimBelow, battery));
    const weak = 1 - smoothstep(0, b.flickerBelow, battery);
    const flicker = Math.sin(this.time * 31) * Math.sin(this.time * 17.3) * Math.sin(this.time * 7.1);
    return this.lightMix * dim * (1 - weak * smoothstep(0.1, 0.5, flicker) * 0.8);
  }

  // How well an animal can be seen, from 0 to 1. Something that rises above the grass is not hidden by it. The
  // flashlight shows an animal through more grass than the eyes alone, and grass counts twice for one that lies flat.
  private visibility(sim: Simulation, x: number, z: number, grassDepth: number, flat = false): number {
    if (this.reveal) return 1;
    const eye = this.shared.night.uEye.value;
    const aim = this.shared.night.uAim.value;
    const cone = this.shared.night.uCone.value;
    const dx = x - eye.x;
    const dz = z - eye.y;
    const away = Math.hypot(dx, dz);
    const near = 1 - smoothstep(cone.w * 0.7, cone.w * 1.1, away);
    const turn = (dx * aim.x + dz * aim.y) / Math.max(away, 0.01);
    const inCone = smoothstep(cone.y - 0.03, cone.y + 0.03, turn) * (1 - smoothstep(cone.z * 0.92, cone.z * 1.05, away));
    const seen = Math.max(near, inCone);
    if (seen <= 0) return 0;
    if (sim.field.clearLine(eye.x, eye.y, x, z, grassDepth)) return seen;
    const beam = this.shared.night.uBeam.value;
    if (this.lightMix < 0.5 || turn < beam.y || away > beam.z) return 0;
    const light = sim.field.lightBetween(eye.x, eye.y, x, z);
    return (flat ? light * light : light) >= CONFIG.light.weakest ? seen : 0;
  }

  // GLOWS AND EDGES

  private addLampGlows(): void {
    const hand = this.shared.night.uHand.value;
    // On the ground the halo has to be small, or the ground cuts through it.
    const size = this.mauling === null ? 0.75 : lerp(0.75, 0.22, this.mauling.torch.free);
    this.glows.add(hand.x, hand.y, hand.z, size, 1, 0.86, 0.6, this.shared.night.uBeam.value.w * 0.9);
    const lamp = this.shared.night.uLamp.value;
    this.glows.add(lamp.x, lamp.y, lamp.z - LAMP_AHEAD, 2.4, 1, 0.55, 0.2, lamp.w * 0.5);
  }

  // Eyes shine back at the flashlight, a little further than the beam can wake a goat.
  private addEyeShine(sim: Simulation, model: GoatModel, fade: number): void {
    const { player } = sim;
    if (this.lightMix < 0.5 || fade < 0.1) return;
    const head = model.rig.bone(GOAT_HEAD).matrixWorld;
    this.facing.set(0, 0, 1).transformDirection(head);
    this.spot.setFromMatrixPosition(head);
    const dx = player.x - this.spot.x;
    const dz = player.z - this.spot.z;
    const away = Math.hypot(dx, dz);
    const inBeam = smoothstep(0.92, 0.97, -(dx * Math.sin(player.facing) + dz * Math.cos(player.facing)) / Math.max(away, 0.01));
    const towards = smoothstep(-0.1, 0.45, (this.facing.x * dx + this.facing.z * dz) / Math.max(away, 0.01));
    const power = inBeam * towards * fade * smoothstep(1.5, 4, away) * this.shared.night.uBeam.value.w;
    for (const side of [-0.085, 0.085]) {
      this.spot.set(side, 0.05, 0.1).applyMatrix4(head);
      this.glows.add(this.spot.x, this.spot.y, this.spot.z, 0.42, ...EYE_SHINE, power);
    }
  }

  private updateLens(sim: Simulation, x: number, z: number, dt: number): void {
    const { uDread, uHidden, uHome, uThreat, uCaught, uPulse } = this.lens.uniforms;
    const toMonsterX = sim.monster.x - x;
    const toMonsterZ = sim.monster.z - z;
    const away = Math.hypot(toMonsterX, toMonsterZ);
    const warning = sim.status === 'playing' ? warningLevel(sim.monster.state, away) : 0;
    uThreat.value.set(toMonsterX / Math.max(away, 0.01), -toMonsterZ / Math.max(away, 0.01), approach(uThreat.value.z, warning, dt * 1.4));
    uDread.value = approach(uDread.value, sim.status === 'playing' ? monsterDread(sim, away) : 0, dt * 0.9);
    uHidden.value = approach(uHidden.value, sim.player.hidden ? 1 : 0, dt * 2.5);
    uCaught.value = this.mauling === null ? approach(uCaught.value, 0, dt * 9) : this.mauling.dark * 0.95;
    uPulse.value = Math.sin(this.time * 6.5) ** 2;
    this.shared.night.uDread.value = uDread.value;
    if (uDread.value > 0.55 && sim.monster.state === 'chase') this.cameraRig.bump(uDread.value * 0.35);
    // The base is far away on most of the field, so its light is hinted at from the edge of the screen.
    const { base } = sim.layout;
    const dx = base.x - this.cameraRig.focus.x;
    const dz = base.z - this.cameraRig.focus.z;
    const gap = Math.hypot(dx, dz);
    uHome.value.set(dx / gap, -dz / gap, smoothstep(13, 22, gap) * lerp(0.3, 0.13, smoothstep(30, 110, gap)));
  }

  // THE BARN

  // Lifts a body onto the ramp and the floor. It takes a moment, so a step up from the side does not look like a jump.
  private standOnFloor(sim: Simulation, rig: Rig, x: number, z: number, dt: number): void {
    rig.lift = approach(rig.lift, floorAt(sim.layout.base, x, z), dt * 3);
  }

  // The roof opens over the shepherd and over any goat that can be seen. Goats that are home are shown while the shepherd
  // is close, and from further away the barn has its whole roof.
  private openRoof(sim: Simulation, x: number, z: number, dt: number): void {
    if (this.scenery === undefined) return;
    const { base } = sim.layout;
    const close = Math.hypot(x - base.pen.x, z - base.pen.z) < ROOF_OPENS_WITHIN;
    const shows = (goat: Goat) => (goat.home ? close : this.goatFade[goat.id]! > 0.3 && isUnderRoof(base, goat.x, goat.z));
    const open = isUnderRoof(base, x, z) || sim.goats.some(shows);
    this.scenery.roofOpen = approach(this.scenery.roofOpen, open ? 1 : 0, dt * 2.5);
  }

  // How clear a shadow of the moon is at a body, from 0 to 1. There is none under the roof, and next to the flashlight it
  // is hardly noticed.
  private moonAt(rig: Rig): number {
    return (1 - smoothstep(0, FLOOR, rig.lift)) * (1 - 0.7 * this.lightMix);
  }

  // ANIMALS

  // Only the flashlight throws the shadow of an animal. Without it, a shadow would look as if there was a light.
  private castsShadow(fade: number): boolean {
    return fade > 0.4 && this.lightMix > 0;
  }

  private drawMonster(sim: Simulation, onlooker: Onlooker, alpha: number, dt: number): void {
    const { monster } = sim;
    const { mauling } = this;
    const x = mauling?.monster.x ?? lerp(monster.prevX, monster.x, alpha);
    const z = mauling?.monster.z ?? lerp(monster.prevZ, monster.z, alpha);
    const heading = mauling?.monster.heading ?? monster.prevHeading + angleDelta(monster.prevHeading, monster.heading) * alpha;
    const risen = this.monster.rise > 0.55;
    const flat = !risen && monster.state !== 'mimic';
    const seen = mauling !== null ? 1 : this.visibility(sim, x, z, risen ? 99 : CONFIG.vision.animalGrassDepth * 0.5, flat);
    this.monsterFade = approach(this.monsterFade, seen, dt * 7);
    if (monster.state === 'mimic' && monster.lit) this.mimicBar = approach(this.mimicBar, 1, dt * 5);
    else this.mimicBar = approach(this.mimicBar, 0, dt * 3);
    const terrain = sim.field.terrainAt(x, z);
    const footing = terrain === TALL ? 'grass' : terrain === MUD ? 'mud' : 'open';
    this.monster.pose(monster, x, z, heading, alpha, this.time, dt, sim.player, footing, mauling && { lift: mauling.monster.y, blows: mauling });
    this.pretend(sim, x, z, heading, dt);
    const shadow = this.pretence > 0.5 ? GOAT_SHADOW : this.monster.rise > 0.55 ? UPRIGHT_SHADOW : CRAWLING_SHADOW;
    this.shadows.add(sim.layout.base, x, z, heading, 0, shadow, this.monsterFade, this.moonAt(this.monster.rig));
    this.addMonsterEyes(onlooker, x, z, dt);
    this.trail.push(x, z, 0.75, 0.95);
    this.grass.openFor(x, z, this.monsterFade);
    this.showRoar(sim, x, z, heading, dt);
    const eye = this.shared.night.uEye.value;
    if (this.castsShadow(this.monsterFade)) this.sight.addShadow(x, z, eye.x, eye.y, 0.4);
  }

  // While it pretends, the picture shows a real goat instead. When the disguise breaks, the goat turns into the monster.
  private pretend({ monster, player }: Simulation, x: number, z: number, heading: number, dt: number): void {
    const { disguise } = this;
    const pretends = monster.state === 'mimic';
    this.pretence = approach(this.pretence, pretends ? 1 : 0, dt * (pretends ? 1.6 : 2.8));
    show(this.monster.rig, this.monsterFade * (1 - smoothstep(0.3, 0.9, this.pretence)));
    show(disguise.rig, this.monsterFade * smoothstep(0.1, 0.7, this.pretence));
    if (this.pretence <= 0) return;
    const { speed, walked, lit } = monster;
    disguise.pose({ speed, walked, lit, home: false }, PRETENDS, x, z, heading, player.x, player.z, this.time, dt);
  }

  // While it pretends, its eyes are where those of the goat are.
  private addMonsterEyes(onlooker: Onlooker, x: number, z: number, dt: number): void {
    const face = this.monster.face(this.face);
    if (this.mauling !== null) {
      drawCloseEyes(this.glows, face, this.monster.glare, this.lightMix);
      return;
    }
    if (this.pretence > 0) blendFaces(face, this.disguise.face(this.otherFace), smoothstep(0.1, 0.7, this.pretence));
    this.monsterEyes.draw(this.eyeGlows, face, { x, z }, onlooker, this.monster.glare, this.beamAt(onlooker.field, x, z), dt);
  }

  // How well the flashlight reaches a place, from 0 to 1, whatever is left of the battery.
  private beamAt(field: Field, x: number, z: number): number {
    if (this.lightMix <= 0) return 0;
    const eye = this.shared.night.uEye.value;
    const aim = this.shared.night.uAim.value;
    const beam = this.shared.night.uBeam.value;
    const away = Math.hypot(x - eye.x, z - eye.y);
    const turn = ((x - eye.x) * aim.x + (z - eye.y) * aim.y) / Math.max(away, 0.01);
    const inside = smoothstep(beam.y, beam.x, turn) * (1 - smoothstep(beam.z * 0.92, beam.z * 1.05, away));
    return inside > 0 ? this.lightMix * inside * field.lightBetween(eye.x, eye.y, x, z) : 0;
  }

  // The roar shows in the air, bends the grass around the monster, and shakes the picture when it is close.
  private showRoar(sim: Simulation, x: number, z: number, heading: number, dt: number): void {
    const { roaring } = this.monster;
    const away = Math.hypot(x - sim.player.x, z - sim.player.z);
    if (roaring >= 0.1 && !this.heard) this.shepherd.flinch(1 - smoothstep(10, 45, away) * 0.7);
    this.heard = roaring >= 0.1;
    if (!this.heard) return;
    this.cameraRig.bump(roaring * 0.3 * (1 - smoothstep(6, 26, away)));
    this.trail.push(x + Math.sin(heading) * 1.1, z + Math.cos(heading) * 1.1, 2.2 * roaring, 0.7 + 0.2 * Math.sin(this.time * 31));
    if (this.monsterFade > 0.5) this.breath.blow(this.monster.mouth(this.spot), heading, 3.2, 0.16 * roaring, 22, dt);
  }

  private drawGoats(sim: Simulation, onlooker: Onlooker, alpha: number, dt: number): void {
    const { x: eyeX, z: eyeZ } = onlooker.shepherd;
    this.bars.begin();
    for (const herd of sim.herds) {
      for (const goat of herd.goats) {
        const model = this.goats[goat.id]!;
        const x = lerp(goat.prevX, goat.x, alpha);
        const z = lerp(goat.prevZ, goat.z, alpha);
        const heading = goat.prevHeading + angleDelta(goat.prevHeading, goat.heading) * alpha;
        const seen = goat.home ? 1 : this.visibility(sim, x, z, CONFIG.vision.animalGrassDepth);
        const fade = approach(this.goatFade[goat.id]!, seen, dt * 7);
        this.goatFade[goat.id] = fade;
        model.rig.mesh.visible = fade > 0.02;
        model.rig.uniforms.uFade.value = fade;
        this.standOnFloor(sim, model.rig, x, z, dt);
        model.pose(goat, herd, x, z, heading, eyeX, eyeZ, this.time, dt);
        this.shadows.add(sim.layout.base, x, z, heading, model.rig.lift, GOAT_SHADOW, fade, this.moonAt(model.rig));
        this.addEyeShine(sim, model, fade);
        if (goat.speed > 0.2) this.trail.push(x, z, 0.55, 0.8);
        if (!goat.home) this.grass.openFor(x, z, fade);
        if (goat.home) continue;
        if (this.mauling === null) this.goatEyes[goat.id]!.draw(this.eyeGlows, model.face(this.face), { x, z }, onlooker, 0, this.beamAt(sim.field, x, z), dt);
        if (this.castsShadow(fade)) this.sight.addShadow(x, z, eyeX, eyeZ, 0.3);
        const wanted = herd.awake || goat.lit || herd.bar > 0.02 ? 1 : 0;
        this.bars.add(x, 1.72 + model.rig.lift, z, herd.bar, clamp(fade * wanted, 0, 1));
      }
    }
    // A mimic shows a bar like any goat would, but the bar stays empty.
    const { monster } = sim;
    this.bars.add(lerp(monster.prevX, monster.x, alpha), 1.72, lerp(monster.prevZ, monster.z, alpha), 0, this.mimicBar * this.monsterFade);
    this.bars.end();
  }
}

function show(rig: Rig, fade: number): void {
  rig.mesh.visible = fade > 0.02;
  rig.uniforms.uFade.value = fade;
}
