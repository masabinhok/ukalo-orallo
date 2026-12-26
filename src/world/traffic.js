import * as THREE from 'three';
import { RAPIER } from '../core/physics.js';
import { hash2 } from '../levels/fields.js';
import { Fleet, FLEET } from './fleet.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const PAINTS = { superbike: [[0.42, 0.006, 0.01], [0.01, 0.05, 0.3], [0.03, 0.03, 0.034]], supercar: [[0.46, 0.085, 0.002], [0.3, 0.004, 0.006], [0.55, 0.36, 0.0], [0.02, 0.05, 0.16]], motorbike: [[0.24, 0.016, 0.012], [0.02, 0.02, 0.024], [0.02, 0.06, 0.2], [0.3, 0.3, 0.3]], scooter: [[0.045, 0.16, 0.19], [0.5, 0.48, 0.44], [0.3, 0.03, 0.05], [0.3, 0.2, 0.03]], taxi: [[0.62, 0.61, 0.58]], micro: [[0.6, 0.6, 0.56], [0.12, 0.3, 0.2], [0.55, 0.42, 0.3]], truck: [[0.5, 0.13, 0.03], [0.06, 0.16, 0.36], [0.06, 0.25, 0.12]], jeep: [[0.1, 0.13, 0.07], [0.42, 0.36, 0.24], [0.02, 0.02, 0.024], [0.3, 0.03, 0.02]] };
const MIX = ['motorbike_rider', 'motorbike_rider', 'scooter_rider', 'scooter_rider', 'scooter_rider', 'taxi', 'taxi', 'micro', 'truck', 'jeep'];
/** How far somebody stands from the side of a vehicle. */
export function beside(p, at, yaw, length, width) {
  const dx = p.x - at.x, dz = p.z - at.z, s = Math.sin(yaw), c = Math.cos(yaw);
  return Math.hypot(Math.max(0, Math.abs(dx * s + dz * c) - length / 2), Math.max(0, Math.abs(dx * c - dz * s) - width / 2));
}
const paintOf = (kind, r) => { const p = PAINTS[kind.split('_')[0]]; return p[Math.floor(r * p.length)]; };

/** Vehicles that drive through the streets on the left, and bikes parked along them. */
export class Traffic {
  static async create(world) { return new Traffic(world, await Fleet.load(world.game.level.env)); }

  constructor(world, fleet) {
    this.world = world;
    this.fleet = fleet;
    this.streets = world.game.level.streets;
    this.terrain = world.game.level.terrain;
    this.count = Math.round(6 + 15 * world.game.engine.quality.scatter);
    this.moving = [];
    this.parked = new Map(); // by the point of the street where they stand
    this.taken = new Set();
    this.timer = 0;
    this.calm = 1; // less traffic while a race is on
  }

