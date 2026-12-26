/** Actions the player can put on other keys. The arrow keys always work as well. */
export const BINDABLE = {
  throttle: ['Accelerate', 'KeyW'], brake: ['Brake and reverse', 'KeyS'], left: ['Steer left', 'KeyA'], right: ['Steer right', 'KeyD'],
  drift: ['Slide the rear wheel, jump', 'Space'], reset: ['Back to the road, reload', 'KeyR'], camera: ['Change camera', 'KeyV'], use: ['Get on or off, talk, enter', 'KeyE'], run: ['Run', 'ShiftLeft'], crouch: ['Crouch', 'KeyC'], weapon: ['Next weapon', 'KeyQ'], horn: ['Horn', 'KeyH'], map: ['Map', 'KeyM'], mute: ['Sound on or off', 'KeyN'],
};
export const defaultKeys = () => Object.fromEntries(Object.entries(BINDABLE).map(([k, [, code]]) => [k, code]));
/** Saved keys from an older version: new actions get their key, and nobody ends up with two actions on one. */
export function mendKeys(saved = {}) {
  const wanted = defaultKeys(), keys = {}, free = (code) => !Object.values(keys).includes(code);
  // The map took over M; whoever never chose another key for the sound finds it on N.
  if (!saved.map && saved.mute === 'KeyM') saved = { ...saved, mute: undefined };
  for (const k of Object.keys(BINDABLE)) if (saved[k]) keys[k] = saved[k];
  for (const k of Object.keys(BINDABLE)) keys[k] ??= [wanted[k], ...'JKLUIOYTGBXZF'].map((c) => (c.length > 1 ? c : `Key${c}`)).find(free);
  return keys;
}
const HELD = new Set(['throttle', 'brake', 'left', 'right', 'drift', 'run', 'horn']);
const FIXED = { ArrowUp: 'throttle', ArrowDown: 'brake', ArrowLeft: 'left', ArrowRight: 'right', Escape: 'pause', KeyP: 'pause' };
export const RESERVED = new Set([...Object.keys(FIXED), 'Enter', 'Tab', 'MetaLeft', 'MetaRight']);
export const keyName = (code) => code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ').replace(/(Left|Right)$/, ' $1').replace(/^(Shift|Control|Alt) (Left|Right)$/, '$2 $1');

const PAD_ACTIONS = { 3: 'camera', 2: 'reset', 9: 'pause', 1: 'use', 5: 'weapon', 11: 'crouch', 8: 'map' }; // Y, X, Start, B, right shoulder, right stick, Back
const MENU_ACTIONS = { 12: 'up', 13: 'down', 14: 'left', 15: 'right', 0: 'press', 1: 'back', 4: 'zoomOut', 5: 'zoomIn', 8: 'map' }; // D-pad, A, B and the shoulders, while a menu is open

const NEUTRAL = { throttle: 0, brake: 0, steer: 0, drift: false, run: false, horn: false, fire: false, aim: false, lookX: 0, lookY: 0, walk: 0 };

