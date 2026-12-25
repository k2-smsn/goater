// MENUS
// Plain text screens over the dark field. Each screen is built when it is opened and removed when
// it is left.

import type { QualityName } from '../render/quality.ts';
import type { SaveData } from '../save.ts';
import { openCredits } from './creditsWindow.ts';
import { button, make } from './elements.ts';

export interface MenuActions {
  start: () => void;
  startOver: () => void;
  resume: () => void;
  leave: () => void;
  change: (change: Partial<SaveData>) => void;
}

export interface EndInfo {
  won: boolean;
  night: number;
  seconds: number;
  best: boolean;
}

const QUALITY_LABELS: [QualityName, string][] = [
  ['low', 'Low'],
  ['medium', 'Medium'],
  ['high', 'High'],
];

const TOUCH_CONTROLS = [
  ['Left thumb', 'Walk. Push further to run'],
  ['Right thumb', 'Look around'],
  ['Lamp', 'Flashlight on and off'],
  ['Crouch', 'Crouch and stand up'],
] as const;

const KEY_CONTROLS = [
  ['W A S D', 'Walk'],
  ['Mouse', 'Look around'],
  ['Click or F', 'Flashlight on and off'],
  ['Shift', 'Hold to run'],
  ['Space or C', 'Hold Space to crouch, or press C to stay down'],
  ['Esc', 'Pause'],
] as const;

// The name of the game. The horns belong to its second letter, and a screen reader only hears the
// word.
function heading(): HTMLElement {
  const title = make('h1', '', 'G', make('span', 'horned', 'o'), 'ater');
  title.setAttribute('aria-label', 'Goater');
  return title;
}

export class Menus {
  private readonly root: HTMLElement;
  private readonly actions: MenuActions;
  private readonly touch: boolean;
  private save: SaveData;
  private back: (() => void) | null = null;

  constructor(parent: HTMLElement, actions: MenuActions, save: SaveData, touch: boolean) {
    this.root = make('div', 'menu');
    this.root.hidden = true;
    this.actions = actions;
    this.save = save;
    this.touch = touch;
    parent.append(this.root);
    this.root.addEventListener('keydown', (event) => this.moveFocus(event));
  }

  get open(): boolean {
    return !this.root.hidden;
  }

  close(): void {
    this.root.hidden = true;
    this.root.replaceChildren();
    this.back = null;
  }

  // Returns true when there was an inner screen to go back from.
  goBack(): boolean {
    if (this.back === null) return false;
    this.back();
    return true;
  }

  private show(
    kind: string,
    back: (() => void) | null,
    ...children: (HTMLElement | string)[]
  ): void {
    this.root.className = `menu ${kind}`;
    this.back = back;
    this.root.replaceChildren(make('div', 'panel', ...children));
    this.root.hidden = false;
    this.root.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }

  title(save: SaveData): void {
    this.save = save;
    const begun = save.night > 1;
    const again = () => this.title(this.save);

    const list = make(
      'nav',
      'choices',
      button(begun ? `Continue, night ${save.night}` : 'Go out into the field', this.actions.start),
    );

    if (begun) list.append(this.startOverButton());
    list.append(
      button('Settings', () => this.settings(again)),
      button('Controls', () => this.controls(again)),
      button('Credits', () => openCredits(this.root)),
    );

    this.show(
      'title',
      null,
      heading(),
      make(
        'p',
        'lead',
        'Your flashlight is the only thing that gets the goat home. It is also what gives you away.',
      ),
      list,
      make('p', 'small', 'Best with headphones, in a dark room.'),
    );
  }

  // Starting over forgets how far the player has come, so it takes a second press.
  private startOverButton(): HTMLButtonElement {
    const label = 'Start again from night 1';
    let sure = false;

    const element = button(label, () => {
      if (sure) this.actions.startOver();
      sure = true;
      element.textContent = `Press again to go back from night ${this.save.night} to night 1`;
    });

    element.addEventListener('blur', () => {
      sure = false;
      element.textContent = label;
    });

    return element;
  }

  pause(): void {
    const again = () => this.pause();
    this.show(
      'dim',
      null,
      make('h2', '', 'Paused'),
      make(
        'nav',
        'choices',
        button('Back to the field', this.actions.resume),
        button('Settings', () => this.settings(again)),
        button('Controls', () => this.controls(again)),
        button('Leave the night', this.actions.leave),
      ),
    );
  }

