// THE SHEPHERD

import { CONFIG } from '../config.ts';
import { MUD, TALL, type Terrain } from './field.ts';
import { approach, clamp, DEG, distance, turnTowards } from './maths.ts';
import type { Simulation } from './simulation.ts';
import { BOOT } from './tracks.ts';
import type { Gait, Input } from './types.ts';

export class Player {
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  vx = 0;
  vz = 0;
  facing = 0;
  prevFacing = 0;
  gait: Gait = 'walk';
  crouching = false;
  moving = false;
  lightOn = false;
  battery = 1;
  hidden = false;
  whistling = false;
  // Distance walked since the start, which drives the leg animation.
  walked = 0;
  private sinceStep = 0;
  private sinceWhistle = 99;
  private leftFoot = false;

  constructor(x: number, z: number) {
    this.x = this.prevX = x;
    this.z = this.prevZ = z;
  }

  update(sim: Simulation, input: Input, dt: number): void {
    this.prevX = this.x;
    this.prevZ = this.z;
    this.prevFacing = this.facing;
    this.facing = turnTowards(this.facing, input.aim, CONFIG.player.turnSpeed * DEG * dt);
    this.crouching = input.crouch;
    this.updateLight(sim, input, dt);
    this.move(sim, input, dt);
    this.hidden = this.crouching && !this.lightOn && sim.field.terrainAt(this.x, this.z) === TALL;
    this.whistle(sim, input, dt);
  }

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  private updateLight(sim: Simulation, input: Input, dt: number): void {
    if (input.toggleLight) this.toggleLight(sim);
    if (!sim.rules.battery) return;
    if (this.lightOn) this.battery = Math.max(0, this.battery - dt / CONFIG.battery.seconds);
    const { x, z } = sim.layout.base;
    if (distance(this.x, this.z, x, z) < CONFIG.base.radius) {
      this.battery = Math.min(1, this.battery + dt / CONFIG.battery.rechargeSeconds);
    }
    if (this.lightOn && this.battery <= 0) {
      this.lightOn = false;
      sim.emit('batteryEmpty', this.x, this.z, 1);
    }
  }

  private toggleLight(sim: Simulation): void {
    if (!this.lightOn && this.battery <= 0) {
      sim.emit('batteryEmpty', this.x, this.z, 1);
      return;
    }
    this.lightOn = !this.lightOn;
    sim.emit(this.lightOn ? 'lightOn' : 'lightOff', this.x, this.z, 1);
  }

  private move(sim: Simulation, input: Input, dt: number): void {
    const p = CONFIG.player;
    const pushed = Math.hypot(input.moveX, input.moveZ);
    const scale = pushed > 1 ? 1 / pushed : 1;
    this.moving = pushed > 0.1;
    this.gait = this.crouching ? 'crouch' : input.run && this.moving ? 'run' : 'walk';
    const terrain = sim.field.terrainAt(this.x, this.z);
    const speed = gaitSpeed(this.gait) * terrainFactor(terrain);
    const change = p.acceleration * dt;
    this.vx = approach(this.vx, input.moveX * scale * speed, change);
    this.vz = approach(this.vz, input.moveZ * scale * speed, change);
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    sim.field.resolve(this, p.radius);
    const moved = Math.hypot(this.x - this.prevX, this.z - this.prevZ);
    this.walked += moved;
    this.sinceStep += moved;
    if (this.sinceStep >= strideOf(this.gait)) this.takeStep(sim, terrain);
  }

  private takeStep(sim: Simulation, terrain: Terrain): void {
    this.sinceStep = 0;
    this.leftFoot = !this.leftFoot;
    const loudness = stepNoise(this.gait, terrain);
    sim.emit('step', this.x, this.z, clamp(loudness / CONFIG.noise.mud.run, 0.08, 1));
    sim.makeNoise(this.x, this.z, loudness);
    if (terrain !== MUD) return;
    const heading = Math.atan2(this.vx, this.vz);
    const side = this.leftFoot ? 0.14 : -0.14;
    sim.tracks.add(BOOT, this.x + Math.cos(heading) * side, this.z - Math.sin(heading) * side, heading, sim.time);
  }

  private whistle(sim: Simulation, input: Input, dt: number): void {
    this.whistling = input.whistle;
    this.sinceWhistle += dt;
    if (!input.whistle || this.sinceWhistle < CONFIG.noise.whistleEvery) return;
    this.sinceWhistle = 0;
    sim.emit('whistle', this.x, this.z, 1);
    sim.makeNoise(this.x, this.z, CONFIG.noise.whistle);
  }
}

function gaitSpeed(gait: Gait): number {
  if (gait === 'crouch') return CONFIG.player.crouchSpeed;
  return gait === 'run' ? CONFIG.player.runSpeed : CONFIG.player.walkSpeed;
}

function terrainFactor(terrain: Terrain): number {
  if (terrain === TALL) return CONFIG.player.tallGrassFactor;
  return terrain === MUD ? CONFIG.player.mudFactor : 1;
}

function strideOf(gait: Gait): number {
  if (gait === 'crouch') return CONFIG.noise.strideCrouch;
  return gait === 'run' ? CONFIG.noise.strideRun : CONFIG.noise.strideWalk;
}

function stepNoise(gait: Gait, terrain: Terrain): number {
  if (terrain === TALL) return CONFIG.noise.tallGrass[gait];
  return terrain === MUD ? CONFIG.noise.mud[gait] : CONFIG.noise.shortGrass[gait];
}