/** Keyboard, gamepad and touch. `script` can replace both, for the autopilot and tests. */
export class Input {
  constructor(settings) {
    this.settings = settings;
    this.down = new Set();
    this.tapped = new Set();
    this.pad = new Set();
    this.listeners = new Set();
    this.script = null;
    this.enabled = false;
    this.state = { ...NEUTRAL };
    this.mouse = { x: 0, y: 0, buttons: new Set() };
    this.captures = false; // the open world holds the mouse
    this.#listenToMouse();
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) { if (e.code !== 'Escape') return; }
      const action = this.#action(e.code);
      if (!action) return;
      if (HELD.has(action)) {
        this.down.add(e.code);
        this.tapped.add(e.code); // a tap can be shorter than a frame
        if (this.enabled) e.preventDefault();
      } else if (!e.repeat) this.#emit(action);
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => { this.down.clear(); this.mouse.buttons.clear(); });
  }

  #listenToMouse() {
    const { mouse } = this, held = () => !!document.pointerLockElement;
    addEventListener('mousemove', (e) => { if (held()) { mouse.x += e.movementX; mouse.y += e.movementY; } });
    addEventListener('mousedown', (e) => {
      if (held()) mouse.buttons.add(e.button);
      else if (this.enabled && this.captures && !e.target.closest?.('button, a, input, label')) this.capture();
    });
    addEventListener('mouseup', (e) => mouse.buttons.delete(e.button));
    addEventListener('contextmenu', (e) => { if (this.enabled && this.captures) e.preventDefault(); });
    addEventListener('wheel', (e) => { if (held() && Math.abs(e.deltaY) > 4) this.#emit(e.deltaY > 0 ? 'weapon' : 'weaponBack'); }, { passive: true });
    // Esc gives the mouse back; the browser does not pass that key on, so the game pauses here.
    document.addEventListener('pointerlockchange', () => { mouse.buttons.clear(); if (!held() && this.enabled && this.captures) this.#emit('pause'); });
  }

  /** Needs a click or key press; browsers refuse otherwise, and the next click tries again. */
  capture() { if (this.captures && !this.script && !this.touch) document.querySelector('canvas').requestPointerLock?.()?.catch?.(() => {}); }
  release() { if (document.pointerLockElement) document.exitPointerLock(); }

  #action(code) {
    if (FIXED[code]) return FIXED[code];
    for (const [action, key] of Object.entries(this.settings.keys)) if (key === code) return action;
    return null;
  }

  /** Shakes the gamepad: strength 0..1, milliseconds. */
  rumble(strength, ms = 160) {
    if (this.settings.rumble === false || !this.state.pad) return;
    navigator.getGamepads?.().find((p) => p?.mapping === 'standard')?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strength), weakMagnitude: Math.min(1, strength * 0.7) }).catch(() => {});
  }

  onAction(fn) { this.listeners.add(fn); }
  /** An action from a button on the screen. */
  press(name) { this.#emit(name); }
  #emit(name) { for (const fn of this.listeners) fn(name); }

  poll() {
    const s = Object.assign(this.state, NEUTRAL), { mouse } = this, look = 0.0023 * (this.settings.lookSpeed ?? 1);
    s.lookX = mouse.x * look; s.lookY = mouse.y * look;
    mouse.x = mouse.y = 0;
    s.fire = mouse.buttons.has(0); s.aim = mouse.buttons.has(2);
    if (this.script) return Object.assign(s, this.script());
    const held = new Set([...this.down, ...this.tapped].map((c) => this.#action(c)));
    this.tapped.clear();
    s.throttle = held.has('throttle') ? 1 : 0;
    s.brake = held.has('brake') ? 1 : 0;
    s.steer = (held.has('left') ? 1 : 0) - (held.has('right') ? 1 : 0);
    s.drift = held.has('drift');
    s.run = held.has('run');
    s.horn = held.has('horn');
    this.touch?.read(s);
    const pad = navigator.getGamepads?.().find((p) => p?.mapping === 'standard');
    s.pad = !!pad && (pad.axes.some((a) => Math.abs(a) > 0.2) || pad.buttons.some((b) => b.pressed) || (s.pad && !this.down.size));
    if (pad) {
      const x = pad.axes[0], dead = 0.12;
      if (Math.abs(x) > dead) s.steer = -Math.sign(x) * ((Math.abs(x) - dead) / (1 - dead)) ** 1.4;
      s.throttle = Math.max(s.throttle, pad.buttons[7].value);
      s.brake = Math.max(s.brake, pad.buttons[6].value);
      s.drift ||= pad.buttons[0].pressed;
      s.horn ||= pad.buttons[10].pressed;
      if (this.captures) {
        const stick = (v) => (Math.abs(v) > dead ? Math.sign(v) * ((Math.abs(v) - dead) / (1 - dead)) ** 1.7 : 0);
        s.lookX += stick(pad.axes[2]) * 0.052 * (this.settings.lookSpeed ?? 1);
        s.lookY += stick(pad.axes[3]) * 0.036 * (this.settings.lookSpeed ?? 1);
        s.walk = -stick(pad.axes[1]);
        s.fire ||= pad.buttons[7].pressed; s.aim ||= pad.buttons[6].pressed; s.run ||= pad.buttons[10].pressed || pad.buttons[4].pressed;
      }
      for (const [i, name] of Object.entries(this.enabled ? PAD_ACTIONS : { ...MENU_ACTIONS, 9: 'pause' })) {
        const pressed = pad.buttons[i]?.pressed;
        if (pressed && !this.pad.has(i)) this.#emit(name);
        if (pressed) this.pad.add(i); else this.pad.delete(i);
      }
    }
    return s;
  }
}