  add(kind, x, z, yaw, color, fixed) {
    const s = FLEET[kind], y = this.terrain.heightAt(x, z), world = this.world.game.physics.world;
    const body = world.createRigidBody((fixed ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.kinematicPositionBased()).setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }));
    const collider = world.createCollider(RAPIER.ColliderDesc.cuboid(s.width / 2, s.height / 2 - 0.1, s.length / 2).setTranslation(0, s.height / 2 + 0.1, 0).setFriction(0.1), body);
    const item = { kind, position: new THREE.Vector3(x, y, z), yaw, pitch: 0, lean: 0, color, body, collider, speed: 0, size: s, hp: s.two ? 60 : 200 };
    this.fleet.items.add(item);
    return item;
  }
  remove(item) {
    this.fleet.items.delete(item);
    this.world.game.physics.world.removeRigidBody(item.body);
    this.moving = this.moving.filter((v) => v !== item);
    if (item.key !== undefined) this.parked.delete(item.key);
  }

  /** Leaves a bike standing in the street, for example the one the player got off. */
  park(kind, x, z, yaw, color) {
    const item = this.add(kind, x, z, yaw, color, true);
    item.key = `left${(this.serial = (this.serial ?? 0) + 1)}`;
    item.lean = item.size.two ? 0.12 : 0;
    this.parked.set(item.key, item);
    return item;
  }

  open(node, kind) { const { half, paving, kind: road } = node.street; return paving > 0 && road !== 'service' && half > (FLEET[kind].two ? 1.5 : kind === 'taxi' ? 2.3 : kind === 'micro' || kind === 'truck' ? 3.2 : 2.6); }

  /** The next point of the way: mostly straight on, sometimes a turn, never back if it can be helped. */
  #next(v, from, to) {
    const h = Math.atan2(to.x - from.x, to.z - from.z), options = [];
    for (const { to: n, d } of to.links) {
      if (n === from || d < 0.3 || !this.open(n, v.kind)) continue;
      if (n.street.oneway && n.street === to.street && n.id < to.id) continue;
      const turn = Math.abs(wrap(Math.atan2(n.x - to.x, n.z - to.z) - h));
      if (v.runner && turn < 2.2) { const p = this.world.position; options.push([n, Math.exp(-turn) * n.street.half * Math.exp((Math.hypot(n.x - p.x, n.z - p.z) - Math.hypot(to.x - p.x, to.z - p.z)) * 0.3)]); } else if (turn < 2) options.push([n, Math.exp(-turn * 1.6) * (0.4 + n.street.half * 0.2)]);
    }
    let r = Math.random() * options.reduce((s, o) => s + o[1], 0);
    for (const [n, w] of options) if ((r -= w) <= 0) return n;
    return from;
  }

  #spawn(first) {
    const kind = MIX[Math.floor(Math.random() * MIX.length)], { x, z } = this.world.position;
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * 6.28, d = first ? 20 + Math.random() * 130 : 90 + Math.random() * 80, near = this.streets.around(x + Math.sin(a) * d, z + Math.cos(a) * d, 16).filter((n) => this.open(n, kind));
      const n = near[Math.floor(Math.random() * near.length)], next = n?.links.find((l) => l.d > 2)?.to;
      if (!next || !this.open(next, kind)) continue;
      if (this.moving.some((v) => Math.hypot(v.position.x - n.x, v.position.z - n.z) < 14) || (!first && this.world.visible(n.x, n.z, 120)) || Math.hypot(n.x - x, n.z - z) < 14) continue;
      const v = this.add(kind, n.x, n.z, Math.atan2(next.x - n.x, next.z - n.z), paintOf(kind, Math.random()), false);
      Object.assign(v, { from: n, to: next, top: (FLEET[kind].two ? 8.5 : 7) * (0.8 + Math.random() * 0.4), wait: 0 });
      const o = this.#lane(v, n);
      v.position.x = o.x; v.position.z = o.z;
      this.moving.push(v);
      return;
    }
  }

  /** Somebody who rides away from the player, for a chase. */
  flee(kind, n, from) {
    const next = n.links.map((l) => l.to).reduce((a, q) => (Math.hypot(q.x - from.x, q.z - from.z) > Math.hypot(a.x - from.x, a.z - from.z) ? q : a));
    const v = this.add(kind, n.x, n.z, Math.atan2(next.x - n.x, next.z - n.z), [0.62, 0.27, 0.015], false);
    Object.assign(v, { from: n, to: next, top: 11, wait: 0, runner: true });
    this.moving.push(v);
    return v;
  }

  /** The point beside `node` in the left lane of someone who comes from `v.from`. */
  #lane(v, node) {
    const h = Math.atan2(v.to.x - v.from.x, v.to.z - v.from.z), room = v.yield > 0 ? 1.5 : 1, o = Math.min(node.street.half * (FLEET[v.kind].two ? 0.55 : 0.46) * room, 3.6 * room, Math.max(0.4, node.street.half - FLEET[v.kind].width * 0.4));
    return { x: node.x + Math.cos(h) * o, z: node.z - Math.sin(h) * o };
  }

  /** Round an animal: a point beside it, on the side with more room. Oncoming vehicles go first. */
  #round(v, aim) {
    const { list } = this.world.animals, way = Math.atan2(v.to.x - v.from.x, v.to.z - v.from.z), w = v.size.width / 2;
    let near = 16 + v.size.length, out = null;
    for (const a of list) {
      if (Math.abs(a.position.x - v.position.x) + Math.abs(a.position.z - v.position.z) > 36) continue;
      // Measured on the street as it runs where the animal stands.
      const n = a.spot && (a.spot.street === v.to.street || a.spot.street === v.from.street) ? a.spot : v.to, next = n === v.to ? null : n.links.map((l) => l.to).find((q) => q.street === n.street);
      let h = next ? Math.atan2(next.x - n.x, next.z - n.z) : way;
      if (Math.cos(h - way) < 0) h += Math.PI;
      const fx = Math.sin(h), fz = Math.cos(h), dx = a.position.x - v.position.x, dz = a.position.z - v.position.z, ahead = dx * fx + dz * fz;
      if (ahead < -v.size.length / 2 - 1 || ahead > near) continue;
      const across = (q) => (q.x - n.x) * fz - (q.z - n.z) * fx, at = across(a.position), lane = across({ x: aim.x, z: aim.z }), mine = across(v.position), r = this.world.animals.half(a, h) + w + 0.35, room = Math.max(0.3, n.street.half - w + 0.25);
      if (Math.abs(at) > room + r + 0.6 || (Math.abs(lane - at) > r && Math.abs(mine - at) > r)) continue;
      const sides = [at + r, at - r].filter((s) => Math.abs(s) <= room).sort((a, b) => Math.abs(a - lane) - Math.abs(b - lane)), side = Math.abs(lane - at) > r ? lane : sides[0];
      near = ahead;
      if (side === undefined) { out = { stop: ahead - v.size.length / 2 - 1.2, animal: a }; continue; }
      // On the other half of the road: wait for whoever comes.
      const wait = side < 0 && Math.abs(mine - side) > 0.8 && this.moving.some((o) => { const ox = o.position.x - v.position.x, oz = o.position.z - v.position.z, l = ox * fx + oz * fz; return o !== v && l > 0 && l < 24 && o.speed > 0.6 && Math.cos(o.yaw - h) < -0.4 && Math.abs(across(o.position) - side) < 2.2; });
      const on = Math.max(ahead - v.size.length / 2 - 1.5, 3) + (Math.abs(mine - side) < 0.4 ? 5 : 0);
      out = { x: v.position.x + fx * on + fz * (side - mine), z: v.position.z + fz * on - fx * (side - mine), stop: wait || Math.abs(mine - at) < r - 0.25 ? ahead - v.size.length / 2 - (wait ? 3 : 0.4) : null, wait, animal: a };
    }
    return out;
  }

  /** Somebody honks behind them: they keep further left and slow down, and some honk back. */
  makeWay(p, yaw, reach) {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    for (const v of this.moving) {
      const dx = v.position.x - p.x, dz = v.position.z - p.z, ahead = dx * fx + dz * fz;
      if (v.runner || ahead < 1 || ahead > reach || Math.abs(dx * fz - dz * fx) > 3.2) continue;
      if (!(v.yield > 0) && Math.random() < 0.3) v.answer = 0.4 + Math.random() * 0.5;
      v.yield = 3.5;
      if (v.wait > 0.8) v.push = 2; // they were asleep at the wheel
    }
  }

  #parkedAround() {
    const { x, z } = this.world.position;
    for (const n of this.streets.around(x, z, 110)) {
      if (this.parked.has(n.id) || this.taken.has(n.id) || this.parked.size > 34 || n.street.half < 1.9 || n.street.kind === 'trunk' || hash2(n.id, 7, 3) > 0.085) continue;
      const m = n.links.find((l) => l.to.street === n.street)?.to;
      if (!m || Math.hypot(n.x - x, n.z - z) < 4) continue;
      const car = n.street.half > 3.3 && hash2(n.id, 6, 3) < 0.4, h = Math.atan2(m.x - n.x, m.z - n.z), side = hash2(n.id, 1, 3) > 0.5 ? 1 : -1, o = (n.street.half + (car ? 0.6 : n.street.half > 3 ? 0.35 : -0.35)) * side;
      const r = hash2(n.id, 2, 3), kind = car ? (r > 0.96 ? 'supercar' : r > 0.55 ? 'taxi' : r > 0.25 ? 'jeep' : 'micro') : r > 0.45 ? 'scooter' : r > 0.05 ? 'motorbike' : 'superbike', px = n.x + Math.cos(h) * o, pz = n.z - Math.sin(h) * o;
      if (this.terrain.maskAt(px, pz).road < 6.9) continue; // would stand in a side street
      if (car) { const e = (x, k) => ({ x: x.x + Math.cos(h) * k, y: this.terrain.heightAt(x.x, x.z) + 1, z: x.z - Math.sin(h) * k }), reach = o + side * 1.5; if (this.world.free(e(n, 0), e(n, reach)) < 1 || this.world.free(e(m, 0), e(m, reach)) < 1) continue; } // a house stands there
      const item = this.add(kind, px, pz, h + (car ? (side > 0 ? 0 : Math.PI) : (hash2(n.id, 4, 3) - 0.5) * 0.5 + side * 0.5), paintOf(kind, hash2(n.id, 5, 3)), true);
      item.key = n.id; item.lean = car ? 0 : 0.12;
      this.parked.set(n.id, item);
    }
    for (const item of [...this.parked.values()]) if (Math.hypot(item.position.x - x, item.position.z - z) > 150) this.remove(item);
  }

  step(dt) {
    const p = this.world.position, first = !this.started;
    this.started = true;
    if ((this.timer -= dt) <= 0) {
      this.timer = 0.4;
      this.#parkedAround();
      for (const v of [...this.moving]) { if (v.runner || v.racer || v.cop) continue; const d = Math.hypot(v.position.x - p.x, v.position.z - p.z); if (d > 230 || (d > 60 && v.wait > 9 && !this.world.visible(v.position.x, v.position.z, 150))) this.remove(v); }
      for (let i = first ? this.count : 2; i-- > 0 && this.moving.length < this.count * this.calm;) this.#spawn(first);
    }
    const danger = this.world.danger;
    for (const v of this.moving) {
      if (v.racer || v.cop) continue; // they follow a course, see routes.js
      const aim = this.#lane(v, v.to), dx = aim.x - v.position.x, dz = aim.z - v.position.z, left = Math.hypot(dx, dz);
      if (left < 2.2 + v.speed * 0.25 || Math.abs(wrap(Math.atan2(dx, dz) - v.yaw)) > 1.9 && left < 8) { const n = this.#next(v, v.from, v.to); v.from = v.to; v.to = n; }
      const round = this.#round(v, aim), bend = wrap((round?.x !== undefined && !round.wait ? Math.atan2(round.x - v.position.x, round.z - v.position.z) : Math.atan2(dx, dz)) - v.yaw), fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
      let want = Math.min(v.top, Math.max(1.4, v.top * (1.15 - Math.abs(bend) * 0.75)), 2.4 + v.to.street.half * 2);
      // Scared drivers speed away from shots.
      if (danger && Math.hypot(danger.x - v.position.x, danger.z - v.position.z) < 45) want = Math.max(want, v.top * 1.4 * Math.max(0.4, 1 - Math.abs(bend)));
      if (v.yield > 0) { v.yield -= dt; if (Math.cos(this.world.game.vehicleYaw - v.yaw) > 0.3) want *= 0.6; }
      if (v.answer > 0 && (v.answer -= dt) <= 0) this.world.sound?.('horn', v.position, v.size.two ? 1.25 : 0.9);
      let blocked = false;
      if (round) {
        want = Math.min(want, 4.5);
        if (round.stop !== null) want = Math.min(want, Math.max(round.x === undefined || round.wait || round.stop < 0.3 ? 0 : 1.2, round.stop * 1.1));
        if (want < 0.5 && (v.moan = (v.moan ?? 1.5) - dt) < 0) { v.moan = 2 + Math.random() * 2; this.world.sound?.('horn', v.position, v.size.two ? 1.25 : 0.9); this.world.animals.makeWay(v.position, v.yaw, 10); }
      }
      const mind = (x, z, r, own = 0, who = '') => {
        const ax = x - v.position.x, az = z - v.position.z, ahead = ax * fx + az * fz - v.size.length / 2 - own, side = Math.abs(ax * fz - az * fx);
        if (ahead > -0.6 && ahead < 5 + v.speed * 1.1 && side < v.size.width / 2 + r) { want = Math.min(want, Math.max(0, (ahead - 1.1) * 1.3)); blocked = true; v.by = who; }
      };
      v.by = '';
      // Whoever has waited long enough pushes past everything but people.
      const pushing = v.push > 0;
      if (pushing) v.push -= dt; else for (const o of this.moving) if (o !== v && Math.cos(o.yaw - v.yaw) > -0.4) mind(o.position.x, o.position.z, o.size.width / 2 + 0.1, o.size.length / 2, 'traffic');
      if (!pushing) for (const o of this.world.crashes.loose) mind(o.position.x, o.position.z, o.size.width / 2 + 0.2, o.size.length / 2, 'wreck');
      mind(p.x, p.z, 0.55, 0.3, 'player');
      if (!this.world.onFoot || this.world.game.vehicle) { const { position: q, t } = this.world.game.vehicle; mind(q.x, q.z, t.halfWidth + 0.2, (t.length ?? 1.6) / 2, 'bike'); }
      this.world.crowd?.near(v.position.x + fx * 4, v.position.z + fz * 4, 5, (c) => { if (c.mode !== 'down') mind(c.person.position.x, c.person.position.z, 0.12, 0, 'person'); });
      v.speed += THREE.MathUtils.clamp(want - v.speed, -9 * dt, 2.6 * dt);
      v.wait = v.speed < 0.4 ? v.wait + dt : 0;
      // Two that wait for each other: one squeezes past. Horns first.
      if (blocked && v.wait > 1.6 && !v.honked) { v.honked = true; this.world.sound?.('horn', v.position, v.size.two ? 1.25 : 0.9); }
      if (v.wait > 4 + (v.to.id % 5)) { v.push = 2.5; v.wait = 0; }
      if (v.speed > 2) v.honked = false;
      const turn = THREE.MathUtils.clamp(bend * 2.6, -1.9, 1.9) * Math.min(1, v.speed / 1.6);
      this.pose(v, turn, dt);
    }
  }

  /** One step forward on the ground, turning at `turn` radians per second. */
  pose(v, turn, dt) {
    v.yaw += turn * dt;
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), e = v.size.length * 0.36;
    v.position.x += fx * v.speed * dt; v.position.z += fz * v.speed * dt;
    const a = this.terrain.heightAt(v.position.x + fx * e, v.position.z + fz * e), b = this.terrain.heightAt(v.position.x - fx * e, v.position.z - fz * e);
    v.position.y = (a + b) / 2;
    v.pitch = -Math.atan2(a - b, 2 * e);
    v.lean += (THREE.MathUtils.clamp(v.size.two ? turn * v.speed * 0.075 : -turn * v.speed * 0.006, -0.75, 0.75) - v.lean) * Math.min(1, 6 * dt);
    v.body.setNextKinematicTranslation(v.position);
    v.body.setNextKinematicRotation({ x: 0, y: Math.sin(v.yaw / 2), z: 0, w: Math.cos(v.yaw / 2) });
  }

  /** Puts a vehicle on the closest street that leads its way. Returns false when there is none. */
  join(v) {
    const flat = (a) => Math.hypot(a.x - v.position.x, a.z - v.position.z), off = (n, q) => Math.cos(Math.atan2(q.x - n.x, q.z - n.z) - v.yaw);
    const n = this.streets.around(v.position.x, v.position.z, 16).filter((q) => this.open(q, v.kind)).sort((a, b) => flat(a) - flat(b))[0];
    const next = n?.links.map((l) => l.to).filter((q) => this.open(q, v.kind)).sort((a, b) => off(n, b) - off(n, a))[0];
    if (!next) return false;
    Object.assign(v, { from: n, to: next, wait: 0, push: 0 });
    v.top ??= 6;
    if (!this.moving.includes(v)) this.moving.push(v);
    return true;
  }

  /** The closest vehicle that can be taken from here: a bike at arm's length, a car at its side. */
  rideNear(p) {
    let best = null, d = 1.3;
    for (const v of this.fleet.items) {
      if (v.runner || v.racer || v.cop || v.speed > 5 || (v.loose && v.quaternion && !v.size.two && Math.abs(v.quaternion.x) + Math.abs(v.quaternion.z) > 0.35)) continue;
      const q = v.size.two ? Math.hypot(v.position.x - p.x, v.position.z - p.z) - 1 : beside(p, v.position, v.yaw, v.size.length, v.size.width);
      if (q < d) { d = q; best = v; }
    }
    return best;
  }

  refresh() { for (const v of [...this.moving, ...this.world.crashes.loose]) if (!v.runner) this.remove(v); this.started = false; this.timer = 0; }

  dispose() { for (const v of [...this.fleet.items]) this.remove(v); this.fleet.dispose(); }
}
