import { formatTime } from '../race/race.js';
import { routeProfile, nearestIndex, profilePath } from './route.js';

const W = 420, H = 34, MAP = 340, REACH = 190; // profile box, map canvas pixels, metres shown ahead

/** Riding display: the road's climb profile, a heading-up map, speed, gear and the race clock. */
export class Hud {
  constructor(parent) {
    this.el = document.createElement('div');
    this.el.className = 'hud';
    this.el.innerHTML = `
      <div class="hud-race"><div class="hud-time" data-r="time"></div><div class="hud-sub"><span data-r="gate"></span><span data-r="best"></span></div><div class="hud-delta" data-r="delta"></div></div>
      <div class="hud-route"><svg viewBox="-6 -8 ${W + 12} ${H + 14}" aria-hidden="true"><path class="base" data-r="line"/><path class="done" data-r="done"/><g data-r="ticks"></g><circle r="5" data-r="dot"/></svg><span data-r="alt"></span></div>
      <div class="hud-center" data-r="center" role="status"></div>
      <div class="hud-toast" data-r="toast" role="status"></div>
      <div class="hud-hint" data-r="hint"></div>
      <div class="hud-cross" data-r="cross"><i></i><i></i><i></i><i></i></div>
      <div class="hud-purse"><b data-r="money"></b><span data-r="police"></span></div>
      <div class="hud-arms"><b data-r="rounds"></b><span data-r="arms"></span></div>
      <div class="hud-task"><b data-r="task"></b><span data-r="left"></span></div>
      <div class="hud-say" data-r="say" role="status"></div>
      <div class="hud-banner" data-r="banner" role="status"></div>
      <div class="hud-life"><i data-r="life"></i></div>
      <div class="hud-hurt" data-r="hurt"></div>
      <div class="hud-fade" data-r="fade" role="status"></div>
      <canvas class="hud-map" width="${MAP}" height="${MAP}" data-r="map"></canvas>
      <div class="hud-speed"><div><b data-r="speed">0</b><span>km/h</span></div><div class="hud-revs"><i data-r="revs"></i></div><em data-r="gear"></em></div>`;
    parent.append(this.el);
    this.r = {};
    for (const n of this.el.querySelectorAll('[data-r]')) this.r[n.dataset.r] = n;
    this.cache = {};
    this.count = 0;
  }

  set visible(v) { this.el.hidden = !v; }