  end(info: EndInfo): void {
    const heading = info.won ? 'Everyone is home.' : 'It found you.';
    const text = info.won
      ? `Night ${info.night} took ${minutes(info.seconds)}${info.best ? ', your best so far' : ''}.`
      : 'The night starts again, and the field will not be the same.';

    this.show(
      info.won ? 'won' : 'lost',
      null,
      make('h2', '', heading),
      make('p', 'lead', text),
      make(
        'nav',
        'choices',
        button(info.won ? `Go on to night ${info.night + 1}` : 'Try again', this.actions.start),
        button('Back to the title', this.actions.leave),
      ),
    );
  }

  private settings(back: () => void): void {
    const change = (part: Partial<SaveData>) => {
      this.save = { ...this.save, ...part };
      this.actions.change(part);
    };

    const volume = make('input');
    Object.assign(volume, { type: 'range', min: '0', max: '1', step: '0.05', id: 'volume' });
    volume.value = String(this.save.volume);
    volume.addEventListener('input', () => change({ volume: Number(volume.value) }));

    const volumeLabel = make('label', '', 'Volume');
    volumeLabel.htmlFor = 'volume';

    const captions = button('', () => {
      change({ captions: !this.save.captions });
      showCaptions();
    });

    const showCaptions = () => {
      captions.textContent = this.save.captions ? 'On' : 'Off';
      press(captions, this.save.captions);
    };

    captions.setAttribute('aria-label', 'Show sounds on screen');
    showCaptions();

    const rows = [
      row('Picture quality', this.qualityOptions(change)),
      row(volumeLabel, volume),
      row('Show sounds on screen', make('div', 'options', captions)),
    ];

    if (document.fullscreenEnabled) {
      rows.push(row('Full screen', make('div', 'options', button('Switch', toggleFullscreen))));
    }

    this.show('dim', back, make('h2', '', 'Settings'), ...rows, backButton(back));
  }

  // One button for each quality. The chosen one stays pressed.
  private qualityOptions(change: (part: Partial<SaveData>) => void): HTMLElement {
    const options = make('div', 'options');
    options.setAttribute('role', 'group');
    options.setAttribute('aria-label', 'Picture quality');

    for (const [name, label] of QUALITY_LABELS) {
      const option = button(label, () => {
        for (const other of options.children) press(other, other === option);
        change({ quality: name });
      });

      press(option, this.save.quality === name);
      options.append(option);
    }

    return options;
  }

  private controls(back: () => void): void {
    const list = make('dl', 'keys');
    for (const [key, use] of this.touch ? TOUCH_CONTROLS : KEY_CONTROLS) {
      list.append(make('dt', '', key), make('dd', '', use));
    }

    this.show('dim', back, make('h2', '', 'Controls'), list, backButton(back));
  }

  private moveFocus(event: KeyboardEvent): void {
    const step = event.code === 'ArrowDown' ? 1 : event.code === 'ArrowUp' ? -1 : 0;
    if (step === 0) return;

    // An open window scrolls with these keys instead.
    if (this.root.querySelector('dialog') !== null) return;

    const buttons = [...this.root.querySelectorAll<HTMLElement>('button, input')];
    const at = buttons.indexOf(document.activeElement as HTMLElement);

    buttons[(at + step + buttons.length) % buttons.length]?.focus();
    event.preventDefault();
  }
}

// One line of the settings, with its name on the left.
function row(name: HTMLElement | string, setting: HTMLElement): HTMLElement {
  return make('div', 'row', typeof name === 'string' ? make('span', '', name) : name, setting);
}

function backButton(back: () => void): HTMLElement {
  return make('nav', 'choices', button('Back', back));
}

function press(element: Element, pressed: boolean): void {
  element.setAttribute('aria-pressed', String(pressed));
}

function minutes(seconds: number): string {
  const rest = String(Math.floor(seconds % 60)).padStart(2, '0');
  return `${Math.floor(seconds / 60)}:${rest}`;
}

// A browser may refuse to change to the full screen. The game then stays as it is.
function toggleFullscreen(): void {
  const changed =
    document.fullscreenElement === null
      ? document.documentElement.requestFullscreen()
      : document.exitFullscreen();

  changed.catch(() => {});
}
