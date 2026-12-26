import { VEHICLES } from '../vehicle/tuning.js';
import { formatTime } from '../race/race.js';
import { getBest } from '../core/storage.js';
import { BINDABLE, RESERVED, defaultKeys, keyName } from '../core/input.js';
import { routeProfile, profilePath, nearestIndex } from './route.js';

const PLACES = { kathmandu: 'Kathmandu', mustang: 'Upper Mustang', 'bp-highway': 'BP Highway', nagarkot: 'Nagarkot', 'thorong-la': 'Thorong La', practice: 'Practice' };
const MODES = { free: 'Free ride', trial: 'Time trial' };
const TABS = { graphics: 'Graphics', sound: 'Sound', riding: 'Riding', keys: 'Keys' };
const QUALITIES = { phone: ['Phone', 'The lightest, for phones and tablets'], low: ['Low', 'Runs well on laptops without a graphics card'], medium: ['Medium', 'Adds soft contact shadows and glow'], high: ['High', 'Sharper, with longer shadows and more plants and stones'] };
const PAD = [['Accelerate and brake', 'Right and left trigger'], ['Steer', 'Left stick'], ['Slide', 'A'], ['Back to the road', 'X'], ['Camera', 'Y'], ['Pause', 'Start'], ['On foot: walk and look', 'Left and right stick'], ['Run', 'Left shoulder'], ['Aim and shoot', 'Left and right trigger'], ['Get on or off, talk, enter', 'B'], ['Next weapon', 'Right shoulder'], ['Horn', 'Left stick button'], ['Map', 'Back'], ['Reload', 'X']];