  #text(key, value) {
    if (this.cache[key] === value) return;
    this.cache[key] = value;
    this.r[key].textContent = value;
  }

  setLevel(level) {
    this.level = level;
    const p = (this.profile = routeProfile(level)), line = profilePath(p, W, H);
    this.r.line.setAttribute('d', line);
    this.r.done.setAttribute('d', line);
    this.total = this.r.done.getTotalLength();
    this.r.done.style.strokeDasharray = `${this.total} ${this.total}`;
    this.r.ticks.innerHTML = level.gates.map((g) => { const [x, y] = this.#onProfile(nearestIndex(level.path, g.x, g.z)); return `<path d="M${x} ${y - 5}V${y + 5}"/>`; }).join('');
    this.ticks = [...this.r.ticks.children];
  }

  #onProfile(i) {
    const { d, y, length, min, max } = this.profile;
    return [(d[i] / length) * W, H - ((y[i] - min) / (max - min || 1)) * H];
  }

  /** Shows the parts of the display that belong to the open world. */
  setOpen(open) { this.open = open; this.el.classList.toggle('open', !!open); if (!open) { this.#text('hint', ''); this.fade(false); } }

  /** Red at the side a blow came from; `angle` is measured from straight ahead, to the left. */
  flash(angle = 0) {
    const { hurt } = this.r;
    hurt.style.setProperty('--x', `${50 - 50 * Math.sin(angle)}%`);
    hurt.style.setProperty('--y', `${50 - 50 * Math.cos(angle)}%`);
    hurt.classList.remove('on'); void hurt.offsetWidth; hurt.classList.add('on');
  }
  banner(title, note = '') {
    const b = this.r.banner;
    b.replaceChildren(Object.assign(document.createElement('b'), { textContent: title }), Object.assign(document.createElement('span'), { textContent: note }));
    b.classList.remove('on'); void b.offsetWidth; b.classList.add('on');
  }
  fade(on, text = '') { this.r.fade.textContent = on ? text : ''; this.r.fade.classList.toggle('on', on); }

  #fight({ combat, purse, onFoot, player, story }) {
    this.#text('task', story.task);
    this.#text('left', story.left == null ? '' : `${Math.floor(story.left / 60)}:${String(Math.floor(story.left % 60)).padStart(2, '0')}`);
    this.#text('say', story.say ? `${story.say.who}: ${story.say.words}` : '');
    const { r } = this, w = purse.weapons[combat.weapon], armed = onFoot && !!player.weapon;
    this.#text('money', `Rs ${purse.money.toLocaleString('en-IN')}`);
    this.#text('police', combat.wanted ? `Police ${'●'.repeat(combat.wanted)}${'○'.repeat(5 - combat.wanted)}` : '');
    r.police.classList.toggle('lost', combat.unseen > 3);
    this.#text('arms', combat.reloading ? 'Reloading' : combat.spec.name);
    this.#text('rounds', armed ? `${w.mag} / ${w.rounds}` : '');
    r.life.style.transform = `scaleX(${Math.max(0, combat.health / 100).toFixed(3)})`;
    r.life.classList.toggle('low', combat.health < 30);
    r.cross.classList.toggle('on', armed && !combat.dead);
    r.cross.classList.toggle('hit', combat.lastHit > 0);
    r.cross.classList.toggle('felled', combat.lastFall > 0);
    r.cross.style.setProperty('--gap', `${(combat.zoom ? 5 : 10) + Math.min(8, Math.abs(player.speed) * 1.5) + player.recoil * 7}px`);
  }

  toast(text, seconds = 2.2) {
    this.#text('toast', text);
    this.r.toast.classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.r.toast.classList.remove('on'), seconds * 1000);
  }

  update({ vehicle, race, open, yaw, position }) {
    const { r } = this, p = position ?? vehicle.position;
    this.el.classList.toggle('walking', !!open?.onFoot);
    if (open) { const h = open.hint; this.#text('hint', h ? `${this.keyOf(h[0])}  ${h[1]}` : ''); this.#fight(open); }
    this.#text('speed', String(Math.round(vehicle.kmh)));
    r.revs.style.transform = `scaleX(${vehicle.rev.toFixed(3)})`;
    this.#text('gear', vehicle.t.gears.length === 1 ? 'Automatic' : vehicle.speed < -0.2 ? 'Reverse' : `Gear ${vehicle.gear + 1}`);
    this.el.classList.toggle('racing', !!race);
    let center = '';
    if (race) {
      this.#text('time', formatTime(race.time));
      const g = race.state === 'countdown' ? race.gates[0] : race.next, far = Math.round(Math.hypot(g.x - p.x, g.z - p.z) / 10) * 10;
      this.#text('gate', race.laps ? `Lap ${race.lap} of ${race.laps}` : `Checkpoint ${Math.min(race.passed + 1, race.total)} of ${race.total}, ${far} m`);
      this.#text('best', race.best ? `Best ${formatTime(race.best.time)}` : '');
      const show = race.delta != null && race.splits.length > 0 && race.time - race.splits.at(-1) < 3;
      this.#text('delta', show ? `${race.delta < 0 ? '−' : '+'}${Math.abs(race.delta).toFixed(2)}` : '');
      r.delta.classList.toggle('ahead', show && race.delta < 0);
      if (race.state === 'countdown') center = String(Math.ceil(race.countdown));
      else if (race.state === 'running' && race.time < 0.9) center = 'Go';
    }
    else if (open?.story.race) { const { count, time } = open.story.race; center = count > 0 ? String(Math.ceil(count)) : time < 0.9 ? 'Go' : ''; }
    if (this.cache.center !== center) { this.#text('center', center); r.center.classList.remove('pop'); void r.center.offsetWidth; r.center.classList.add('pop'); }
    // The drawings do not need every frame.
    if (this.count++ % 2) return;
    const i = nearestIndex(this.level.path, p.x, p.z), [x, y] = this.#onProfile(i);
    this.#text('alt', `${Math.round(this.level.baseAltitude + p.y).toLocaleString('en')} m`);
    r.dot.setAttribute('cx', x);
    r.dot.setAttribute('cy', y);
    r.done.style.strokeDashoffset = this.total * (1 - x / W);
    const next = race ? (race.state === 'countdown' ? 0 : race.nextIndex) : -1;
    this.ticks.forEach((t, k) => t.classList.toggle('next', k === next));
    this.#map(p, yaw, race, i);
  }

  /** Every street within reach of the map, as wide as it is. */
  #streets(c, p) {
    const r = REACH * 1.1;
    for (const [style, extra] of [['rgba(12,22,42,.55)', 5], ['rgba(246,248,251,.62)', 0]]) {
      c.strokeStyle = style;
      for (const { box, points, half } of this.level.streets.streets) {
        if (box[0] > p.x + r || box[2] < p.x - r || box[1] > p.z + r || box[3] < p.z - r) continue;
        c.lineWidth = Math.max(2.4, half * 1.6) + extra;
        c.beginPath();
        points.forEach((n, i) => c[i ? 'lineTo' : 'moveTo'](n.x - p.x, n.z - p.z));
        c.stroke();
      }
    }
  }

  /** The way to the next task, shops and opponents. */
  #guide(c, p, yaw) {
    const { guide, signs } = this.open.story;
    if (guide?.path.length) {
      c.beginPath();
      c.moveTo(0, 0);
      for (const n of guide.path) { if (Math.hypot(n.x - p.x, n.z - p.z) > REACH * 1.5) break; c.lineTo(n.x - p.x, n.z - p.z); }
      c.strokeStyle = '#ffc629'; c.lineWidth = 7; c.stroke();
    }
    c.font = '700 26px Khand, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const mark = (x, z, letter, color, r, keep) => {
      let dx = x - p.x, dz = z - p.z;
      const d = Math.hypot(dx, dz), edge = REACH * 0.62;
      if (d > edge) { if (!keep) return; dx *= edge / d; dz *= edge / d; }
      c.save();
      c.translate(dx, dz);
      c.rotate(-yaw - Math.PI);
      c.beginPath(); c.arc(0, 0, r, 0, 7); c.fillStyle = color; c.fill(); c.strokeStyle = '#0c162a'; c.lineWidth = 3; c.stroke();
      if (letter) { c.fillStyle = '#0c162a'; c.fillText(letter, 0, 2); }
      c.restore();
    };
    for (const [x, z, letter, kind] of signs) mark(x, z, letter, { shop: '#f6f8fb', foe: '#ff8a66', police: '#7fb2ff' }[kind], letter ? 14 : 8);
    if (guide) mark(guide.goal.x, guide.goal.z, '', '#ffc629', 12, true);
  }

  /** Heading-up: the road ahead is always at the top, so bends can be read before they arrive. */
  #map(p, yaw, race, at) {
    const c = this.r.map.getContext('2d'), { path, closed } = this.level, n = path.length, s = MAP / 2 / REACH * 1.25;
    c.clearRect(0, 0, MAP, MAP);
    c.save();
    c.translate(MAP / 2, MAP * 0.72);
    c.rotate(yaw + Math.PI);
    c.scale(s, s);
    c.lineJoin = c.lineCap = 'round';
    if (this.level.streets) this.#streets(c, p);
    if (this.open) this.#guide(c, p, yaw);
    c.beginPath();
    if (!this.open) for (let k = -30, first = true; k <= 90; k++) {
      const i = closed ? (at + k + n) % n : at + k;
      if (i < 0 || i >= n) continue;
      c[first ? 'moveTo' : 'lineTo'](path[i][0] - p.x, path[i][1] - p.z);
      first = false;
    }
    c.strokeStyle = 'rgba(12,22,42,.55)'; c.lineWidth = 15; c.stroke();
    c.strokeStyle = '#f6f8fb'; c.lineWidth = 7; c.stroke();
    if (race && race.state !== 'finished') {
      const g = race.state === 'countdown' ? race.gates[0] : race.next, fx = Math.cos(g.yaw) * 13, fz = -Math.sin(g.yaw) * 13;
      c.beginPath(); c.moveTo(g.x - p.x - fx, g.z - p.z - fz); c.lineTo(g.x - p.x + fx, g.z - p.z + fz);
      c.strokeStyle = '#ffc629'; c.lineWidth = 7; c.stroke();
    }
    c.restore();
    c.save();
    c.translate(MAP / 2, MAP * 0.72);
    c.beginPath(); c.moveTo(0, -17); c.lineTo(12, 13); c.lineTo(0, 7); c.lineTo(-12, 13); c.closePath();
    c.fillStyle = '#ffc629'; c.fill(); c.strokeStyle = '#0c162a'; c.lineWidth = 3; c.stroke();
    c.restore();
  }
}
