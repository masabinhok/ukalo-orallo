import { formatTime } from '../race/race.js';

/** Riding display: speed, altitude, timer, next checkpoint and a route map. */
export class Hud {
  constructor(parent) {
    this.el = document.createElement('div');
    this.el.className = 'hud';
    this.el.innerHTML = `
      <div class="hud-race">
        <div class="hud-time" data-r="time"></div>
        <div class="hud-sub"><span data-r="gate"></span><span data-r="best"></span></div>
        <div class="hud-delta" data-r="delta"></div>
      </div>
      <div class="hud-center" data-r="center" role="status"></div>
      <div class="hud-toast" data-r="toast" role="status"></div>
      <canvas class="hud-map" width="360" height="360" data-r="map"></canvas>
      <div class="hud-speed"><b data-r="speed">0</b><span>km/h</span><i data-r="alt"></i></div>`;
    parent.append(this.el);
    this.r = {};
    for (const n of this.el.querySelectorAll('[data-r]')) this.r[n.dataset.r] = n;
    this.cache = {};
  }

  set visible(v) { this.el.hidden = !v; }

  #text(key, value) {
    if (this.cache[key] === value) return;
    this.cache[key] = value;
    this.r[key].textContent = value;
  }

  setLevel(level) {
    this.level = level;
    // Fit the route into the map once; only the rider moves afterwards.
    let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const [x, z] of level.path) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const s = 300 / Math.max(x1 - x0, z1 - z0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    this.project = (x, z) => [180 + (x - cx) * s, 180 + (z - cz) * s];
  }

  toast(text, seconds = 2.2) {
    this.#text('toast', text);
    this.r.toast.classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.r.toast.classList.remove('on'), seconds * 1000);
  }

  update({ vehicle, race, yaw }) {
    this.#text('speed', String(Math.round(vehicle.kmh)));
    this.#text('alt', `${Math.round(this.level.baseAltitude + vehicle.position.y).toLocaleString('en')} m`);
    this.el.classList.toggle('racing', !!race);
    let center = '';
    if (race) {
      this.#text('time', formatTime(race.time));
      const gate = `${Math.min(race.passed + 1, race.total)} / ${race.total}`;
      this.#text('gate', race.laps ? `Lap ${race.lap} / ${race.laps}` : `Checkpoint ${gate}`);
      this.#text('best', race.best ? `Best ${formatTime(race.best.time)}` : 'No best time yet');
      const showDelta = race.delta != null && race.time - race.splits.at(-1) < 3;
      this.#text('delta', showDelta ? `${race.delta < 0 ? '−' : '+'}${Math.abs(race.delta).toFixed(2)}` : '');
      this.r.delta.classList.toggle('ahead', showDelta && race.delta < 0);
      if (race.state === 'countdown') center = String(Math.ceil(race.countdown));
      else if (race.state === 'running' && race.time < 0.9) center = 'Go!';
    }
    this.#text('center', center);
    this.#map(vehicle.position, yaw, race);
  }

  #map(p, yaw, race) {
    const c = this.r.map.getContext('2d');
    c.clearRect(0, 0, 360, 360);
    c.lineJoin = c.lineCap = 'round';
    c.beginPath();
    this.level.path.forEach(([x, z], i) => c[i ? 'lineTo' : 'moveTo'](...this.project(x, z)));
    if (this.level.closed) c.closePath();
    c.strokeStyle = 'rgba(20,14,10,.55)'; c.lineWidth = 11; c.stroke();
    c.strokeStyle = '#f4ecdc'; c.lineWidth = 5; c.stroke();
    if (race && race.state !== 'finished') {
      const g = race.state === 'countdown' ? race.gates[0] : race.next;
      c.beginPath(); c.arc(...this.project(g.x, g.z), 11, 0, 7);
      c.fillStyle = '#d9952f'; c.fill(); c.strokeStyle = '#1d1512'; c.lineWidth = 3; c.stroke();
    }
    const [x, y] = this.project(p.x, p.z);
    c.save(); c.translate(x, y); c.rotate(Math.PI - yaw);
    c.beginPath(); c.moveTo(0, -17); c.lineTo(11, 12); c.lineTo(0, 6); c.lineTo(-11, 12); c.closePath();
    c.fillStyle = '#b5402a'; c.fill(); c.strokeStyle = '#fff8ea'; c.lineWidth = 3; c.stroke();
    c.restore();
  }
}