const esc = (s) => String(s).replace(/[&<"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '"': '&quot;' }[c]));
const back = '<button class="back" data-do="back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>Back</button>';

/** Menus over the live 3D view. One screen at a time; `actions` talks to the game. */
export class Shell {
  constructor(parent, settings, actions) {
    Object.assign(this, { settings, actions, mode: 'free', tab: 'graphics', home: 'title' });
    this.el = document.createElement('div');
    this.el.className = 'shell';
    parent.append(this.el);
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-do]');
      if (b) this.#run(b.dataset.do, b.dataset.value);
    });
    this.el.addEventListener('input', (e) => {
      const { name, type, value } = e.target;
      if (type !== 'range') return;
      settings[name] = value / 100;
      e.target.nextElementSibling.textContent = `${value}%`;
      actions.changed(name);
    });
    this.el.addEventListener('change', (e) => {
      const { name, type, value, checked } = e.target;
      if (type === 'radio') actions.choose(name, value);
      if (type === 'checkbox') { settings[name] = checked; actions.changed(name); }
    });
    addEventListener('keydown', (e) => this.#keys(e), true);
  }

  #run(name, value) {
    this.actions.sound();
    if (name === 'mode') { this.mode = value; this.show('setup'); }
    else if (name === 'show') this.show(value);
    else if (name === 'back') this.back();
    else if (name === 'tab') { this.tab = value; this.show('settings', null, `[data-value="${value}"]`); }
    else if (name === 'bind') { this.binding = value; this.show('settings', null, `[data-do=bind][data-value="${value}"]`); }
    else if (name === 'resetKeys') { this.settings.keys = defaultKeys(); this.actions.changed('keys'); this.show('settings', null, '[data-do=resetKeys]'); }
    else this.actions[name]?.(value);
  }

  back() { if (['settings', 'setup'].includes(this.screen)) this.show(this.screen === 'setup' ? 'title' : this.home); }

  #keys(e) {
    if (!this.screen) return;
    if (this.binding) return this.#bind(e);
    if (e.code === 'Escape' && ['settings', 'setup'].includes(this.screen)) { e.stopImmediatePropagation(); this.back(); }
    if ((e.code === 'ArrowDown' || e.code === 'ArrowUp') && this.el.contains(document.activeElement)) { e.preventDefault(); this.move(e.code === 'ArrowDown' ? 1 : -1); }
  }

  #bind(e) {
    e.preventDefault();
    e.stopImmediatePropagation();
    const action = this.binding, { keys } = this.settings;
    this.notice = '';
    if (e.code !== 'Escape') {
      if (RESERVED.has(e.code)) this.notice = `${keyName(e.code)} is already used by the game. Press another key.`;
      else {
        // Two actions cannot share a key, so they trade places.
        const other = Object.keys(keys).find((k) => k !== action && keys[k] === e.code);
        if (other) { keys[other] = keys[action]; this.notice = `${BINDABLE[other][0]} is now ${keyName(keys[other])}.`; }
        keys[action] = e.code;
        this.actions.changed('keys');
      }
    }
    if (!RESERVED.has(e.code) || e.code === 'Escape') this.binding = null;
    this.show('settings', null, `[data-do=bind][data-value="${action}"]`);
    this.notice = '';
  }

  /** Moves the focus through the menu; also used by the gamepad. */
  move(step) {
    const items = [...this.el.querySelectorAll('button, input:checked, input[type=range], input[type=checkbox]')];
    const at = items.indexOf(document.activeElement);
    items[at < 0 ? 0 : (at + step + items.length) % items.length]?.focus();
  }

  /** Left and right on the D-pad: the next option or a slider step. */
  adjust(step) {
    const f = document.activeElement;
    if (f?.type === 'radio') {
      const all = [...this.el.querySelectorAll(`input[name="${f.name}"]`)];
      all[(all.indexOf(f) + step + all.length) % all.length].click();
    } else if (f?.type === 'range') { f.value = +f.value + step * 10; f.dispatchEvent(new Event('input', { bubbles: true })); }
  }
  press() { if (this.el.contains(document.activeElement)) document.activeElement.click(); }

  hide() { this.screen = this.binding = null; this.el.hidden = true; this.el.innerHTML = ''; }

  show(screen, data, focus = '[data-first]') {
    const same = this.screen === screen;
    if (['title', 'pause'].includes(screen)) this.home = screen;
    this.screen = screen;
    this.el.hidden = false;
    this.el.dataset.screen = screen;
    this.el.classList.toggle('enter', !same);
    this.el.innerHTML = this[`_${screen}`](data);
    if (!['loading', 'error'].includes(screen)) (this.el.querySelector(focus) ?? this.el.querySelector('button'))?.focus({ preventScroll: true });
  }

  _loading(text = 'Loading Upper Mustang') {
    return `<div class="loading" role="status"><p class="wordmark" lang="ne">उकालो ओरालो</p><svg viewBox="0 0 320 60" aria-hidden="true"><path pathLength="1" d="M0 52L42 40 70 46 118 14 146 28 176 6 214 34 246 22 284 44 320 38"/></svg><p>${esc(text)}</p></div>`;
  }

  _error(text) {
    return `<div class="loading" role="alert"><p class="wordmark" lang="ne">उकालो ओरालो</p><h2>The game could not start</h2><p>${esc(text)}</p><button class="go" data-do="reload">Try again</button></div>`;
  }

  /** The road itself, drawn as its climb: uphill, downhill. */
  #route(marks = '') {
    const level = this.actions.level(), p = routeProfile(level), m = (v) => `${Math.round(v).toLocaleString('en')} m`;
    return `<figure class="route"><svg viewBox="0 0 1000 86" preserveAspectRatio="none" aria-hidden="true"><path class="fill" d="${profilePath(p, 1000, 86, true)}"/><path class="line" d="${profilePath(p, 1000, 86)}"/></svg>${marks}
      <figcaption><b>${esc(PLACES[level.id])}</b><span>${(p.length / 1000).toFixed(1)} km${level.laps ? ' a lap' : ''}</span><span>${m(p.min)} to ${m(p.max)}</span><span>${m(p.climb)} of climbing</span></figcaption></figure>`;
  }

  _title() {
    return `<main class="title">
      <h1><span class="wordmark" lang="ne">उकालो ओरालो</span><span class="latin">Ukalo Orallo</span></h1>
      <nav class="menu">
        <button data-do="start" data-value="open" data-first>Kathmandu</button>
        <button data-do="mode" data-value="free">Free ride</button>
        <button data-do="mode" data-value="trial">Time trial</button>
        <button data-do="show" data-value="settings">Settings</button>
      </nav>
      ${this.#route()}
      <p class="credits">Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>. Elevation: Copernicus GLO-30, © DLR and Airbus, provided under Copernicus by the EU and ESA. <a href="https://github.com/masabinhok/ukalo-orallo/blob/main/CREDITS.md" target="_blank" rel="noopener">All credits</a></p>
    </main>`;
  }

  #segments(name, options, legend) {
    return `<fieldset class="segments"><legend>${legend}</legend><div>${options.map(([value, label]) => `<label><input type="radio" name="${name}" value="${value}" ${value === this.settings[name] ? 'checked' : ''}><span>${esc(label)}</span></label>`).join('')}</div></fieldset>`;
  }

  _setup() {
    const { vehicle, level } = this.settings, v = VEHICLES[vehicle], best = getBest(level, vehicle);
    const bar = (label, value, of) => `<div><dt>${label}</dt><dd><i style="--v:${(value / of).toFixed(2)}"></i></dd></div>`;
    return `<main class="side">
      ${back}
      <h2>${MODES[this.mode]}</h2>
      ${this.#segments('vehicle', Object.entries(VEHICLES).filter(([, x]) => !x.street).map(([id, x]) => [id, x.label]), 'Vehicle')}
      <p class="blurb">${esc(v.blurb)}</p>
      <dl class="stats">${bar('Top speed', v.topSpeed, 84)}${bar('Pull from standstill', v.launch, 10.6)}${bar('Grip on dirt', v.grip.dirt, 1)}${bar('Tight turns', 1 / v.minRadius, 0.42)}</dl>
      ${this.#segments('level', Object.entries(PLACES), 'Place')}
      ${this.mode === 'trial' ? `<p class="best">Best time <b>${best ? formatTime(best.time) : 'none yet'}</b></p>` : ''}
      <button class="go" data-do="start" data-value="${this.mode}" data-first>${this.mode === 'trial' ? 'Start the trial' : 'Start riding'}</button>
    </main>${this.#route()}`;
  }

  /** Redraws the setup screen after a choice, keeping the focus where it was. */
  refreshSetup() {
    if (this.screen !== 'setup') return;
    const name = document.activeElement?.name;
    this.show('setup', null, name ? `input[name="${name}"]:checked` : undefined);
  }

  #slider(name, label, min = 0, max = 100) {
    const v = Math.round(this.settings[name] * 100);
    return `<label class="slider"><span>${label}</span><input type="range" name="${name}" min="${min}" max="${max}" step="5" value="${v}"><output>${v}%</output></label>`;
  }
  #toggle(name, label, note) {
    return `<label class="toggle"><span><b>${label}</b><small>${note}</small></span><input type="checkbox" name="${name}" ${this.settings[name] ? 'checked' : ''}><i aria-hidden="true"></i></label>`;
  }

  _settings() {
    const { tab, settings } = this;
    const body = {
      graphics: () => `${this.#segments('quality', Object.entries(QUALITIES).map(([k, [l]]) => [k, l]), 'Quality')}<p class="blurb">${QUALITIES[settings.quality][1]}.</p>
        ${this.#toggle('steadyFps', 'Steady frame rate', 'Lowers the resolution when the game slows down')}<p class="chip">Drawing with ${esc(this.actions.chip())}. If your computer has a faster graphics card, choose it for this browser in the system settings.</p>`,
      sound: () => this.#slider('volume', 'Everything') + this.#slider('engineVolume', 'Engine') + this.#slider('worldVolume', 'Wind, tyres, street and weapons'),
      riding: () => this.#slider('steering', 'Steering response', 50, 150) + this.#slider('lookSpeed', 'Mouse speed on foot', 30, 250) + this.#toggle('cameraMotion', 'Camera vibration', 'The view trembles a little at speed') + this.#toggle('rumble', 'Gamepad vibration', 'For shots, crashes and landings') + this.#toggle('aimHelp', 'Gamepad aim help', 'Aiming slows down and settles on an opponent'),
      keys: () => `<ul class="keys">${Object.entries(BINDABLE).map(([k, [label]]) => `<li><span>${label}</span><button data-do="bind" data-value="${k}" aria-label="${label}: ${keyName(settings.keys[k])}. Change key" class="${this.binding === k ? 'wait' : ''}">${this.binding === k ? 'Press a key' : esc(keyName(settings.keys[k]))}</button></li>`).join('')}</ul>
        <p class="blurb" role="status">${esc(this.notice || 'The arrow keys always steer, accelerate and brake. On foot the same keys walk, the mouse looks, its left button shoots and its right button aims. Esc or P pauses.')}</p><button class="plain" data-do="resetKeys">Reset all keys</button>
        <h3>Gamepad</h3><dl class="pad">${PAD.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>`,
    }[tab]();
    return `<main class="side wide">${back}<h2>Settings</h2>
      <nav class="tabs" aria-label="Settings">${Object.entries(TABS).map(([k, l]) => `<button data-do="tab" data-value="${k}" ${k === tab ? 'aria-current="true" data-first' : ''}>${l}</button>`).join('')}</nav>
      <div class="body">${body}</div></main>`;
  }

  _pause() {
    return `<main class="side"><h2>Paused</h2>
      <nav class="menu">
        <button data-do="resume" data-first>Resume</button>
        ${this.actions.mission() ? '<button data-do="giveUp">Give up the mission</button>' : ''}
        <button data-do="restart">${this.actions.isTrial() ? 'Restart the trial' : 'Back to the start'}</button>
        <button data-do="show" data-value="settings">Settings</button>
        <button data-do="quit">Quit to title</button>
      </nav></main>`;
  }

  _shop({ title, items, money }) {
    const rs = (n) => (n ? `Rs ${n.toLocaleString('en-IN')}` : 'Free');
    return `<main class="side"><h2>${esc(title)}</h2><p class="best">You have <b>${rs(money).replace('Free', 'Rs 0')}</b></p>
      <ul class="goods">${items.map((i) => `<li><button data-do="buy" data-value="${i.key}" ${i.off || i.price > money ? 'aria-disabled="true"' : ''}><b>${esc(i.label)}</b><span>${rs(i.price)}</span><small>${esc(i.price > money ? 'Not enough money' : i.note)}</small></button></li>`).join('')}</ul>
      <button class="go" data-do="resume" data-first>Leave</button></main>`;
  }

  _results(race) {
    const was = race.previousBest, gap = was == null ? null : race.time - was;
    const note = was == null ? 'Your first time on this route.' : race.isBest ? `${Math.abs(gap).toFixed(2)} s faster than your last best.` : `${gap.toFixed(2)} s behind your best, ${formatTime(race.best.time)}.`;
    const level = this.actions.level(), p = routeProfile(level);
    let before = 0;
    const legs = race.splits.map((t) => { const leg = t - before; before = t; return leg; });
    // On an open route every leg time stands over its own stretch of road.
    const marks = level.laps ? '' : `<ol class="legs">${legs.map((leg, i) => {
      const at = (g) => p.d[nearestIndex(level.path, g.x, g.z)] / p.length;
      return `<li style="left:${(((at(race.gates[i]) + at(race.gates[i + 1])) / 2) * 100).toFixed(1)}%">${leg.toFixed(1)}</li>`;
    }).join('')}</ol>`;
    return `<main class="side">
      <h2>${race.isBest && was != null ? 'New best time' : 'Finished'}</h2>
      <p class="time">${formatTime(race.time)}</p>
      <p class="blurb">${note}</p>
      <p class="best">${VEHICLES[race.vehicle].label}, best time <b>${formatTime(race.best.time)}</b></p>
      <div class="row"><button class="go" data-do="restart" data-first>Ride again</button><button class="plain" data-do="quit">Quit to title</button></div>
    </main>${this.#route(marks)}`;
  }
}
