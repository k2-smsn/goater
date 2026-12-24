// THE GAME AROUND THE NIGHTS
// Switches between the title, playing, pausing and the end of a night, and connects the simulation
// to picture, sound, controls and text.

import { Soundscape } from './audio/soundscape.ts';
import { CONFIG } from './config.ts';
import { Controls } from './input.ts';
import type { GameOptions } from './options.ts';
import { FrameStats } from './render/frameStats.ts';
import { AdaptiveResolution, pixelRatio, QUALITY } from './render/quality.ts';
import { View } from './render/view.ts';
import { browserStorage, readSave, type SaveData, writeSave } from './save.ts';
import { Simulation } from './sim/simulation.ts';
import { DebugOverlay } from './ui/debug.ts';
import { Hud } from './ui/hud.ts';
import { type MenuActions, Menus } from './ui/menus.ts';
import { TouchControls } from './ui/touch.ts';

type Mode = 'title' | 'playing' | 'paused' | 'over';

// How long the picture goes on after the end of a night, in seconds. Being caught shows the mauling
// first, which can be skipped with any key or tap after a moment.
const END_PAUSE = { won: 1.6, caught: 2.9 };
const SKIP_AFTER = 1;

// Every night is played on one of this many fields.
const FIELDS = 1_000_000;

export class Game {
  sim: Simulation;
  view: View;
  mode: Mode = 'title';
  readonly stats = new FrameStats();
  readonly sound = new Soundscape();

  private readonly options: GameOptions;
  private readonly stage: HTMLElement;
  private readonly controls: Controls;
  private readonly touchControls: TouchControls;
  private readonly menus: Menus;
  private readonly hud: Hud;
  private readonly debug: DebugOverlay;
  private readonly touch = window.matchMedia('(pointer: coarse)').matches;
  private readonly storage = browserStorage();
  private resolution = new AdaptiveResolution();
  private save: SaveData;
  private behind = 0;
  private last = performance.now();
  private sinceEnd = 0;
  private skipped = false;

  constructor(stage: HTMLElement, ui: HTMLElement, options: GameOptions) {
    this.options = options;
    this.stage = stage;
    this.save = readSave(this.storage, this.touch);
    this.touchControls = new TouchControls(ui);
    this.controls = new Controls(stage, this.touchControls);
    this.hud = new Hud(ui);
    this.menus = new Menus(ui, this.menuActions(), this.save, this.touch);
    this.debug = new DebugOverlay(ui);
    this.view = this.createView();
    this.sim = this.createNight();
    this.applySettings();
    this.listen();

    if (options.debug) this.debug.toggle();
    if (options.skipTitle) this.begin();
    else this.showTitle();

    requestAnimationFrame((now) => this.frame(now));
  }

  // SETTING UP

  private createView(): View {
    const canvas = document.createElement('canvas');
    this.stage.replaceChildren(canvas);

    const view = new View(canvas, { ...QUALITY[this.save.quality], ...this.options.quality });
    view.cameraRig.still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    view.framing = this.mode === 'title' ? 1 : 0;
    this.resolution = new AdaptiveResolution();

    return view;
  }

  private createNight(): Simulation {
    const sim = new Simulation(
      this.options.seed ?? Math.floor(Math.random() * FIELDS),
      this.options.night ?? this.save.night,
    );

    this.view.load(sim);
    this.resize();
    this.behind = 0;

    return sim;
  }

