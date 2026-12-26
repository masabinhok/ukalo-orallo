import * as THREE from 'three';
import { CONTACTS, SHOPS, DEPOTS, HIDEOUTS, RACES, STORY, CLOTHES, PAINTS } from './places.js';
import { StreetRace, PLACE } from './streetRace.js';
import { WEAPONS } from './combat.js';
import { VEHICLES } from '../vehicle/tuning.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const RETURN = 12 * 60e3; // the gang comes back to a corner after this time
const ROOM = 5000;

/** Missions, side jobs, shops and everything that is marked on the map. */
export class Story {
  constructor(world) {
    this.world = world;
    this.purse = world.purse;
    Object.assign(this.purse, { story: this.purse.story ?? 0, jobs: this.purse.jobs ?? 0, hideouts: this.purse.hideouts ?? {} });
    this.contacts = Object.fromEntries(Object.entries(CONTACTS).map(([id, c]) => [id, { ...c, id, ...this.#corner(c.x, c.z) }]));
    this.shops = SHOPS.map((s) => ({ ...s, ...this.#corner(s.x, s.z) }));
    this.depots = DEPOTS.map(([x, z]) => this.#corner(x, z));
    this.races = RACES.map((r) => { const n = world.streets.nearest(...r.via[0], (q) => q.street.half > 2.6 && q.links.length > 1); return { ...r, x: n.x, z: n.z }; });
    this.hideouts = HIDEOUTS.map(([x, z], i) => ({ i, ...this.#corner(x, z), people: null }));
    this.say = null; this.guide = null; this.waypoint = null; this.timer = 0;
    // One soft shaft of light per marked place.
    this.shafts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.75, 0.75, 1, 24, 1, true).translate(0, 0.5, 0), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying float h; varying vec3 c; void main(){ h = position.y; c = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1.0 ); }',
      fragmentShader: 'varying float h; varying vec3 c; void main(){ gl_FragColor = vec4( c * pow( 1.0 - h, 2.2 ), 1.0 ); }',
    }), 24);
    this.shafts.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(72), 3);
    this.shafts.material.defines = { USE_INSTANCING_COLOR: '' };
    this.shafts.frustumCulled = false;
    this.m = new THREE.Matrix4();
  }

  /** The pavement next to the closest street that is not beside a temple. */
  #corner(x, z) {
    const { streets, combat, game } = this.world, n = streets.nearest(x, z, (q) => q.street.half > 1.6 && q.street.half < 6 && q.links.length > 1 && !combat.quiet(q.x, q.z));
    const m = n.links[0].to, h = Math.atan2(m.x - n.x, m.z - n.z), o = Math.max(0.4, n.street.half - 0.5);
    const p = { x: n.x + Math.cos(h) * o, z: n.z - Math.sin(h) * o, node: n };
    p.y = game.level.terrain.heightAt(p.x, p.z);
    return p;
  }

  get mission() { return this.active; }
  get next() { return STORY[this.purse.story]; }

  // --- Missions -----------------------------------------------------------

  begin(mission) { this.active = mission; this.at = -1; this.world.game.hud.banner(mission.title); this.#advance(); }

  #advance() {
    const s = this.active.steps[++this.at];
    this.target = null; this.left = null; this.foes = null; this.runner = null; this.near = 0;
    if (!s) return this.#finish();
    this.step_ = s;
    if (s.heat) { const { combat } = this.world; combat.heat = Math.max(combat.heat, s.heat + 0.5); combat.unseen = 0; combat.known = { ...this.world.position }; combat.spawnTimer = 1; }
    if (s.say) { this.#talk(...s.say); return; }
    if (s.race) { this.race = new StreetRace(this.world, s.race); this.guide = null; return; }
    if (s.go) { this.target = typeof s.go === 'string' ? this.contacts[s.go] : s.go.x !== undefined ? s.go : this.#corner(...s.go); this.left = s.time ?? null; }
    if (s.fight) { this.wave = 0; this.target = s.here ? { x: this.world.position.x, z: this.world.position.z } : this.#corner(...s.at); }
    if (s.chase) { this.target = this.#corner(...s.at); }
  }

  #talk(who, words) { this.say = { who, words, left: 1.6 + words.length * 0.052 }; }

  #finish() {
    const { world, purse } = this, m = this.active;
    this.active = null; this.target = null;
    if (m.race) { this.#raced(m); return; }
    if (m.job) purse.jobs++; else purse.story++;
    if (m.gift) world.combat.give(...m.gift);
    world.earn(m.pay);
    world.game.emit('race', 'finish');
    world.game.hud.banner(m.job ? 'Delivered' : 'Mission complete', `Rs ${m.pay.toLocaleString('en-IN')}`);
  }

  fail(why) {
    if (!this.active) return;
    for (const c of this.foes ?? []) if (c.mode !== 'down') this.world.crowd.remove(c);
    if (this.runner) this.world.traffic.remove(this.runner);
    const { job, race } = this.active;
    this.race?.end();
    if (race) { Object.assign(this, { active: null, race: null, guide: null }); this.world.game.hud.banner('Race over', why); return; }
    Object.assign(this, { active: null, target: null, foes: null, runner: null, say: null, left: null });
    this.world.game.hud.banner(job ? 'Delivery failed' : 'Mission failed', why);
  }

  #enter(r) {
    const { world, purse } = this;
    if (world.combat.wanted) { world.game.hud.toast('Lose the police first'); return; }
    if (!StreetRace.fits(r.kind, world.game.vehicleId)) { world.game.hud.toast(r.kind === 'car' ? 'This race is for cars' : 'This race is for motorbikes and scooters'); return; }
    if (purse.money < r.entry) { world.game.hud.toast(`The entry is Rs ${r.entry}`); return; }
    world.earn(-r.entry);
    this.begin({ race: r, title: r.name, steps: [{ race: r }] });
  }
  #raced({ race: r }) {
    const { race, world, purse } = this, { place, time } = race, prize = place === 1 ? r.entry * 4 : place === 2 ? Math.round(r.entry * 1.5) : 0;
    race.end(); this.race = null; this.guide = null;
    purse.races ??= {};
    const best = purse.races[r.id], record = place === 1 && (!best || time < best);
    if (record) purse.races[r.id] = Math.round(time * 100) / 100;
    world.earn(prize);
    world.game.emit('race', 'finish');
    world.game.hud.banner(place === 1 ? 'You won the race' : `${PLACE[place]} place`, prize ? `Rs ${prize.toLocaleString('en-IN')}${record && best ? ', your best time' : ''}` : 'No prize this time');
  }

  /** Puts a group on the street around a place. */
  gang(at, count, arms, { awake = false, boss = false, spread = 13 } = {}) {
    const { world } = this, near = world.streets.around(at.x, at.z, spread + 6).filter((n) => !world.combat.quiet(n.x, n.z)), out = [];
    for (let i = 0; i < count; i++) {
      // Out of sight if there is such a place, and never on top of the player.
      const open = near.filter((n) => flat(n, world.position) > 9), hidden = open.filter((n) => !world.visible(n.x, n.z, 90)), list = hidden.length ? hidden : open.length ? open : near;
      const n = list[Math.floor(Math.random() * list.length)] ?? at, first = boss && i === 0;
      const c = world.crowd.add('jacket', n.x + (Math.random() - 0.5) * 1.6, n.z + (Math.random() - 0.5) * 1.6, { role: 'enemy', hp: first ? 260 : 60, weapon: arms[i % arms.length] });
      // The gang wears black with a marigold collar, so it can be told apart.
      c.person.colors.set([0.018, 0.018, 0.02, 0], 20); c.person.colors.set(first ? [0.4, 0.02, 0.02, 0] : [0.6, 0.26, 0.01, 0], 8);
      Object.assign(c, { gang: true, awake, boss: first });
      out.push(c);
    }
    return out;
  }

  #run(dt) {
    const { world } = this, s = this.step_, p = world.position;
    if (this.left != null && (this.left -= dt) <= 0) { this.fail('Too late'); return; }
    if (s.race) { const end = this.race.step(dt); if (end === 'won' || end === 'lost') this.#advance(); else if (end) this.fail(end); return; }
    if (s.say) { if (!this.say) this.#advance(); return; }
    if (s.go) { if (flat(p, this.target) < 4.5 && Math.abs(world.speed) < 9) this.#advance(); return; }
    if (s.lose) { if (!world.combat.wanted) this.#advance(); return; }
    if (s.fight) {
      if (!this.foes) { if (flat(p, this.target) < 75) this.foes = this.gang(this.target, s.fight[this.wave], s.arms, { awake: s.here, boss: s.boss && !this.wave, spread: s.here ? 34 : 13 }); return; }
      const up = this.foes.filter((c) => c.mode !== 'down');
      if (up.length) this.target = up.reduce((a, c) => (flat(c.person.position, p) < flat(a.person.position, p) ? c : a)).person.position;
      else if (++this.wave < s.fight.length) { this.foes = this.gang(p, s.fight[this.wave], s.arms, { awake: true, spread: 38 }); world.game.hud.toast('More of them are coming'); }
      else this.#advance();
      return;
    }
    if (s.chase) {
      if (!this.runner) { if (flat(p, this.target) < 60) { this.runner = world.traffic.flee(`${s.chase}_rider`, this.target.node, p); } else return; }
      this.target = this.runner.position;
      if (this.runner.loose) this.near = 9; // knocked off his bike
      const d = flat(p, this.target);
      if (d > 190) { this.fail('He got away'); return; }
      if (d < 9) this.near += dt;
      if (this.near > 4) { const { x, z } = this.runner.position; world.traffic.remove(this.runner); this.runner = null; world.game.hud.toast(this.near > 8 ? 'You knocked him off' : 'He stops and jumps off'); this.#advance(); this.target = { x, z }; }
    }
  }

  // --- Side jobs ----------------------------------------------------------

  #delivery(depot) {
    const { world } = this, { nodes } = world.streets;
    let n = null;
    for (let i = 0; i < 300 && !n; i++) { const q = nodes[Math.floor(Math.random() * nodes.length)], d = flat(q, depot); if (d > 450 && d < 1300 && q.street.half > 2 && Math.abs(q.x) < world.game.level.bound - 170 && Math.abs(q.z) < world.game.level.bound - 170 && !world.combat.quiet(q.x, q.z)) n = q; }
    if (!n) return;
    const d = flat(n, depot), pay = Math.round((60 + d * 0.4) / 10) * 10;
    this.begin({ job: true, title: 'Delivery', pay, steps: [{ go: this.#corner(n.x, n.z), time: Math.round(30 + d / 5.2), text: 'Deliver the parcel' }] });
  }

  #corners(p) {
    for (const h of this.hideouts) {
      const d = flat(p, h), gone = Date.now() - (this.purse.hideouts[h.i] ?? 0) < RETURN;
      h.open = !gone;
      if (!h.people) { if (!gone && !this.active && d < 80) h.people = this.gang(h, 4, ['pistol', null, 'pistol', 'shotgun']); continue; }
      if (h.people.every((c) => c.mode === 'down')) { this.purse.hideouts[h.i] = Date.now(); h.people = null; h.open = false; this.world.earn(600); this.world.game.hud.banner('Corner freed', 'Rs 600'); }
      else if (d > 160) { for (const c of h.people) if (c.mode !== 'down') this.world.crowd.remove(c); h.people = null; }
    }
  }

  // --- Shops --------------------------------------------------------------

  goods({ id, name }) {
    const { purse, world } = this, { combat, game } = world, have = (n) => purse.weapons[n], items = [];
    const add = (key, label, price, note = '', off = false) => items.push({ key, label, price, note, off });
    if (id === 'food') { add('eat:50', 'Plate of momo', 80, 'Half of your health', combat.health >= 100); add('eat:100', 'Dal bhat', 150, 'All of your health', combat.health >= 100); }
    if (id === 'arms') for (const [n, gun, rounds, price] of [['pistol', 900, 36, 150], ['shotgun', 2600, 18, 220], ['rifle', 6000, 60, 320]]) add(`arm:${n}:${rounds}`, have(n) ? `${rounds} rounds for the ${WEAPONS[n].name.toLowerCase()}` : WEAPONS[n].name, have(n) ? price : gun, have(n) ? `You have ${have(n).mag + have(n).rounds}` : `With ${rounds} rounds`, have(n) && have(n).rounds >= WEAPONS[n].mag * 12);
    if (id === 'clothes') CLOTHES.forEach(([label, price], i) => { const own = !price || purse.wardrobe?.includes(i); add(`wear:${i}`, label, own ? 0 : price, purse.clothes === i || (!i && !purse.clothes) ? 'You wear this' : own ? 'Yours' : '', (purse.clothes ?? 0) === i); });
    if (id === 'paint') { const d = Math.round(world.crashes.damage); add('fix', `Repair the ${VEHICLES[game.vehicleId].label.toLowerCase()}`, Math.ceil(d * 0.6) * 10, d ? `${d} % damaged` : 'Nothing is broken', !d); }
    if (id === 'paint') PAINTS.forEach(([label], i) => add(`paint:${i}`, label, 200, `For your ${VEHICLES[game.vehicleId].label.toLowerCase()}`));
    if (id === 'room') { if (purse.room) { add('sleep:7', 'Sleep until morning', 0, 'Restores your health'); add('sleep:19', 'Sleep until evening', 0, 'Restores your health'); } else add('room', 'Rent the room for good', ROOM, 'You start here from now on, and can sleep'); }
    return { title: name, items, money: purse.money };
  }

  /** Returns true when the goods were bought. */
  buy(key) {
    const item = this.goods(this.shop).items.find((i) => i.key === key), { purse, world } = this;
    if (!item || item.off || item.price > purse.money) return false;
    const [what, a, b] = key.split(':');
    if (what === 'eat') world.combat.health = Math.min(100, world.combat.health + +a);
    if (what === 'arm') { world.combat.give(a, +b); world.combat.select(a); }
    if (what === 'wear') { purse.clothes = +a; purse.wardrobe = [...new Set([...(purse.wardrobe ?? []), +a])]; world.dressPlayer(); }
    if (what === 'paint') { world.paint = PAINTS[+a][1]; world.game.visual.setPaint(world.paint); }
    if (what === 'fix') world.crashes.repair();
    if (what === 'room') purse.room = true;
    if (what === 'sleep') { world.combat.health = 100; world.combat.clearWanted(); world.setHour?.(+a); }
    world.earn(-item.price);
    world.sound('pick', world.position);
    return true;
  }

  // --- Every step ---------------------------------------------------------

  get hint() {
    const c = this.close;
    if (!c) return null;
    if (c.race) return ['use', `${c.race.name}: entry Rs ${c.race.entry}, first prize Rs ${(c.race.entry * 4).toLocaleString('en-IN')}`];
    return ['use', c.shop ? c.shop.name : c.depot ? 'Take a parcel' : `Talk to ${c.contact.name}`];
  }
  use() {
    const c = this.close;
    if (!c) return false;
    if (c.shop) { if (this.world.combat.wanted) this.world.game.hud.toast('Lose the police first'); else { this.shop = c.shop; this.world.game.openShop(this.goods(c.shop)); } }
    else if (c.race) this.#enter(c.race);
    else if (c.depot) this.#delivery(c.depot);
    else this.begin(this.next);
    return true;
  }

  step(dt) {
    const { world } = this, p = world.position;
    if (this.say && (this.say.left -= dt) <= 0) this.say = null;
    if (this.active) this.#run(dt);
    this.close = null;
    if (!world.onFoot && !this.active && Math.abs(world.speed) < 3) { const race = this.races.find((r) => flat(p, r) < 5.5); if (race) this.close = { race }; }
    if (world.onFoot && !world.combat.dead) {
      const at = (q, r = 2.3) => flat(p, q) < r;
      const shop = this.shops.find((s) => at(s)), giver = !this.active && this.next && this.contacts[this.next.from], depot = !this.active && this.depots.find((d) => at(d));
      if (shop) this.close = { shop }; else if (giver && at(giver, 2.8)) this.close = { contact: giver }; else if (depot) this.close = { depot };
    }
    if ((this.timer -= dt) > 0) return;
    this.timer = 0.5;
    this.#corners(p);
    // Maya and Bikram stand at their doors.
    for (const c of Object.values(this.contacts)) {
      const d = flat(p, c);
      if (!c.body && d < 95) { c.body = world.crowd.add(c.kind, c.x, c.z, { role: 'contact', colors: c.colors }); c.colors = c.body.person.colors; }
      if (c.body && d > 120) { world.crowd.remove(c.body); c.body = null; }
      if (c.body) { c.body.person.yaw = Math.atan2(p.x - c.x, p.z - c.z); c.body.person.act = this.say?.who === c.name ? 'talk' : null; }
    }
    this.#guide(p);
  }

  /** Where the story goes on. */
  get goal() { return this.race?.goal ?? this.target ?? (!this.active && this.next ? this.contacts[this.next.from] : null); }

  /** A place picked on the map; it comes before the story until the player gets there. */
  setWaypoint(p) { this.waypoint = p && { x: p.x, z: p.z }; this.guide = null; this.wait = 0; this.#guide(this.world.position); }

  /** The way along the streets to what matters now. */
  #guide(p) {
    if (this.waypoint && flat(this.waypoint, p) < 14) { this.waypoint = null; this.guide = null; this.wait = 0; this.world.game.hud.toast('You have arrived'); }
    if (this.race) { this.guide = { goal: this.race.goal, path: this.race.path }; return; }
    const goal = this.waypoint ?? this.goal;
    if (!goal || flat(goal, p) < 7) { this.guide = goal ? { goal, path: [] } : null; return; }
    const g = this.guide, off = !g?.path.length || Math.min(...g.path.slice(0, 40).map((n) => flat(n, p))) > 22 || flat(g.end, goal) > 30;
    if (off && (this.wait = (this.wait ?? 0) - 0.5) <= 0) {
      this.wait = 1.5;
      const { streets } = this.world, a = streets.nearest(p.x, p.z), b = streets.nearest(goal.x, goal.z);
      this.guide = { goal, end: { x: goal.x, z: goal.z }, path: streets.route(a, b, (n) => (n.street.half < 1.4 ? 1.7 : 1)) ?? [] };
    } else if (g) {
      g.goal = goal;
      let i = 0;
      g.path.slice(0, 40).forEach((n, k) => { if (flat(n, p) < flat(g.path[i], p)) i = k; });
      if (i) g.path.splice(0, i);
    }
  }

  /** What the display shows: task, clock and speech. */
  get task() {
    if (!this.active) return this.next ? `See ${this.contacts[this.next.from].name}: ${this.next.title}` : '';
    if (this.race) return this.race.text;
    const s = this.step_, up = this.foes?.filter((c) => c.mode !== 'down').length;
    return s.say ? this.active.title : `${s.text}${up ? `, ${up} left` : ''}`;
  }
  /** Signs on the map: [x, z, letter, kind]. */
  get signs() {
    const out = this.shops.map((s) => [s.x, s.z, s.sign, 'shop']);
    if (!this.active) { for (const d of this.depots) out.push([d.x, d.z, 'D', 'shop']); for (const r of this.races) out.push([r.x, r.z, 'F', 'shop']); for (const h of this.hideouts) if (h.open) out.push([h.x, h.z, '', 'foe']); }
    for (const c of this.world.combat.fighters) if (c.awake) out.push([c.person.position.x, c.person.position.z, '', c.role === 'police' ? 'police' : 'foe']);
    for (const v of this.race?.riders ?? this.world.patrol.cars) out.push([v.position.x, v.position.z, '', this.race ? 'foe' : 'police']);
    return out;
  }

  frame() {
    const p = this.world.position, { terrain } = this.world.game.level, mesh = this.shafts;
    let n = 0;
    const put = (q, r, g, b, h, w = 1) => { const d = flat(q, p); if (n < 24 && d < 260) { const k = 0.12 + 0.5 * Math.min(1, Math.max(0, (d - 3) / 12)); r *= k; g *= k; b *= k; mesh.setMatrixAt(n, this.m.makeScale(w, h, w).setPosition(q.x, terrain.heightAt(q.x, q.z), q.z)); mesh.instanceColor.setXYZ(n++, r, g, b); } };
    if (this.goal && !this.foes && !this.runner) put(this.goal, 1.1, 0.62, 0.05, 9, this.race ? 4.5 : 1);
    if (this.waypoint) put(this.waypoint, 1.1, 0.62, 0.05, 9);
    for (const s of this.shops) if (flat(s, p) < 90) put(s, 0.3, 0.42, 0.6, 2.6);
    if (!this.active) for (const s of this.races) if (flat(s, p) < 120) put(s, 0.3, 0.42, 0.6, 3.5, 3);
    if (!this.active) for (const s of this.depots) if (flat(s, p) < 90) put(s, 0.3, 0.42, 0.6, 2.6);
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
  }

  dispose() { this.shafts.geometry.dispose(); this.shafts.material.dispose(); this.shafts.dispose(); }
}
