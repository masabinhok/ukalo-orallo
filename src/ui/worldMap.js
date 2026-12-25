import { VEHICLES } from '../vehicle/tuning.js';

const SHADE = 512; // pixels of the ground picture
const COLORS = { shop: '#f6f8fb', foe: '#ff8a66', police: '#7fb2ff', care: '#a5e887', goal: '#ffc629' };
const FIND = [['food', 'Food'], ['arms', 'Weapons'], ['clothes', 'Clothes'], ['paint', 'Workshop'], ['room', 'Room'], ['depot', 'Parcels to deliver'], ['race', 'Street race'], ['gang', 'Gang corner'], ['hospital', 'Hospital']];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** The full-screen map: north is up, drag to move, wheel to zoom, click to set a route. */
export class WorldMap {
  constructor(parent, onClose) {
    this.el = document.createElement('div');
    this.el.className = 'atlas';
    this.el.hidden = true;
    this.el.innerHTML = '<canvas aria-label="Map"></canvas><nav></nav><p></p>';
    parent.append(this.el);
    [this.canvas, this.nav, this.note] = this.el.children;
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-to]');
      if (!b) return;
      if (b.dataset.to === 'close') onClose(); else if (b.dataset.to === 'clear') this.#route(null); else this.#find(b.dataset.to);
    });
    this.#listen();
    addEventListener('resize', () => { this.dirty = true; });
  }

  get open() { return !this.el.hidden; }

  show(game) {
    this.game = game;
    const { level } = game, p = game.focus;
    this.el.hidden = false;
    this.x = p.x; this.z = p.z;
    this.least = Math.min(innerWidth, innerHeight) / (level.bound * 2.15);
    this.zoom = game.open ? innerHeight / 1100 : this.least;
    if (!game.open) this.x = this.z = 0;
    this.pointed = false;
    this.dirty = true;
    this.#list();
    this.nav.querySelector('button')?.focus({ preventScroll: true });
  }
  hide() { this.el.hidden = true; this.drag = null; }

  // --- Input ---------------------------------------------------------------

  #listen() {
    const { canvas } = this, touches = new Map();
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      touches.set(e.pointerId, e);
      this.drag = { x: e.clientX, y: e.clientY, moved: touches.size > 1 };
    });
    canvas.addEventListener('pointermove', (e) => {
      const last = touches.get(e.pointerId);
      if (!last) return;
      const other = [...touches.values()].find((t) => t.pointerId !== e.pointerId);
      if (other) this.#zoomBy(Math.hypot(e.clientX - other.clientX, e.clientY - other.clientY) / Math.max(20, Math.hypot(last.clientX - other.clientX, last.clientY - other.clientY)), (e.clientX + other.clientX) / 2, (e.clientY + other.clientY) / 2);
      const share = other ? 0.5 : 1;
      if (Math.hypot(e.clientX - this.drag.x, e.clientY - this.drag.y) > 6) this.drag.moved = true;
      if (this.drag.moved) this.#pan(-((e.clientX - last.clientX) * share) / this.zoom, -((e.clientY - last.clientY) * share) / this.zoom);
      touches.set(e.pointerId, e);
    });
    const end = (e) => {
      if (touches.delete(e.pointerId) && !this.drag?.moved && e.type === 'pointerup') this.#pick(e.clientX, e.clientY);
      if (touches.size) this.drag = { ...this.drag, moved: true };
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    this.el.addEventListener('wheel', (e) => { e.preventDefault(); this.#zoomBy(Math.exp(-clamp(e.deltaY, -120, 120) * 0.0022), e.clientX, e.clientY); }, { passive: false });
    addEventListener('keydown', (e) => { if (this.open && /^(Equal|NumpadAdd|Minus|NumpadSubtract)$/.test(e.code)) this.#zoomBy(/Equal|Add/.test(e.code) ? 1.35 : 0.74); });
  }

  #pan(dx, dz) {
    const { bound } = this.game.level;
    this.x = clamp(this.x + dx, -bound, bound); this.z = clamp(this.z + dz, -bound, bound);
    this.dirty = true;
  }
  #zoomBy(k, sx = innerWidth / 2, sy = innerHeight / 2) {
    const zoom = clamp(this.zoom * k, this.least, 3), dx = sx - innerWidth / 2, dy = sy - innerHeight / 2;
    // The place under the pointer stays where it is.
    this.#pan(dx / this.zoom - dx / zoom, dy / this.zoom - dy / zoom);
    this.zoom = zoom;
  }

  /** Buttons of the gamepad while the map is open. */
  menu(name) {
    if (name === 'zoomIn') this.#zoomBy(1.35);
    if (name === 'zoomOut') this.#zoomBy(0.74);
    if (name === 'up' || name === 'down') {
      const all = [...this.nav.querySelectorAll('button')], at = all.indexOf(document.activeElement);
      this.pointed = false; this.dirty = true;
      all[(at + (name === 'down' ? 1 : -1) + all.length) % all.length]?.focus();
    }
    if (name === 'press') { if (this.pointed) this.#pick(innerWidth / 2, innerHeight / 2); else document.activeElement?.click(); }
  }

  /** Moves with the steering keys or the left stick; draws when something changed. */
  update(dt) {
    if (!this.open) return;
    const { steer, throttle, brake, walk } = this.game.input.state, up = walk || throttle - brake;
    if (Math.abs(steer) + Math.abs(up) > 0.05) { this.pointed = true; this.#pan((-steer * 900 * dt) / this.zoom, (-up * 900 * dt) / this.zoom); }
    if (this.dirty) { this.dirty = false; this.#draw(); }
  }

  // --- Places --------------------------------------------------------------

  #at(sx, sy) { return { x: this.x + (sx - innerWidth / 2) / this.zoom, z: this.z + (sy - innerHeight / 2) / this.zoom }; }

  #pick(sx, sy) {
    if (!this.game.open) return;
    const { story } = this.game.open, p = this.#at(sx, sy), reach = 16 / this.zoom;
    if (story.waypoint && far(story.waypoint, p) < reach) return this.#route(null);
    const sign = story.signs.map(([x, z]) => ({ x, z })).filter((s) => far(s, p) < reach).sort((a, b) => far(a, p) - far(b, p))[0];
    this.#route(sign ?? p);
  }

  #route(p) {
    this.game.open.story.setWaypoint(p);
    this.dirty = true;
    this.#list();
  }

  /** The closest place of a kind becomes the goal. */
  #find(kind) {
    const { story, position } = this.game.open, { data } = this.game.level;
    const list = kind === 'depot' ? story.depots : kind === 'race' ? story.races : kind === 'gang' ? story.hideouts.filter((h) => h.open !== false) : kind === 'hospital' ? data.hospitals : story.shops.filter((s) => s.id === kind);
    const best = [...list].sort((a, b) => far(a, position) - far(b, position))[0];
    if (!best) return;
    this.#route(best);
    this.x = (best.x + position.x) / 2; this.z = (best.z + position.z) / 2;
    this.zoom = clamp(Math.min(innerHeight, innerWidth * 0.6) / (Math.max(Math.abs(best.x - position.x), Math.abs(best.z - position.z)) * 1.5 + 200), this.least, 1.6);
  }

  #list() {
    const focus = document.activeElement?.dataset?.to, { open } = this.game, way = open?.story.waypoint;
    const button = (to, text, note = '') => `<button data-to="${to}">${text}${note && `<span>${note}</span>`}</button>`;
    this.nav.innerHTML = button('close', 'Close the map') + (open ? `<h2>Find the closest</h2>${FIND.map(([k, l]) => button(k, l)).join('')}${way ? button('clear', 'Remove the route', `${Math.round(this.#length() / 10) * 10} m`) : ''}` : '');
    this.note.textContent = open ? 'Click a place to set a route. Drag to move, scroll to zoom.' : 'Drag to move, scroll to zoom.';
    if (focus) this.nav.querySelector(`[data-to="${focus}"]`)?.focus({ preventScroll: true });
  }
  #length() { const path = this.game.open.story.guide?.path ?? []; return path.reduce((s, n, i) => s + (i ? far(n, path[i - 1]) : 0), 0); }

  // --- Drawing -------------------------------------------------------------

  /** The ground once per level: water, green and the light on the slopes. */
  #ground(level) {
    if (this.shade?.level === level) return this.shade.canvas;
    const canvas = Object.assign(document.createElement('canvas'), { width: SHADE, height: SHADE }), c = canvas.getContext('2d'), image = c.createImageData(SHADE, SHADE), { terrain, bound } = level, step = (bound * 2) / SHADE;
    for (let j = 0, k = 0; j < SHADE; j++) for (let i = 0; i < SHADE; i++, k += 4) {
      const x = -bound + (i + 0.5) * step, z = -bound + (j + 0.5) * step, m = terrain.maskAt?.(x, z) ?? {}, h = terrain.heightAt(x, z);
      const light = clamp(1 + ((h - terrain.heightAt(x - step, z)) + (h - terrain.heightAt(x, z - step))) * (0.9 / step), 0.45, 1.7), water = m.water ?? 0, green = Math.max(m.green ?? 0, m.forest ?? 0, m.farm ?? 0) * 0.8;
      for (const [o, base, g, w] of [[0, 34, 40, 38], [1, 52, 74, 92], [2, 84, 72, 138]]) image.data[k + o] = (base + (g - base) * green + (w - base - (g - base) * green) * water) * (water > 0.5 ? 1 : light);
      image.data[k + 3] = 255;
    }
    c.putImageData(image, 0, 0);
    this.shade = { level, canvas };
    return canvas;
  }

  #line(c, points, color, width, x = (n) => n.x, z = (n) => n.z) {
    c.beginPath();
    points.forEach((n, i) => c[i ? 'lineTo' : 'moveTo'](x(n), z(n)));
    c.strokeStyle = color; c.lineWidth = width; c.stroke();
  }

  #draw() {
    const { game, canvas, zoom } = this, { level, open } = game, ratio = Math.min(devicePixelRatio, 2), w = innerWidth, h = innerHeight, c = canvas.getContext('2d');
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) { canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio); }
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.fillStyle = '#0c162a'; c.fillRect(0, 0, w, h);
    c.save();
    c.translate(w / 2, h / 2); c.scale(zoom, zoom); c.translate(-this.x, -this.z);
    c.lineJoin = c.lineCap = 'round';
    c.imageSmoothingQuality = 'high';
    c.drawImage(this.#ground(level), -level.bound, -level.bound, level.bound * 2, level.bound * 2);
    if (level.streets) this.#streets(c);
    const way = [(n) => n[0], (n) => n[1]];
    if (!open) { if (level.road) this.#line(c, level.road, 'rgba(246,248,251,.6)', 4 / zoom, ...way); this.#line(c, level.path, '#0c162a', 8 / zoom, ...way); this.#line(c, level.path, '#ffc629', 4.5 / zoom, ...way); }
    if (open?.story.guide?.path.length) { const path = [open.position, ...open.story.guide.path]; this.#line(c, path, '#0c162a', 9 / zoom); this.#line(c, path, '#ffc629', 5.5 / zoom); }
    c.restore();
    this.#signs(c, w, h);
  }

  #streets(c) {
    const { zoom } = this, { streets } = this.game.level.streets, a = this.#at(0, 0), b = this.#at(innerWidth, innerHeight), least = zoom < 0.32 ? 2.4 : zoom < 0.6 ? 1.6 : 0;
    const seen = streets.filter(({ box, half }) => half >= least && box[0] < b.x && box[2] > a.x && box[1] < b.z && box[3] > a.z);
    // One stroke per width: far quicker than one per street.
    const groups = new Map();
    for (const s of seen) { const k = Math.min(10, Math.round(s.half * 2) / 2); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
    for (const [k, list] of [...groups].sort((p, q) => p[0] - q[0])) {
      c.beginPath();
      for (const { points } of list) points.forEach((n, i) => c[i ? 'lineTo' : 'moveTo'](n.x, n.z));
      c.strokeStyle = k > 3.4 ? '#dfe6f1' : k > 2.2 ? '#a9b8d0' : '#7488a8'; c.lineWidth = Math.max(k * 1.7, 0.8 / zoom); c.stroke();
    }
    if (zoom > 0.75) this.#names(c, seen);
  }

  #names(c, streets) {
    const { zoom } = this, done = new Set();
    c.font = `500 ${15 / zoom}px Khand, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 4 / zoom; c.strokeStyle = '#0c162a'; c.fillStyle = '#f6f8fb';
    for (const { name, points } of streets) {
      if (!name || done.has(name) || points.length * 6 * zoom < name.length * 8) continue;
      const m = points[points.length >> 1], n = points[(points.length >> 1) + 1] ?? points.at(-1);
      let turn = Math.atan2(n.z - m.z, n.x - m.x);
      if (Math.abs(turn) > Math.PI / 2) turn += Math.PI;
      done.add(name);
      c.save(); c.translate(m.x, m.z); c.rotate(turn); c.strokeText(name, 0, 0); c.fillText(name, 0, 0); c.restore();
    }
  }

  /** Everything that keeps its size at any zoom. */
  #signs(c, w, h) {
    const { game, zoom } = this, { level, open } = game, at = (p) => [w / 2 + (p.x - this.x) * zoom, h / 2 + (p.z - this.z) * zoom], boxes = [];
    let later = null; // the goal is written over everything else
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    const words = (text, x, y, size, color, weight = 600) => { c.font = `${weight} ${size}px Khand, sans-serif`; c.lineWidth = 4; c.strokeStyle = '#0c162a'; c.strokeText(text, x, y); c.fillStyle = color; c.fillText(text, x, y); };
    const free = (x, y, text, size) => { const r = [x - text.length * size * 0.24, y - size * 0.6, x + text.length * size * 0.24, y + size * 0.6]; if (boxes.some((b) => b[0] < r[2] && b[2] > r[0] && b[1] < r[3] && b[3] > r[1])) return false; boxes.push(r); return true; };
    const disc = (p, letter, color, r) => {
      const [x, y] = at(p);
      if (x < -20 || y < -20 || x > w + 20 || y > h + 20) return null;
      c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = color; c.fill(); c.lineWidth = 2.5; c.strokeStyle = '#0c162a'; c.stroke();
      if (letter) { c.font = '700 15px Khand, sans-serif'; c.fillStyle = '#0c162a'; c.fillText(letter, x, y + 1); }
      boxes.push([x - r, y - r, x + r, y + r]);
      return [x, y];
    };
    if (level.data?.holy && zoom > 0.45) for (const p of level.data.holy) { const [x, y] = at(p); c.beginPath(); c.moveTo(x, y - 7); c.lineTo(x + 6, y + 4); c.lineTo(x - 6, y + 4); c.closePath(); c.fillStyle = '#e9b7a0'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = '#0c162a'; c.stroke(); }
    if (open) {
      const { story } = open, goal = story.goal, named = (p, text, y = 22) => { if (p && zoom > 0.55 && free(p[0], p[1] + y, text, 16)) words(text, p[0], p[1] + y, 16, '#f6f8fb'); };
      if (goal) { const p = disc(goal, '', COLORS.goal, 10), text = story.mission ? story.mission.title : story.task.split(':')[0]; if (p) { c.font = '700 20px Khand, sans-serif'; later = () => words(text, p[0] + 16 + c.measureText(text).width / 2, p[1] + 1, 20, COLORS.goal, 700); boxes.push([p[0], p[1] - 14, p[0] + 26 + text.length * 9, p[1] + 14]); } }
      if (zoom > 0.55) for (const s of level.data.hospitals) disc(s, '+', COLORS.care, 9);
      for (const [x, z, letter, kind] of story.signs) named(disc({ x, z }, letter, COLORS[kind], letter ? 11 : 7), letter && ((story.shops.find((s) => s.x === x && s.z === z) ?? story.races.find((s) => s.x === x && s.z === z))?.name ?? 'Parcels'));
      if (story.waypoint) { const [x, y] = at(story.waypoint); c.beginPath(); c.moveTo(x, y); c.lineTo(x - 9, y - 18); c.arc(x, y - 20, 9.5, Math.PI * 0.9, Math.PI * 0.1); c.closePath(); c.fillStyle = COLORS.goal; c.fill(); c.lineWidth = 2.5; c.strokeStyle = '#0c162a'; c.stroke(); }
    } else for (const [i, g] of level.gates.entries()) disc(g, String(i || ''), COLORS.shop, 9);
    if (level.data?.districts) for (const d of level.data.districts) { const [x, y] = at(d); if (x > 0 && y > 0 && x < w && y < h && free(x, y, d.name, 22)) words(d.name, x, y, 22, '#c5d0e2', 500); }
    const [x, y] = at(game.focus), yaw = open?.onFoot ? open.camera.yaw : game.vehicleYaw;
    if (open?.onFoot) disc(game.vehicle.position, VEHICLES[game.vehicleId].label[0], '#ffc629', 10);
    c.save(); c.translate(x, y); c.rotate(Math.PI - yaw); c.beginPath(); c.moveTo(0, -15); c.lineTo(11, 11); c.lineTo(0, 5); c.lineTo(-11, 11); c.closePath(); c.fillStyle = '#f6f8fb'; c.fill(); c.lineWidth = 3; c.strokeStyle = '#0c162a'; c.stroke(); c.restore();
    later?.();
    if (this.pointed) { c.strokeStyle = '#ffc629'; c.lineWidth = 2.5; c.beginPath(); for (const [a, b] of [[-14, 0], [14, 0], [0, -14], [0, 14]]) { c.moveTo(w / 2 + a * 0.35, h / 2 + b * 0.35); c.lineTo(w / 2 + a, h / 2 + b); } c.stroke(); }
  }
}
