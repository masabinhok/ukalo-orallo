// Controls for phones and tablets. The left thumb steers or walks from wherever it lands, the right side has the
// buttons, and a finger anywhere else looks around. They come with the first touch and go with the first key.

// Name, word on the button, and what it does: hold an input, or send an action once.
const RIDING = [['gas', 'Gas', 'throttle'], ['brake', 'Brake', 'brake'], ['slide', 'Slide', 'drift'], ['horn', 'Horn', 'horn'], ['view', 'View', '!camera'], ['road', 'Road', '!reset']];
const WALKING = [['fire', 'Hit', 'fire'], ['aim', 'Aim', '~aim'], ['jump', 'Jump', 'drift'], ['swap', 'Swap', '!weapon'], ['load', 'Load', '!reset'], ['duck', 'Duck', '!crouch']];
const REACH = 58, RUN = 1.25; // pixels for full steering or walking pace; pulled further than that, the player runs
const LOOK = 2.4; // a finger covers less way than a mouse
const LABELS = { gas: 'Accelerate', brake: 'Brake and reverse', slide: 'Slide the rear wheel', view: 'Change camera', road: 'Back to the road', fire: 'Hit or shoot', swap: 'Next weapon', load: 'Reload', duck: 'Crouch' };

export class TouchControls {
  constructor(parent, game) {
    this.game = game;
    this.input = game.input;
    this.fingers = new Map();
    this.aim = false;
    this.el = document.createElement('div');
    this.el.className = 'touch';
    this.el.hidden = true;
    const button = ([name, word]) => `<button type="button" tabindex="-1" data-t="${name}" aria-label="${LABELS[name] ?? word}">${word}</button>`;
    this.el.innerHTML = `
      <div class="touch-stick" data-s><i></i></div>
      <div class="touch-set riding">${RIDING.map(button).join('')}</div>
      <div class="touch-set walking">${WALKING.map(button).join('')}</div>
      <button type="button" tabindex="-1" class="touch-use" data-t="use" hidden></button>
      <button type="button" tabindex="-1" class="touch-map" data-t="map" aria-label="Map"></button>
      <button type="button" tabindex="-1" class="touch-pause" data-t="pause" aria-label="Pause"><i></i><i></i></button>`;
    parent.append(this.el);
    this.stick = this.el.querySelector('[data-s]');
    this.use = this.el.querySelector('.touch-use');
    this.does = new Map([...RIDING, ...WALKING].map(([name, , what]) => [name, what]));
    for (const name of ['map', 'pause']) this.does.set(name, `!${name}`);
    this.does.set('use', '!use');

    addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') this.#turn(true); else if (e.pointerType === 'mouse') this.#turn(false); }, true);
    addEventListener('keydown', () => this.#turn(false), true);
    this.el.addEventListener('pointerdown', (e) => this.#down(e));
    this.el.addEventListener('pointermove', (e) => this.#move(e));
    for (const name of ['pointerup', 'pointercancel']) this.el.addEventListener(name, (e) => this.#up(e));
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  #turn(on) {
    if (this.on === on) return;
    this.on = on;
    document.body.classList.toggle('by-touch', on);
    this.input.touch = on ? this : null;
    if (!on) this.#let();
  }

  /** Every finger is lifted, for example when a menu opens. */
  #let() {
    for (const f of this.fingers.values()) f.button?.classList.remove('held');
    this.fingers.clear();
    this.#stick(null);
  }

  #down(e) {
    e.preventDefault(); // no mouse events on top of it
    const button = e.target.closest('button'), name = button?.dataset.t, what = this.does.get(name);
    const f = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, button };
    if (button) {
      button.classList.add('held');
      if (what[0] === '!') this.input.press(what.slice(1));
      else if (what[0] === '~') this.aim = !this.aim;
      else f.hold = what;
      f.look = name === 'fire'; // aiming goes on while shooting
      if (f.hold) (this.taps ??= new Set()).add(f.hold); // a tap can be shorter than a frame
    } else if (e.clientX < innerWidth * 0.45 && ![...this.fingers.values()].some((q) => q.stick)) { f.stick = true; this.#stick(f); }
    else f.look = true;
    this.fingers.set(e.pointerId, f);
    this.el.setPointerCapture?.(e.pointerId);
  }

  #move(e) {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    if (f.look) { f.dx += e.clientX - f.x; f.dy += e.clientY - f.y; }
    f.x = e.clientX; f.y = e.clientY;
    if (f.stick) this.#stick(f);
  }

  #up(e) {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    f.button?.classList.remove('held');
    this.fingers.delete(e.pointerId);
    if (f.stick) this.#stick(null);
  }

