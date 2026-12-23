// TOUCH CONTROLS
// The left half of the screen walks and the right half looks. A stick appears wherever the thumb lands. The three
// buttons at the right edge switch the light, crouch and whistle.

export interface TouchState {
  moveX: number;
  moveZ: number;
  run: boolean;
  aim: number | null;
  crouch: boolean;
  whistle: boolean;
}

const REACH = 56;
const RUN_REACH = 1.45;

interface Stick {
  pointer: number;
  startX: number;
  startY: number;
  element: HTMLElement;
  knob: HTMLElement;
}

export class TouchControls {
  readonly state: TouchState = { moveX: 0, moveZ: 0, run: false, aim: null, crouch: false, whistle: false };
  onLight: () => void = () => {};
  onPause: () => void = () => {};
  private readonly root = document.createElement('div');
  private readonly sticks: { left: Stick; right: Stick };
  private readonly crouchButton: HTMLButtonElement;

  constructor(parent: HTMLElement) {
    this.root.className = 'touch';
    this.root.hidden = true;
    this.sticks = { left: this.createStick(), right: this.createStick() };
    const light = this.createButton('Lamp', 'lamp');
    this.crouchButton = this.createButton('Crouch', 'crouch');
    const whistle = this.createButton('Whistle', 'whistle');
    const pause = this.createButton('Pause', 'pause');
    light.addEventListener('pointerdown', () => this.onLight());
    pause.addEventListener('pointerdown', () => this.onPause());
    this.crouchButton.addEventListener('pointerdown', () => this.setCrouch(!this.state.crouch));
    whistle.addEventListener('pointerdown', () => (this.state.whistle = true));
    for (const kind of ['pointerup', 'pointercancel', 'pointerleave']) whistle.addEventListener(kind, () => (this.state.whistle = false));
    this.root.addEventListener('pointerdown', (event) => this.down(event));
    this.root.addEventListener('pointermove', (event) => this.move(event));
    for (const kind of ['pointerup', 'pointercancel'] as const) this.root.addEventListener(kind, (event) => this.up(event));
    parent.append(this.root);
  }

  show(visible: boolean): void {
    this.root.hidden = !visible;
    if (!visible) this.reset();
  }

  reset(): void {
    Object.assign(this.state, { moveX: 0, moveZ: 0, run: false, aim: null, whistle: false });
    this.setCrouch(false);
    for (const stick of Object.values(this.sticks)) this.release(stick);
  }

  private setCrouch(crouch: boolean): void {
    this.state.crouch = crouch;
    this.crouchButton.setAttribute('aria-pressed', String(crouch));
  }

  private createStick(): Stick {
    const element = document.createElement('div');
    const knob = document.createElement('i');
    element.className = 'stick';
    element.append(knob);
    this.root.append(element);
    return { pointer: -1, startX: 0, startY: 0, element, knob };
  }

  private createButton(label: string, name: string): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `pad ${name}`;
    button.textContent = label;
    this.root.append(button);
    return button;
  }

  private down(event: PointerEvent): void {
    if ((event.target as HTMLElement).closest('button') !== null) return;
    const stick = event.clientX < window.innerWidth / 2 ? this.sticks.left : this.sticks.right;
    if (stick.pointer !== -1) return;
    stick.pointer = event.pointerId;
    stick.startX = event.clientX;
    stick.startY = event.clientY;
    stick.element.style.left = `${event.clientX}px`;
    stick.element.style.top = `${event.clientY}px`;
    stick.element.classList.add('on');
  }

  private move(event: PointerEvent): void {
    const { left, right } = this.sticks;
    const stick = event.pointerId === left.pointer ? left : event.pointerId === right.pointer ? right : null;
    if (stick === null) return;
    const dx = (event.clientX - stick.startX) / REACH;
    const dy = (event.clientY - stick.startY) / REACH;
    const length = Math.hypot(dx, dy);
    const shown = Math.min(length, RUN_REACH) / Math.max(length, 0.001);
    stick.knob.style.transform = `translate(${dx * shown * REACH}px, ${dy * shown * REACH}px)`;
    if (stick === right) {
      if (length > 0.2) this.state.aim = Math.atan2(dx, dy);
      return;
    }
    const scale = length < 0.18 ? 0 : 1 / Math.max(1, length);
    this.state.moveX = dx * scale;
    this.state.moveZ = dy * scale;
    this.state.run = length > RUN_REACH * 0.92;
    if (this.state.run) this.setCrouch(false);
  }

  private up(event: PointerEvent): void {
    const { left, right } = this.sticks;
    if (event.pointerId === left.pointer) {
      Object.assign(this.state, { moveX: 0, moveZ: 0, run: false });
      this.release(left);
    } else if (event.pointerId === right.pointer) {
      this.release(right);
    }
  }

  private release(stick: Stick): void {
    stick.pointer = -1;
    stick.element.classList.remove('on');
    stick.knob.style.transform = '';
  }
}