  private listen(): void {
    window.addEventListener('resize', () => this.resize());

    // Leaving the window pauses the game, except while a check is driving it.
    if (!this.options.debug) {
      window.addEventListener('blur', () => this.pause());
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this.pause();
      });
    }

    // A tap only counts once the finger leaves the screen, and a browser may also stop the sound
    // again later. So every press starts it, and not only the first one.
    for (const kind of ['pointerdown', 'pointerup', 'keydown']) {
      window.addEventListener(kind, () => this.sound.start());
    }

    window.addEventListener('keydown', (event) => {
      if (!event.repeat) this.skipEnd();
    });
    window.addEventListener('pointerdown', () => this.skipEnd());
    this.controls.onCommand = (code) => this.command(code);
    this.touchControls.onPause = () => this.pause();
  }

  private skipEnd(): void {
    if (this.sim.status === 'caught' && this.sinceEnd > SKIP_AFTER) this.skipped = true;
  }

  private command(code: string): void {
    if (code === 'Escape' && !this.menus.goBack()) {
      if (this.mode === 'playing') this.pause();
      else if (this.mode === 'paused') this.resume();
    }

    if (code === 'F3') this.debug.toggle();
    if (code === 'KeyR' && this.debug.open) this.view.eyesight.reveal = !this.view.eyesight.reveal;
  }

  private menuActions(): MenuActions {
    return {
      start: () => this.startNext(),
      startOver: () => this.startOver(),
      resume: () => this.resume(),
      leave: () => this.leave(),
      change: (part) => this.change(part),
    };
  }

  private change(part: Partial<SaveData>): void {
    const rebuild = part.quality !== undefined && part.quality !== this.save.quality;
    this.save = { ...this.save, ...part };
    writeSave(this.storage, this.save);
    this.applySettings();
    if (!rebuild) return;

    // Edge smoothing can only be chosen when a picture is first set up, so a new quality gets a new
    // one.
    this.view.dispose();
    this.view = this.createView();
    this.view.load(this.sim);
    this.resize();
  }

  private applySettings(): void {
    this.sound.setVolume(this.save.volume);
    this.hud.showCaptions = this.save.captions;
  }

  private resize(): void {
    const limit = this.options.quality?.maxRatio ?? QUALITY[this.save.quality].maxRatio;
    const { innerWidth, innerHeight, devicePixelRatio } = window;
    const ratio = pixelRatio(limit, innerWidth, innerHeight, devicePixelRatio);

    this.view.resize(innerWidth, innerHeight, ratio * this.resolution.scale);
  }

  // MOVING BETWEEN SCREENS

  private showTitle(): void {
    this.setMode('title');
    this.hud.clear();
    this.menus.title(this.save);
  }

  private startNext(): void {
    // The night behind the title has not been played yet, so it can be used as it is.
    if (this.mode !== 'title') this.sim = this.createNight();
    this.begin();
  }

  private startOver(): void {
    this.change({ night: 1 });
    this.sim = this.createNight();
    this.begin();
  }

  // The first night teaches the game, so its hints come back whenever it is started from the title.
  // Trying again after being caught does not repeat them.
  private begin(): void {
    if (this.mode === 'title' && this.sim.rules.night === 1) this.change({ hints: [] });
    this.menus.close();
    this.setMode('playing');
    this.hud.clear();
    this.hud.startNight(this.sim);
  }

  private pause(): void {
    if (this.mode !== 'playing' || this.sim.status !== 'playing') return;

    this.setMode('paused');
    this.sound.pause();
    this.menus.pause();
  }

  private resume(): void {
    this.menus.close();
    this.sound.resume();
    this.setMode('playing');
  }

  private leave(): void {
    this.sim = this.createNight();
    this.sound.resume();
    this.showTitle();
  }

  private finish(): void {
    const { status, time, rules } = this.sim;
    const won = status === 'won';
    const before = this.save.best[rules.night];
    const best = won && (before === undefined || time < before);

    if (won) {
      const times = best ? { ...this.save.best, [rules.night]: Math.round(time) } : this.save.best;
      this.change({ night: rules.night + 1, best: times });
    }

    this.setMode('over');
    this.hud.clear();
    this.menus.end({ won, night: rules.night, seconds: time, best: best && before !== undefined });
  }

  private setMode(mode: Mode): void {
    this.mode = mode;
    this.controls.reset();
    this.controls.active = mode === 'playing';
    this.touchControls.show(mode === 'playing' && this.touch);
    this.stage.classList.toggle('playing', mode === 'playing');
    this.view.framing = mode === 'title' ? 1 : 0;
    this.sinceEnd = 0;
    this.skipped = false;
  }

  // EVERY FRAME

  private frame(now: number): void {
    requestAnimationFrame((next) => this.frame(next));
    const started = performance.now();
    const gap = Math.min(now - this.last, 250);
    const dt = gap / 1000;

    this.last = now;
    if (this.mode === 'playing') this.play(dt);

    const moves = this.mode === 'playing' && this.sim.status === 'playing';
    const alpha = moves ? this.behind / CONFIG.time.step : 1;
    this.view.draw(alpha, this.mode === 'paused' ? 0 : dt);

    this.debug.update(this.sim, this.view, this.stats, dt);
    this.stats.add(gap, performance.now() - started);
    if (!this.options.fixedResolution && this.resolution.update(this.stats, dt)) this.resize();
    if (this.mode !== 'paused') this.sound.update(this.sim, dt, this.view.gust);
  }

  private play(dt: number): void {
    const { sim } = this;
    const { speed } = this.options;
    const { step, maxStepsPerFrame } = CONFIG.time;

    this.behind = Math.min(this.behind + dt * speed, step * maxStepsPerFrame * speed);

    const input = this.controls.read(this.view.cameraRig, sim.player.x, sim.player.z);
    while (this.behind >= step) {
      sim.step(input);
      input.toggleLight = false;
      this.behind -= step;
    }

    // A light switch pressed between two steps is kept for the next one.
    if (input.toggleLight) this.controls.keepLightPress();

    for (const event of sim.events) {
      this.sound.react(event);
      this.hud.react(event, sim, this.view.cameraRig);
    }

    sim.events.length = 0;
    if (sim.status === 'playing') {
      this.showHints(dt);
      return;
    }

    this.sinceEnd += dt;
    if (this.skipped || this.sinceEnd >= END_PAUSE[sim.status]) this.finish();
  }

  private showHints(dt: number): void {
    const shown = this.hud.update(this.sim, this.save.hints, this.touch, dt);
    if (shown !== null) this.change({ hints: [...this.save.hints, shown] });
  }
}
