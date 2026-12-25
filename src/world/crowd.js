import * as THREE from 'three';
import { Person, dress } from '../people/bodies.js';

export const lady = (kind) => kind === 'woman' || kind === 'sari';
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const KINDS = ['man', 'man', 'man', 'woman', 'woman', 'sari', 'sari', 'topi', 'jacket', 'puffer', 'puffer'];

/** The people in the street. They follow the pavements, stop to talk or phone, and run from danger. */
export class Crowd {
  constructor(world) {
    this.world = world;
    this.streets = world.game.level.streets;
    this.terrain = world.game.level.terrain;
    this.count = Math.round(12 + 44 * world.game.engine.quality.scatter);
    this.list = [];
    this.timer = 0;
  }

  /** Calls `fn` for everybody within `r` metres. */
  near(x, z, r, fn) { for (const c of this.list) { const p = c.person.position; if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r) fn(c); } }

  /** Places somebody by hand; `role` is what they are to the player: null, 'enemy', 'police' or 'contact'. */
  add(kind, x, z, { role = null, colors, hp = 60, weapon = null, yaw = Math.random() * 6 } = {}) {
    const person = this.world.bodies.add(new Person(kind, { colors: colors ?? dress(kind), scale: lady(kind) ? 0.9 + Math.random() * 0.06 : 0.95 + Math.random() * 0.09 }));
    person.position.set(x, this.terrain.heightAt(x, z), z);
    person.yaw = yaw;
    person.weapon = weapon;
    const c = { person, role, hp, max: hp, mode: role ? 'stand' : 'walk', timer: 0, pace: 1.05 + Math.random() * 0.5, side: Math.random() > 0.5 ? 1 : -1, offset: Math.random() * 0.7, velocity: new THREE.Vector3() };
    this.list.push(c);
    return c;
  }
  remove(c) { this.world.bodies.remove(c.person); const i = this.list.indexOf(c); if (i >= 0) this.list.splice(i, 1); }

  #spawn(first) {
    const { x, z } = this.world.position, a = Math.random() * 6.28, d = first ? 6 + Math.random() * 85 : 45 + Math.random() * 55;
    const near = this.streets.around(x + Math.sin(a) * d, z + Math.cos(a) * d, 14), n = near[Math.floor(Math.random() * near.length)];
    if (!n?.links.length || n.street.kind === 'trunk' && Math.random() < 0.6 || (!first && this.world.visible(n.x, n.z, 75))) return;
    const c = this.add(KINDS[Math.floor(Math.random() * KINDS.length)], n.x, n.z);
    c.from = n;
    c.to = n.links[Math.floor(Math.random() * n.links.length)].to;
    const q = this.#pavement(c, n);
    c.person.position.set(q.x, this.terrain.heightAt(q.x, q.z), q.z);
    // Some stand in pairs and talk.
    if (Math.random() < 0.22) {
      c.mode = 'idle'; c.timer = 15 + Math.random() * 40; c.person.act = Math.random() < 0.4 ? 'phone' : 'talk';
      if (c.person.act === 'talk') {
        const o = this.add(KINDS[Math.floor(Math.random() * KINDS.length)], q.x + Math.sin(c.person.yaw) * 0.95, q.z + Math.cos(c.person.yaw) * 0.95, { yaw: c.person.yaw + Math.PI });
        Object.assign(o, { from: c.from, to: c.to, mode: 'idle', timer: c.timer + 1 });
      }
    }
  }

  /** Beside the street, on the pavement of wide ones. */
  #pavement(c, node) {
    const h = Math.atan2(c.to.x - c.from.x, c.to.z - c.from.z), { half } = node.street, o = (half > 3 ? half + 0.1 + c.offset * 0.9 : Math.max(0.3, half - 0.25 - c.offset * 0.6)) * c.side;
    return { x: node.x + Math.cos(h) * o, z: node.z - Math.sin(h) * o };
  }

  /** Shots and explosions of temper: everyone within `r` metres runs. */
  scare(x, z, r) {
    this.world.animals.scare(x, z, r);
    this.near(x, z, r, (c) => {
      if (c.role || c.mode === 'down' || c.mode === 'dazed') return;
      c.person.act = null;
      c.mode = Math.random() < 0.13 ? 'cower' : 'flee';
      c.timer = 9 + Math.random() * 9;
      c.fear = { x, z };
      if (c.mode === 'cower') c.person.act = 'cower';
      else if (Math.random() < 0.25) this.world.sound?.('scream', c.person.position, lady(c.person.kind) ? 1.5 : 0.95);
    });
  }

  /** Somebody honks at `p`: whoever stands in the way ahead goes to the side they are on. */
  makeWay(p, yaw, reach) {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    this.near(p.x, p.z, reach, (c) => {
      const b = c.person.position, dx = b.x - p.x, dz = b.z - p.z, ahead = dx * fx + dz * fz, left = dx * fz - dz * fx;
      if (c.role || c.mode === 'down' || c.mode === 'dazed' || c.mode === 'cower' || ahead < 0.5 || Math.abs(left) > 1.9) return;
      const s = left >= 0 ? 1 : -1;
      c.aside = 0.5 + (1.9 - Math.abs(left)) / 2.6; c.asideYaw = Math.atan2(fz * s, -fx * s);
      c.person.act = null;
      if (c.mode === 'idle') c.mode = 'walk';
    });
  }

  step(dt) {
    const p = this.world.position, first = !this.started;
    this.started = true;
    if ((this.timer -= dt) <= 0) {
      this.timer = 0.3;
      for (const c of [...this.list]) {
        if (c.role && c.mode !== 'down') continue;
        const q = c.person.position, d = Math.hypot(q.x - p.x, q.z - p.z);
        if (d > 125 || (c.mode === 'down' && c.timer <= 0 && !this.world.visible(q.x, q.z, 60))) this.remove(c);
      }
      const strangers = this.list.reduce((s, c) => s + (c.role ? 0 : 1), 0);
      for (let i = strangers; i < this.count * (1 - 0.45 * (this.world.day?.dark ?? 0)) && i < strangers + (first ? 99 : 3); i++) this.#spawn(first);
    }
    for (const c of this.list) { const b = c.person; (b.was ??= new THREE.Vector3()).copy(b.position); }
    for (const c of this.list) if (!c.role || c.mode === 'down') this.#live(c, dt, p);
    for (const c of this.list) { c.person.animate(dt); }
  }

  #live(c, dt, p) {
    const b = c.person;
    c.timer -= dt;
    if (c.mode === 'down') { b.speed = 0; return; }
    if (c.mode === 'dazed') { b.speed = 0; if (c.timer > 0) return; if (c.grudge) { b.fallen = false; this.world.combat.anger(c); return; } c.mode = 'flee'; c.timer = 9; }
    b.fallen = false;
    if (c.mode === 'idle' || c.mode === 'cower') {
      b.speed = 0;
      if (c.timer < 0) { b.act = null; c.mode = 'walk'; }
      return;
    }
    if (c.aside > 0) { c.aside -= dt; this.walk(c, dt, c.asideYaw, 2.9, p); return; }
    if (c.mode === 'flee' && c.timer < 0) c.mode = 'walk';
    if (!c.to) { c.from = this.streets.nearest(b.position.x, b.position.z); c.to = c.from.links[0]?.to ?? c.from; }
    const run = c.mode === 'flee', aim = this.#pavement(c, c.to), dx = aim.x - b.position.x, dz = aim.z - b.position.z;
    if (Math.hypot(dx, dz) < 1.3) {
      const options = c.to.links.filter((l) => l.to !== c.from && l.d > 0.5).map((l) => l.to);
      let n = options[Math.floor(Math.random() * options.length)] ?? c.from;
      // Straight on along the same street, most of the time; away from the danger when afraid.
      const same = options.find((o) => o.street === c.to.street);
      if (run && c.fear) n = [...options, c.from].reduce((a, o) => (Math.hypot(o.x - c.fear.x, o.z - c.fear.z) > Math.hypot(a.x - c.fear.x, a.z - c.fear.z) ? o : a), n);
      else if (same && Math.random() < 0.88) n = same;
      c.from = c.to; c.to = n;
      if (!run && Math.random() < 0.012) { c.mode = 'idle'; c.timer = 5 + Math.random() * 14; b.act = Math.random() < 0.6 ? 'phone' : null; }
    }
    this.walk(c, dt, Math.atan2(dx, dz), run ? 4.3 + c.pace * 0.4 : c.pace, p);
  }

  /** One step in a direction, around the player and out of walls. */
  walk(c, dt, heading, speed, p) {
    const b = c.person;
    b.yaw += wrap(heading - b.yaw) * Math.min(1, (speed > 2 ? 9 : 5) * dt);
    b.speed += (speed - b.speed) * Math.min(1, 7 * dt);
    let x = b.position.x + Math.sin(b.yaw) * b.speed * dt, z = b.position.z + Math.cos(b.yaw) * b.speed * dt;
    const ax = x - p.x, az = z - p.z, d = Math.hypot(ax, az);
    if (d < 0.6 && d > 0.01 && this.world.onFoot) { x = p.x + (ax / d) * 0.6; z = p.z + (az / d) * 0.6; }
    for (const a of this.world.animals.list) {
      const ox = x - a.position.x, oz = z - a.position.z, l = Math.hypot(ox, oz);
      if (l > 2 || l < 0.01) continue;
      const r = this.world.animals.half(a, Math.atan2(ox, oz) + Math.PI / 2) + 0.3; // as wide as the animal is from here
      if (l < r) { x = a.position.x + (ox / l) * r; z = a.position.z + (oz / l) * r; }
    }
    b.position.set(x, this.terrain.heightAt(x, z), z);
  }

  /** Somewhere else in the city: the street there is already busy. */
  refresh() { for (const c of [...this.list]) if (!c.role || c.mode === 'down') this.remove(c); this.started = false; this.timer = 0; }

  dispose() { for (const c of [...this.list]) this.remove(c); }
}
