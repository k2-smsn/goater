// TEXT DURING PLAY
// Hints at the bottom, one line at the start of a night, and captions that show where a sound came
// from.

import { CONFIG } from '../config.ts';
import type { CameraRig } from '../render/cameraRig.ts';
import type { Simulation } from '../sim/simulation.ts';
import type { EventKind, GameEvent } from '../sim/types.ts';
import { nextHint, nightIntro } from './hints.ts';

const HINT_SECONDS = 6.5;
const INTRO_SECONDS = 4.5;
const CAPTION_SECONDS = 1.6;

// Which sounds get a caption, and how far away they can be.
const CAPTIONS: Partial<Record<EventKind, { text: string; reach: number; threat?: boolean }>> = {
  bleat: { text: 'bleat', reach: CONFIG.goat.earshot },
  bolt: { text: 'frightened bleat', reach: CONFIG.goat.earshot },
  notice: { text: 'growl', reach: 55, threat: true },
  growl: { text: 'loud growl', reach: 120, threat: true },
  monsterStep: { text: 'rustling', reach: 18, threat: true },
};

interface Caption {
  element: HTMLElement;
  left: number;
}

export class Hud {
  private readonly hint = document.createElement('p');
  private readonly intro = document.createElement('div');
  private readonly captions: Caption[] = [];
  private hintLeft = 0;
  private urgent = false;
  private quiet = 0;
  private introLeft = 0;

  showCaptions = false;

  constructor(parent: HTMLElement) {
    this.hint.className = 'hint';
    this.hint.setAttribute('role', 'status');
    this.intro.className = 'intro';
    parent.append(this.intro, this.hint);

    for (let i = 0; i < 6; i++) {
      const element = document.createElement('span');
      element.className = 'caption';
      parent.append(element);
      this.captions.push({ element, left: 0 });
    }
  }

  startNight(sim: Simulation): void {
    const { night, goats } = sim.rules;
    const heading = document.createElement('h2');

    heading.textContent = `Night ${night}`;
    const line = document.createElement('p');

    line.textContent = nightIntro(night, goats);
    this.intro.replaceChildren(heading, line);
    this.intro.classList.add('on');
    this.introLeft = INTRO_SECONDS;
    this.quiet = INTRO_SECONDS;
    this.hideHint();
  }

  clear(): void {
    this.hideHint();
    this.introLeft = 0;
    this.intro.classList.remove('on');

    for (const caption of this.captions) {
      caption.left = 0;
      caption.element.classList.remove('on');
    }
  }

  private hideHint(): void {
    this.hintLeft = 0;
    this.hint.classList.remove('on');
  }

  // Shows the next useful hint and returns its name, so it can be remembered as shown.
  update(sim: Simulation, shown: readonly string[], touch: boolean, dt: number): string | null {
    this.introLeft -= dt;
    if (this.introLeft <= 0) this.intro.classList.remove('on');
    this.updateCaptions(dt);
    this.hintLeft -= dt;
    this.quiet -= dt;

    const danger = sim.monster.isAfterPlayer || sim.monster.state === 'investigate';
    const busy = this.hintLeft > 0;
    if (busy && (this.urgent || !danger)) return null;

    this.hint.classList.remove('on');
    this.hintLeft = 0;
    if (this.quiet > 0 && !danger) return null;

    const next = nextHint(sim, shown);
    if (next === null || (danger && next.urgent !== true)) return null;

    this.urgent = next.urgent === true;
    this.hint.textContent = touch ? (next.touchText ?? next.text) : next.text;
    this.hint.classList.add('on');
    this.hintLeft = HINT_SECONDS;
    this.quiet = HINT_SECONDS + 1.5;

    return next.id;
  }

  // CAPTIONS

  react(event: GameEvent, sim: Simulation, camera: CameraRig): void {
    if (event.kind === 'caught') this.clear();
    const kind = CAPTIONS[event.kind];
    if (!this.showCaptions || kind === undefined) return;

    const dx = event.x - sim.player.x;
    const dz = event.z - sim.player.z;
    const away = Math.hypot(dx, dz);
    if (away > kind.reach || away < 1) return;

    // A sound that is still showing is moved instead of shown twice.
    const caption =
      this.captions.find((c) => c.left > 0 && c.element.textContent === kind.text) ??
      this.captions.find((c) => c.left <= 0);
    if (caption === undefined) return;

    const at = camera.screenPoint(
      sim.player.x + (dx / away) * Math.min(away, 60),
      sim.player.z + (dz / away) * Math.min(away, 60),
    );

    const spread = Math.max(1, Math.abs(at.x) / 0.88, Math.abs(at.y) / 0.84);
    caption.element.style.left = `${(at.x / spread + 1) * 50}%`;
    caption.element.style.top = `${(1 - at.y / spread) * 50}%`;
    caption.element.textContent = kind.text;
    caption.element.classList.toggle('threat', kind.threat === true);
    caption.element.classList.add('on');
    caption.left = CAPTION_SECONDS;
  }

  private updateCaptions(dt: number): void {
    for (const caption of this.captions) {
      if (caption.left <= 0) continue;
      caption.left -= dt;
      if (caption.left <= 0) caption.element.classList.remove('on');
    }
  }
}
