const KEYS = {
  KeyW: 'throttle', ArrowUp: 'throttle', KeyS: 'brake', ArrowDown: 'brake',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'drift',
};
const ACTIONS = { KeyR: 'reset', KeyC: 'camera', Escape: 'pause', KeyP: 'pause', KeyM: 'mute' };
const PAD_ACTIONS = { 3: 'camera', 2: 'reset', 9: 'pause' }; // Y, X, Start
const MENU_ACTIONS = { 12: 'up', 13: 'down', 0: 'press' }; // D-pad and A, while a menu is open

/** Keyboard and gamepad. `script` can replace both, for the autopilot and tests. */
export class Input {
  constructor() {
    this.down = new Set();
    this.pad = new Set();
    this.listeners = new Set();
    this.script = null;
    this.enabled = false;
    this.state = { throttle: 0, brake: 0, steer: 0, drift: false };
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (ACTIONS[e.code] && !e.repeat) this.#emit(ACTIONS[e.code]);
      if (KEYS[e.code]) {
        this.down.add(KEYS[e.code]);
        if (this.enabled) e.preventDefault();
      }
    });
    addEventListener('keyup', (e) => this.down.delete(KEYS[e.code]));
    addEventListener('blur', () => this.down.clear());
  }

  onAction(fn) { this.listeners.add(fn); }
  #emit(name) { for (const fn of this.listeners) fn(name); }

  poll() {
    const s = this.state;
    if (this.script) return Object.assign(s, { throttle: 0, brake: 0, steer: 0, drift: false }, this.script());
    const d = this.down;
    s.throttle = d.has('throttle') ? 1 : 0;
    s.brake = d.has('brake') ? 1 : 0;
    s.steer = (d.has('left') ? 1 : 0) - (d.has('right') ? 1 : 0);
    s.drift = d.has('drift');
    const pad = navigator.getGamepads?.().find((p) => p?.mapping === 'standard');
    if (pad) {
      const x = pad.axes[0];
      const dead = 0.12;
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