  #stick(f) {
    const { style, classList } = this.stick, walking = this.walking, clip = (v) => Math.max(-REACH, Math.min(REACH, v));
    classList.toggle('held', !!f);
    style.setProperty('--x', f ? `${f.x0}px` : ''); style.setProperty('--y', f ? `${f.y0}px` : '');
    let dx = f ? f.x - f.x0 : 0, dy = f && walking ? f.y - f.y0 : 0;
    const far = Math.hypot(dx, dy);
    if (walking && far > REACH) { dx *= REACH / far; dy *= REACH / far; }
    style.setProperty('--dx', `${clip(dx)}px`); style.setProperty('--dy', `${clip(dy)}px`);
    classList.toggle('run', walking && far > REACH * RUN);
  }

  /** Adds what the fingers do to the input of this step. */
  read(s) {
    const curve = (v) => Math.sign(v) * Math.min(1, Math.max(0, Math.abs(v) - 0.08) / 0.92) ** 1.35;
    for (const f of this.fingers.values()) {
      if (f.hold) this.#hold(s, f.hold);
      if (f.stick) {
        const x = (f.x - f.x0) / REACH, y = (f.y - f.y0) / REACH;
        s.steer = -curve(x);
        if (this.walking) { s.walk = -curve(y); s.run ||= Math.hypot(x, y) > RUN; }
      }
      if (f.look) {
        const speed = 0.0023 * LOOK * (this.input.settings.lookSpeed ?? 1);
        s.lookX += f.dx * speed; s.lookY += f.dy * speed;
        f.dx = f.dy = 0;
      }
    }
    for (const what of this.taps ?? []) this.#hold(s, what);
    this.taps?.clear();
    if (this.walking && this.aim) s.aim = true;
  }

  #hold(s, what) { s[what] = what === 'throttle' || what === 'brake' ? 1 : true; }

  /** Once per frame: shows what is of use now. */
  update() {
    const { game } = this, shown = !!this.on && game.state === 'riding';
    if (this.el.hidden === shown) { this.el.hidden = !shown; if (!shown) this.#let(); }
    if (!shown) return;
    const { open } = game, walking = !!open?.onFoot, armed = walking && !!open.player.weapon, hint = open?.hint;
    if (walking !== this.walking) { this.walking = walking; this.aim = false; this.#let(); this.el.classList.toggle('walking', walking); }
    if (armed !== this.armed) { this.armed = armed; this.el.classList.toggle('armed', armed); this.el.querySelector('[data-t=fire]').textContent = armed ? 'Fire' : 'Hit'; if (!armed) this.aim = false; }
    this.el.querySelector('[data-t=aim]').classList.toggle('on', this.aim);
    const words = hint?.[1] ?? '';
    if (words !== this.words) { this.words = words; this.use.textContent = words; this.use.hidden = !words; if (hint) this.does.set('use', `!${hint[0]}`); }
  }
}

/** Fills the screen and turns it sideways where the browser allows it. Needs to come from a touch. */
export function fillScreen() {
  if (!document.body.classList.contains('by-touch') || document.fullscreenElement) return;
  document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
}
