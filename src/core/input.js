/** Actions the player can put on other keys. The arrow keys always work as well. */
export const BINDABLE = {
  throttle: ['Accelerate', 'KeyW'], brake: ['Brake and reverse', 'KeyS'], left: ['Steer left', 'KeyA'], right: ['Steer right', 'KeyD'],
  drift: ['Slide the rear wheel', 'Space'], reset: ['Back to the road', 'KeyR'], camera: ['Change camera', 'KeyC'], mute: ['Sound on or off', 'KeyM'],
};
export const defaultKeys = () => Object.fromEntries(Object.entries(BINDABLE).map(([k, [, code]]) => [k, code]));
const HELD = new Set(['throttle', 'brake', 'left', 'right', 'drift']);
const FIXED = { ArrowUp: 'throttle', ArrowDown: 'brake', ArrowLeft: 'left', ArrowRight: 'right', Escape: 'pause', KeyP: 'pause' };
export const RESERVED = new Set([...Object.keys(FIXED), 'Enter', 'Tab', 'MetaLeft', 'MetaRight']);
export const keyName = (code) => code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ').replace(/(Left|Right)$/, ' $1').replace(/^(Shift|Control|Alt) (Left|Right)$/, '$2 $1');

const PAD_ACTIONS = { 3: 'camera', 2: 'reset', 9: 'pause' }; // Y, X, Start
const MENU_ACTIONS = { 12: 'up', 13: 'down', 14: 'left', 15: 'right', 0: 'press', 1: 'back' }; // D-pad, A and B, while a menu is open

/** Keyboard and gamepad. `script` can replace both, for the autopilot and tests. */
export class Input {
  constructor(settings) {
    this.settings = settings;
    this.down = new Set();
    this.pad = new Set();
    this.listeners = new Set();
    this.script = null;
    this.enabled = false;
    this.state = { throttle: 0, brake: 0, steer: 0, drift: false };
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) { if (e.code !== 'Escape') return; }
      const action = this.#action(e.code);
      if (!action) return;
      if (HELD.has(action)) {
        this.down.add(e.code);
        if (this.enabled) e.preventDefault();
      } else if (!e.repeat) this.#emit(action);
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
  }

  #action(code) {
    if (FIXED[code]) return FIXED[code];
    for (const [action, key] of Object.entries(this.settings.keys)) if (key === code) return action;
    return null;
  }

  onAction(fn) { this.listeners.add(fn); }
  #emit(name) { for (const fn of this.listeners) fn(name); }

  poll() {
    const s = Object.assign(this.state, { throttle: 0, brake: 0, steer: 0, drift: false });
    if (this.script) return Object.assign(s, this.script());
    const held = new Set([...this.down].map((c) => this.#action(c)));
    s.throttle = held.has('throttle') ? 1 : 0;
    s.brake = held.has('brake') ? 1 : 0;
    s.steer = (held.has('left') ? 1 : 0) - (held.has('right') ? 1 : 0);
    s.drift = held.has('drift');
    const pad = navigator.getGamepads?.().find((p) => p?.mapping === 'standard');
    if (pad) {
      const x = pad.axes[0], dead = 0.12;
      if (Math.abs(x) > dead) s.steer = -Math.sign(x) * ((Math.abs(x) - dead) / (1 - dead)) ** 1.4;
      s.throttle = Math.max(s.throttle, pad.buttons[7].value);
      s.brake = Math.max(s.brake, pad.buttons[6].value);
      s.drift ||= pad.buttons[0].pressed;
      for (const [i, name] of Object.entries(this.enabled ? PAD_ACTIONS : { ...MENU_ACTIONS, 9: 'pause' })) {
        const pressed = pad.buttons[i]?.pressed;
        if (pressed && !this.pad.has(i)) this.#emit(name);
        if (pressed) this.pad.add(i); else this.pad.delete(i);
      }
    }
    return s;
  }
}
