// Driving input: the keyboard and the on-screen controls, merged into one set of
// intentions that the car reads. The keyboard is always live; the on-screen
// controls appear only on a touch screen.

import { addButton } from './hud.js';

const DRIVE_KEYS = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight'
]);

export function hasTouchScreen() {
  return window.matchMedia('(any-pointer: coarse)').matches;
}

export class RaceInput {
  constructor(onRestart, onMute) {
    this.onRestart = onRestart;
    this.onMute = onMute;
    this.held = new Set();
    this.touch = { left: false, right: false, gas: false, brake: false, handbrake: false, boost: false };
    this.controls = { steer: 0, throttle: 0, brake: 0, handbrake: false, boost: false };

    this.onKeyDown = (event) => {
      if (event.code === 'KeyR') {
        if (!event.repeat) this.onRestart();
        return;
      }
      if (event.code === 'KeyM') {
        if (!event.repeat) this.onMute();
        return;
      }
      if (!DRIVE_KEYS.has(event.code)) return;
      // Otherwise Space and the arrow keys also scroll or press the page.
      event.preventDefault();
      this.held.add(event.code);
    };
    this.onKeyUp = (event) => this.held.delete(event.code);
    // A key held as the page loses the keyboard never sends its keyup.
    this.onBlur = () => this.held.clear();

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  pressed(...codes) {
    return codes.some((code) => this.held.has(code));
  }

  /// This frame's controls: steer is -1 (left) to 1 (right); the rest are on or off.
  read() {
    const t = this.touch;
    const c = this.controls;
    const left = t.left || this.pressed('ArrowLeft', 'KeyA');
    const right = t.right || this.pressed('ArrowRight', 'KeyD');
    c.steer = (right ? 1 : 0) - (left ? 1 : 0);
    c.throttle = (t.gas || this.pressed('ArrowUp', 'KeyW')) ? 1 : 0;
    c.brake = (t.brake || this.pressed('ArrowDown', 'KeyS')) ? 1 : 0;
    c.handbrake = t.handbrake || this.pressed('Space');
    c.boost = t.boost || this.pressed('ShiftLeft', 'ShiftRight');
    return c;
  }

  addTouchControls() {
    const button = (icon, label, name, style) => addButton({
      icon,
      label,
      style: { position: 'absolute', ...style },
      onPress: () => { this.touch[name] = true; },
      onRelease: () => { this.touch[name] = false; }
    });
    button('chevron-left', 'Steer left', 'left', { left: '16px', bottom: '16px' });
    button('chevron-right', 'Steer right', 'right', { left: '96px', bottom: '16px' });
    button('chevron-down', 'Brake', 'brake', { right: '96px', bottom: '16px' });
    button('chevron-up', 'Accelerate', 'gas', { right: '16px', bottom: '16px' });
    button('octagon', 'Handbrake', 'handbrake', { right: '16px', bottom: '96px' });
    button('zap', 'Nitro boost', 'boost', { right: '96px', bottom: '96px' });
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }
}
