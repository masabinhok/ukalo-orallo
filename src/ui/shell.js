import { VEHICLES } from '../vehicle/tuning.js';
import { formatTime } from '../race/race.js';
import { getBest } from '../core/storage.js';

const PLACES = {
  mustang: { label: 'Upper Mustang', note: 'The real Beni–Lo Manthang road past Chhusang, 5.5 km' },
  practice: { label: 'Practice ground', note: 'A small dirt circuit with a few jumps, two laps' },
};
const MODES = { free: 'Free ride', trial: 'Time trial' };
const CONTROLS = [
  ['Accelerate', 'W or ↑', 'Right trigger'], ['Brake, then reverse', 'S or ↓', 'Left trigger'], ['Steer', 'A D or ← →', 'Left stick'],
  ['Slide the rear wheel', 'Space', 'A'], ['Back to the road', 'R', 'X'], ['Chase or helmet view', 'C', 'Y'], ['Pause', 'Esc or P', 'Start'], ['Sound on or off', 'M', ''],
];

const esc = (s) => String(s).replace(/[&<"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '"': '&quot;' }[c]));

/** Menus on top of the 3D view. One screen is visible at a time; `actions` talks to the game. */
export class Shell {
  constructor(parent, settings, actions) {
    this.settings = settings;
    this.actions = actions;
    this.mode = 'free';
    this.el = document.createElement('div');
    this.el.className = 'shell';
    parent.append(this.el);
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-do]');
      if (b) this.#run(b.dataset.do, b.dataset.value);
    });
    this.el.addEventListener('input', (e) => {
      if (e.target.name === 'volume') { this.settings.volume = e.target.value / 100; this.actions.volume(this.settings.volume); }
    });
    this.el.addEventListener('change', (e) => {
      if (['quality', 'vehicle', 'level'].includes(e.target.name)) this.actions.choose(e.target.name, e.target.value);
    });
    addEventListener('keydown', (e) => this.#keys(e));
  }

  #run(name, value) {
    this.actions.sound();
    if (name === 'mode') { this.mode = value; this.show('setup'); } else if (name === 'show') this.show(value);
    else if (name === 'back') this.show(this.returnTo ?? 'title');
    else this.actions[name]?.(value);
  }

  #keys(e) {
    if (!this.screen) return;
    if (e.code === 'Escape' && ['settings', 'controls', 'setup'].includes(this.screen)) {
      e.stopImmediatePropagation();
      this.show(this.screen === 'setup' ? 'title' : this.returnTo ?? 'title');
    }
    if ((e.code === 'ArrowDown' || e.code === 'ArrowUp') && e.target.type !== 'range' && e.target.type !== 'radio') this.move(e.code === 'ArrowDown' ? 1 : -1, e);
  }

  /** Moves the focus through the menu; also used by the gamepad. */
  move(step, event) {
    const items = [...this.el.querySelectorAll('button, input:checked, input[type=range]')];
    if (!items.length) return;
    event?.preventDefault();
    const at = items.indexOf(document.activeElement);
    items[at < 0 ? 0 : (at + step + items.length) % items.length].focus();
  }
  press() { if (this.el.contains(document.activeElement)) document.activeElement.click(); }

  hide() { this.screen = null; this.el.hidden = true; this.el.innerHTML = ''; }

  show(screen, data) {
    if (['title', 'pause'].includes(screen)) this.returnTo = screen;
    this.screen = screen;
    this.el.hidden = false;
    this.el.dataset.screen = screen;
    this.el.innerHTML = this[`_${screen}`](data);
    this.actions.screen?.(screen);
    if (!['loading', 'error'].includes(screen)) this.el.querySelector('[data-first]')?.focus({ preventScroll: true });
  }

  _loading(text = 'Loading the valley') {
    return `<div class="loading" role="status"><p class="wordmark" lang="ne">उकालो ओरालो</p><p>${esc(text)}</p><div class="stripes run"></div></div>`;
  }

  _error(text) {
    return `<div class="loading" role="alert"><p class="wordmark" lang="ne">उकालो ओरालो</p><h2>The game could not start</h2><p>${esc(text)}</p><button class="go" data-do="reload">Try again</button></div>`;
  }

  _title() {
    return `<main class="panel title">
      <h1><span class="wordmark" lang="ne">उकालो ओरालो</span><span class="latin">Ukalo Orallo</span></h1>
      <p class="lede">Uphill, downhill: ride through Upper Mustang, Nepal.</p>
      <nav class="menu">
        <button data-do="mode" data-value="free" data-first>Free ride</button>
        <button data-do="mode" data-value="trial">Time trial</button>
        <button data-do="show" data-value="settings">Settings</button>
        <button data-do="show" data-value="controls">Controls</button>
      </nav>
      <p class="credits">Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>.
        Elevation: Copernicus GLO-30, © DLR and Airbus, provided under Copernicus by the EU and ESA.
        <a href="https://github.com/masabinhok/ukalo-orallo/blob/main/CREDITS.md" target="_blank" rel="noopener">All credits</a></p>
    </main>`;
  }

  #radios(name, options, current) {
    return options.map(([value, label, note]) => `<label class="option"><input type="radio" name="${name}" value="${value}" ${value === current ? 'checked' : ''}>
      <span><b>${esc(label)}</b>${note ? `<small>${esc(note)}</small>` : ''}</span></label>`).join('');
  }

  _setup() {
    const { vehicle, level } = this.settings, best = getBest(level, vehicle);
    return `<main class="panel">
      <h2>${MODES[this.mode]}</h2>
      <fieldset><legend>Vehicle</legend>${this.#radios('vehicle', Object.entries(VEHICLES).map(([id, v]) => [id, v.label, `${v.spec}. ${v.blurb}`]), vehicle)}</fieldset>
      <fieldset><legend>Place</legend>${this.#radios('level', Object.entries(PLACES).map(([id, p]) => [id, p.label, p.note]), level)}</fieldset>
      ${this.mode === 'trial' ? `<p class="best">Best time <b>${best ? formatTime(best.time) : 'none yet'}</b></p>` : ''}
      <div class="row"><button class="go" data-do="start" data-value="${this.mode}" data-first>${this.mode === 'trial' ? 'Start the trial' : 'Start riding'}</button><button data-do="show" data-value="title">Back</button></div>
    </main>`;
  }

  /** Redraws the setup screen after a choice, keeping the focus where it was. */
  refreshSetup() {
    if (this.screen !== 'setup') return;
    const name = document.activeElement?.name;
    this.el.innerHTML = this._setup();
    this.el.querySelector(name ? `input[name="${name}"]:checked` : '[data-first]')?.focus({ preventScroll: true });
  }

  _settings() {
    return `<main class="panel">
      <h2>Settings</h2>
      <fieldset><legend>Graphics</legend>${this.#radios('quality', [['low', 'Low', 'For laptops without a graphics card'], ['medium', 'Medium', 'Soft shadows and ambient occlusion'], ['high', 'High', 'Sharper picture, longer shadows, more stones and scrub']], this.settings.quality)}</fieldset>
      <fieldset><legend><label for="volume">Volume</label></legend><input id="volume" type="range" name="volume" min="0" max="100" value="${Math.round(this.settings.volume * 100)}"></fieldset>
      <div class="row"><button class="go" data-do="back" data-first>Done</button></div>
    </main>`;
  }

  _controls() {
    return `<main class="panel wide">
      <h2>Controls</h2>
      <table><thead><tr><th scope="col">Action</th><th scope="col">Keyboard</th><th scope="col">Gamepad</th></tr></thead>
      <tbody>${CONTROLS.map(([a, k, g]) => `<tr><th scope="row">${a}</th><td>${k}</td><td>${g}</td></tr>`).join('')}</tbody></table>
      <p>In a time trial, ride through every banner in order. The orange one is next.</p>
      <div class="row"><button class="go" data-do="back" data-first>Done</button></div>
    </main>`;
  }

  _pause() {
    return `<main class="panel">
      <h2>Paused</h2>
      <nav class="menu">
        <button data-do="resume" data-first>Resume</button>
        <button data-do="restart">${this.actions.isTrial() ? 'Restart the trial' : 'Back to the start'}</button>
        <button data-do="show" data-value="settings">Settings</button>
        <button data-do="show" data-value="controls">Controls</button>
        <button data-do="quit">Quit to title</button>
      </nav>
    </main>`;
  }

  _results(race) {
    const was = race.previousBest;
    const gap = was == null ? null : race.time - was;
    const note = was == null ? 'Your first time on this route.' : race.isBest ? `New best, ${Math.abs(gap).toFixed(2)} s faster.` : `${gap.toFixed(2)} s behind your best.`;
    let before = 0;
    const rows = race.splits.map((t, i) => { const leg = t - before; before = t; return `<tr><th scope="row">${i + 1}</th><td>${formatTime(leg)}</td><td>${formatTime(t)}</td></tr>`; }).join('');
    return `<main class="panel">
      <h2>${race.isBest && was != null ? 'New best time' : 'Finished'}</h2>
      <p class="time">${formatTime(race.time)}</p>
      <p class="lede">${note}</p>
      <p class="best">${esc(PLACES[race.level].label)}, ${VEHICLES[race.vehicle].label.toLowerCase()}. Best time <b>${formatTime(race.best.time)}</b></p>
      <details><summary>Checkpoint times</summary><table><thead><tr><th scope="col">Checkpoint</th><th scope="col">Leg</th><th scope="col">Total</th></tr></thead><tbody>${rows}</tbody></table></details>
      <div class="row"><button class="go" data-do="restart" data-first>Ride again</button><button data-do="quit">Quit to title</button></div>
    </main>`;
  }
}
