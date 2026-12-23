// KEYBOARD, MOUSE AND TOUCH
// All three end up as one set of wishes for the shepherd. Ctrl is not used for crouching, because Ctrl and W together
// close the browser tab and no page can prevent that.

import type { CameraRig } from './render/cameraRig.ts';
import { headingOf } from './sim/maths.ts';
import { idleInput, type Input } from './sim/types.ts';
import type { TouchControls } from './ui/touch.ts';

const GAME_KEYS = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'F3'];

export class Controls {
  readonly state: Input = idleInput();
  // Called for keys that are not part of playing, such as pause.
  onCommand: (code: string) => void = () => {};
  // While a menu is open, keys belong to the menu.
  active = false;
  private readonly held = new Set<string>();
  private readonly mouse = { x: 0, y: 0.2 };
  private readonly point = { x: 0, z: 0 };
  private readonly touch: TouchControls;
  private usesTouch = false;
  private crouchLocked = false;
  private lightPressed = false;

  constructor(target: HTMLElement, touch: TouchControls) {
    this.touch = touch;
    touch.onLight = () => (this.lightPressed = true);
    window.addEventListener('keydown', (event) => this.keyDown(event));
    window.addEventListener('keyup', (event) => this.held.delete(event.code));
    window.addEventListener('blur', () => this.held.clear());
    window.addEventListener('pointermove', (event) => this.pointerMove(event));
    target.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button === 0 && this.active) this.lightPressed = true;
    });
    window.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  private pointerMove(event: PointerEvent): void {
    this.usesTouch = event.pointerType !== 'mouse';
    if (this.usesTouch) return;
    this.mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
    this.mouse.y = 1 - (event.clientY / window.innerHeight) * 2;
  }

  private keyDown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (this.active && GAME_KEYS.includes(event.code)) event.preventDefault();
    if (event.repeat) return;
    if (this.active) {
      this.held.add(event.code);
      if (event.code === 'KeyF') this.lightPressed = true;
      if (event.code === 'KeyC') this.crouchLocked = !this.crouchLocked;
    }
    this.onCommand(event.code);
  }

  // Works out what the player wants right now.
  read(camera: CameraRig, playerX: number, playerZ: number): Input {
    const { state, held, touch } = this;
    const pressed = (...codes: string[]) => Number(codes.some((code) => held.has(code)));
    state.moveX = pressed('KeyD', 'ArrowRight') - pressed('KeyA', 'ArrowLeft') + touch.state.moveX;
    state.moveZ = pressed('KeyS', 'ArrowDown') - pressed('KeyW', 'ArrowUp') + touch.state.moveZ;
    const moving = Math.hypot(state.moveX, state.moveZ) > 0.1;
    state.run = held.has('ShiftLeft') || held.has('ShiftRight') || touch.state.run;
    if (state.run && moving) this.crouchLocked = false;
    state.crouch = held.has('Space') || this.crouchLocked || touch.state.crouch;
    state.whistle = held.has('KeyE') || touch.state.whistle;
    if (this.usesTouch) this.aimByTouch(moving);
    else this.aimByMouse(camera, playerX, playerZ);
    state.toggleLight = this.lightPressed;
    this.lightPressed = false;
    return state;
  }

  // The aim runs from the shepherd to the ground under the mouse.
  private aimByMouse(camera: CameraRig, playerX: number, playerZ: number): void {
    camera.groundPoint(this.mouse.x, this.mouse.y, this.point);
    const dx = this.point.x - playerX;
    const dz = this.point.z - playerZ;
    if (Math.hypot(dx, dz) > 0.4) this.state.aim = headingOf(dx, dz);
  }

  // Without a thumb on the right side, the shepherd looks where they walk.
  private aimByTouch(moving: boolean): void {
    const { state, touch } = this;
    if (touch.state.aim !== null) state.aim = touch.state.aim;
    else if (moving) state.aim = headingOf(state.moveX, state.moveZ);
  }

  keepLightPress(): void {
    this.lightPressed = true;
  }

  reset(): void {
    this.held.clear();
    this.crouchLocked = false;
    this.lightPressed = false;
    this.touch.reset();
  }
}
