import * as THREE from 'three';
import { RAPIER } from '../core/physics.js';
import { Person, dress, solveBones } from '../people/bodies.js';
import { beside } from './traffic.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), ease = (a, b, k) => a + (b - a) * k;
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** Rays with these groups pass through animals: no shot ever meets one. */
export const PAST_ANIMALS = (0xffff << 16 | 0xfffd) >>> 0;
const ANIMAL = (0x0002 << 16 | 0xffff) >>> 0;

// Bones as in bodies.js, with front legs for arms and the tail for the left foot.
const PARENT = [-1, 0, 1, 0, 3, 0, 5, 0, 7, 0, 9, 0, 0];
const BUILD = {
  cow: { joints: [[0, 0.95, 0], [0, 1.15, 0.62], [0, 1.3, 1.08], [0.15, 0.95, 0.5], [0.15, 0.45, 0.5], [-0.15, 0.95, 0.5], [-0.15, 0.45, 0.5], [0.15, 0.95, -0.6], [0.15, 0.475, -0.66], [-0.15, 0.95, -0.6], [-0.15, 0.475, -0.66], [0, 1.19, -0.85], [0, 0, 0]], step: 1.15, lie: 0.6, graze: 0.95 },
  dog: { joints: [[0, 0.44, 0], [0, 0.47, 0.22], [0, 0.61, 0.33], [0.052, 0.42, 0.17], [0.052, 0.19, 0.16], [-0.052, 0.42, 0.17], [-0.052, 0.19, 0.16], [0.052, 0.42, -0.21], [0.052, 0.2, -0.23], [-0.052, 0.42, -0.21], [-0.052, 0.2, -0.23], [0, 0.48, -0.28], [0, 0, 0]], step: 0.62, lie: 0.29, graze: 0.7 },
};

/** The body of a cow or a dog; drawn by Bodies like a person. */
class Beast extends Person {
  constructor(kind, scale) {
    super(kind, { colors: dress(kind), scale });
    Object.assign(this, { build: BUILD[kind], rest: 0, resting: false, low: 0, grazing: false, gallop: 0 });
    this.rot = BUILD[kind].joints.map(() => [0, 0, 0]);
  }

  animate(dt) {
    const { build, rot, kind } = this, v = this.speed, dog = kind === 'dog', go = Math.min(1, v / (dog ? 0.8 : 0.4)), run = dog ? Math.min(1, Math.max(0, (v - 2.6) / 2)) : 0;
    this.time += dt;
    this.phase += dt * (v > 0.03 ? (Math.PI * v) / (build.step * (0.75 + 0.35 * Math.min(1, v / 2) + 0.7 * run)) : 0);
    this.rest = ease(this.rest, this.resting ? 1 : 0, 1 - Math.exp(-2.2 * dt));
    this.low = ease(this.low, this.grazing && v < 0.1 ? 1 : 0, 1 - Math.exp(-1.6 * dt));
    this.gallop = ease(this.gallop, run, 1 - Math.exp(-6 * dt));
    const { rest: r, low } = this, stride = (dog ? 0.42 + 0.35 * this.gallop : 0.3) * go;
    // A cow walks foot by foot, a dog trots on diagonal pairs and gallops with both hind legs together.
    const g = this.gallop, beats = dog ? [0, Math.PI * (1 - g * 0.85), Math.PI * (1 + g * 0.1), Math.PI * 2 * (0 + g * 0.55)] : [Math.PI / 2, Math.PI * 1.5, 0, Math.PI];
    beats.forEach((beat, i) => {
      const front = i < 2, a = 3 + i * 2 + 0, sn = Math.sin(this.phase + beat), lift = Math.max(0, Math.cos(this.phase + beat)) * go;
      const side = i % 2 ? -1 : 1, fold = front ? [-1.25, 2.55] : [-1.3, 2.3];
      rot[a][0] = ease(-sn * stride - (front ? 0.35 : 0) * lift, fold[0], r); rot[a][2] = r * side * 0.12;
      rot[a + 1][0] = ease((front ? 0.95 : 0.6) * lift, fold[1], r);
    });
    const t = this.time, chew = Math.sin(t * 5.2) * 0.02, look = Math.sin(t * 0.31) * 0.35 * (1 - go);
    rot[1] = [low * build.graze + Math.sin(this.phase * 2) * 0.03 * go - r * 0.05, look * 0.5, 0];
    rot[2] = [low * 0.25 + (dog ? 0 : chew) + (dog && r > 0.5 ? 0.35 : 0), look, dog ? 0 : Math.sin(t * 2.6) * 0.025];
    rot[11] = dog ? [-0.2 * go, Math.sin(t * (this.glad ? 17 : 5)) * (this.glad ? 0.6 : 0.15), 0] : [Math.max(0, Math.sin(t * 0.9)) * -0.15, 0, Math.sin(t * 2.1) * 0.22 * Math.max(0.2, Math.sin(t * 0.43))];
    rot[0] = [this.slope ?? 0, 0, Math.sin(this.phase) * 0.02 * go];
    this.lift = -r * build.lie - 0.012 * go * (1 - Math.cos(this.phase * 2)) + g * 0.03 * Math.sin(this.phase * 2);
  }

  solve() { return solveBones(this, this.build.joints, PARENT, this.rot); }
}

/** Cows and dogs of the street. Nothing can hurt them: they block, step aside or run. */
export class Animals {
  constructor(world) {
    this.world = world;
    const { scatter } = world.game.engine.quality;
    this.wanted = { cow: Math.round(2 + 4 * scatter), dog: Math.round(3 + 5 * scatter) };
    this.list = [];
    this.timer = 0;
  }

  add(kind, x, z, yaw = Math.random() * 6.28) {
    const { world } = this, y = world.game.level.terrain.heightAt(x, z), body = world.bodies.add(new Beast(kind, (kind === 'cow' ? 0.86 : 0.9) + Math.random() * 0.16));
    body.position.set(x, y, z); body.yaw = yaw;
    const a = { kind, body, position: body.position, mode: 'stand', timer: 4 + Math.random() * 20, pace: kind === 'cow' ? 0.55 : 1.5, heading: yaw, near: 0 };
    if (kind === 'cow') {
      a.solid = world.game.physics.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }));
      world.game.physics.world.createCollider(RAPIER.ColliderDesc.cuboid(0.27, 0.6, 1.05).setTranslation(0, 0.8, 0.1).setCollisionGroups(ANIMAL).setFriction(0.2), a.solid);
    }
    this.list.push(a);
    return a;
  }
  remove(a) { this.world.bodies.remove(a.body); if (a.solid) this.world.game.physics.world.removeRigidBody(a.solid); this.list = this.list.filter((o) => o !== a); }

  /** Half the room an animal takes across a direction. */
  half(a, yaw) { const s = Math.abs(Math.sin(a.body.yaw - yaw)), [w, l] = a.kind === 'cow' ? [0.36, 1.25] : [0.15, 0.4]; return w * Math.sqrt(1 - s * s) + l * s; }

  #spawn(kind, first) {
    const { world } = this, { x, z } = world.position, { streets } = world.game.level, a = Math.random() * 6.28, d = first ? 12 + Math.random() * 80 : 60 + Math.random() * 55;
    const near = streets.around(x + Math.sin(a) * d, z + Math.cos(a) * d, 16).filter((n) => n.links.length === 2 && (kind === 'dog' || (n.street.half > 2.7 && n.street.half < 8)));
    const n = near[Math.floor(Math.random() * near.length)];
    if (!n || (!first && world.visible(n.x, n.z, 110)) || flat(n, world.position) < 10 || this.list.some((o) => flat(o.position, n) < (kind === o.kind ? 14 : 4))) return;
    const m = n.links[0].to, h = Math.atan2(m.x - n.x, m.z - n.z), o = (Math.random() * 2 - 1) * (n.street.half - 0.7) * 0.85;
    const px = n.x + Math.cos(h) * o, pz = n.z - Math.sin(h) * o;
    for (const v of world.traffic.fleet.items) if (flat(v.position, { x: px, z: pz }) < 4.5) return;
    const b = this.add(kind, px, pz, h + (Math.random() < 0.5 ? 0 : Math.PI) + (Math.random() - 0.5) * (kind === 'cow' ? 0.9 : 3));
    b.body.resting = Math.random() < 0.4; b.body.rest = b.body.resting ? 1 : 0;
    b.body.grazing = Math.random() < 0.3;
  }

  /** Room to walk: no wall within `reach` metres in a direction. */
  #open(a, yaw, reach) { const p = a.position, y = p.y + 0.45; return this.world.free({ x: p.x, y, z: p.z }, { x: p.x + Math.sin(yaw) * reach, y, z: p.z + Math.cos(yaw) * reach }, PAST_ANIMALS) >= 1; }

  /** Out of the way of something that comes along `yaw`, towards the freer side. */
  #aside(a, from, yaw, seconds) {
    const p = a.position, left = (p.x - from.x) * Math.cos(yaw) - (p.z - from.z) * Math.sin(yaw), s = left >= 0 ? 1 : -1;
    const ways = [yaw + (s * Math.PI) / 2, yaw + s * 0.9, yaw - (s * Math.PI) / 2, yaw - s * 0.9];
    a.heading = ways.find((w) => this.#open(a, w, a.kind === 'cow' ? 2.2 : 1.6)) ?? yaw;
    a.mode = 'aside'; a.timer = seconds;
    a.body.resting = a.body.grazing = false;
  }

  /** A horn: cows think about it for a moment and then walk off the road. */
  makeWay(p, yaw, reach) {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    for (const a of this.list) {
      const dx = a.position.x - p.x, dz = a.position.z - p.z, ahead = dx * fx + dz * fz;
      if (a.mode === 'aside' || ahead < 0 || ahead > reach || Math.abs(dx * fz - dz * fx) > 2.4) continue;
      a.patience = (a.patience ?? (a.kind === 'cow' ? 2 : 0)) - 1;
      if (a.patience < 0) { this.#aside(a, p, yaw, a.kind === 'cow' ? 3.2 : 1.2); a.patience = undefined; }
      if (a.kind === 'cow' && Math.random() < 0.12) this.world.sound('moo', a.position);
    }
  }

  /** Shots and crashes. */
  scare(x, z, r) {
    for (const a of this.list) if (Math.hypot(a.position.x - x, a.position.z - z) < r) { a.heading = Math.atan2(a.position.x - x, a.position.z - z); if (!this.#open(a, a.heading, 3)) a.heading += Math.PI / 2; a.mode = 'aside'; a.timer = a.kind === 'cow' ? 5 : 4; a.body.resting = a.body.grazing = false; }
  }

  step(dt) {
    const { world } = this, p = world.position, first = !this.started, { terrain } = world.game.level;
    this.started = true;
    if ((this.timer -= dt) <= 0) {
      this.timer = 0.5;
      for (const a of [...this.list]) { const d = flat(a.position, p); if (!a.kept && (d > 135 || (d > 40 && a.lost > 3 && !world.visible(a.position.x, a.position.z, 90)))) this.remove(a); }
      const racing = world.traffic.calm < 1; // the course is kept free
      for (const kind of racing ? [] : ['cow', 'dog']) for (let i = this.list.filter((a) => a.kind === kind).length, tries = first ? 40 : 2; i < this.wanted[kind] && tries-- > 0;) { const n = this.list.length; this.#spawn(kind, first); if (this.list.length > n) i++; }
    }
    for (const a of this.list) {
      const b = a.body, dog = a.kind === 'dog';
      (b.was ??= new THREE.Vector3()).copy(b.position);
      a.timer -= dt;
      if ((a.place = (a.place ?? 0) - dt) < 0) { a.place = 0.5; a.spot = world.game.level.streets.nearest(b.position.x, b.position.z); }
      if (dog) this.#watch(a);
      let want = 0;
      if (a.mode === 'aside') { want = dog ? (a.fright ? 7.5 : 5) : 1.5; if (a.timer < 0) { a.mode = 'stand'; a.fright = false; a.timer = 5 + Math.random() * 15; } } else if (a.mode === 'walk') {
        want = a.pace;
        if ((a.look = (a.look ?? 0) - dt) < 0) { a.look = 0.5; this.#way(a); }
        if (a.timer < 0) { a.mode = 'stand'; a.timer = 8 + Math.random() * 30; b.resting = Math.random() < 0.35; b.grazing = !b.resting && Math.random() < 0.45; }
      } else if (a.timer < 0) { a.mode = 'walk'; a.timer = (dog ? 14 : 7) + Math.random() * 12; a.node = null; b.resting = b.grazing = false; }
      if (b.rest > 0.25) want = 0; // gets up first
      if (want > 0 && (a.feel = (a.feel ?? 0) - dt) < 0) { a.feel = 0.2; a.shut = !this.#open(a, b.yaw, (dog ? 0.7 : 1.7) + b.speed * 0.2); if (a.shut) { a.lost = (a.lost ?? 0) + 0.2; if (a.mode === 'aside') a.heading += 0.9; else a.node = null; } else a.lost = 0; }
      if (a.shut) want = Math.min(want, dog ? 0.8 : 0.15);
      // Cows do not walk into a vehicle that stands or passes in front of them.
      if (!dog && want > 0) { const nose = { x: b.position.x + Math.sin(b.yaw) * 1.5, z: b.position.z + Math.cos(b.yaw) * 1.5 }; for (const o of world.traffic.moving) if (beside(nose, o.position, o.yaw, o.size.length, o.size.width) < 0.55) { want = 0; b.speed *= 0.8; } }
      b.speed += THREE.MathUtils.clamp(want - b.speed, -12 * dt, (dog ? 22 : 1.6) * dt);
      if (b.speed > 0.02) {
        b.yaw += THREE.MathUtils.clamp(wrap(a.heading - b.yaw) * (dog ? 12 : 1.6), dog ? -11 : -0.9, dog ? 11 : 0.9) * dt * Math.min(1, b.speed * 3);
        // A frightened dog jumps where it wants to go at once.
        const way = a.fright ? a.heading : b.yaw, x = b.position.x + Math.sin(way) * b.speed * dt, z = b.position.z + Math.cos(way) * b.speed * dt;
        b.position.set(x, terrain.heightAt(x, z), z);
        const e = dog ? 0.2 : 0.55, s = Math.sin(b.yaw) * e, c = Math.cos(b.yaw) * e;
        b.slope = -Math.atan2(terrain.heightAt(x + s, z + c) - terrain.heightAt(x - s, z - c), 2 * e);
        if (a.solid) { a.solid.setNextKinematicTranslation(b.position); a.solid.setNextKinematicRotation({ x: 0, y: Math.sin(b.yaw / 2), z: 0, w: Math.cos(b.yaw / 2) }); }
      }
      b.animate(dt);
      if (!dog && flat(b.position, p) < 40 && Math.random() < dt / 70) world.sound('moo', b.position);
      if (dog && flat(b.position, p) < 45 && Math.random() < dt / (world.day?.dark > 0.5 ? 25 : 70)) world.sound('bark', b.position, 0.85 + Math.random() * 0.4);
    }
  }

  /** Along the street, node by node. */
  #way(a) {
    const { streets } = this.world.game.level, p = a.position;
    if (!a.node) { const n = streets.nearest(p.x, p.z), q = n.links[Math.floor(Math.random() * n.links.length)]?.to ?? n; a.from = n; a.node = q; a.side = (Math.random() * 2 - 1) * 0.7; }
    const h = Math.atan2(a.node.x - a.from.x, a.node.z - a.from.z), o = a.side * Math.max(0.2, a.node.street.half - 0.6), x = a.node.x + Math.cos(h) * o, z = a.node.z - Math.sin(h) * o;
    if (Math.hypot(x - p.x, z - p.z) < 1.8) { const on = a.node.links.map((l) => l.to).filter((n) => n !== a.from), n = on[Math.floor(Math.random() * on.length)] ?? a.from; a.from = a.node; a.node = n; }
    a.heading = Math.atan2(x - p.x, z - p.z);
  }

  /** Dogs see what comes towards them in time, and jump clear. */
  #watch(a) {
    const { world } = this, p = a.position, me = world.game.vehicle;
    const flee = (q, vx, vz, half) => {
      const v = Math.hypot(vx, vz);
      if (v < 1.8) return;
      const dx = p.x - q.x, dz = p.z - q.z, fx = vx / v, fz = vz / v, ahead = dx * fx + dz * fz, side = dx * fz - dz * fx;
      if (ahead < -1.2 || ahead > 2.5 + v * 1.15 || Math.abs(side) > half + 0.75) return;
      if (!a.fright || Math.abs(side) < half + 0.2 && a.timer < 0.1) { this.#aside(a, q, Math.atan2(vx, vz), 0.45); a.fright = true; a.body.rest = Math.min(a.body.rest, 0.2); if (Math.random() < 0.3) world.sound('bark', p, 1.1); }
    };
    if (!world.onFoot) flee(me.position, me.velocity.x, me.velocity.z, me.t.halfWidth);
    for (const v of world.traffic.fleet.items) if (v.speed > 1.8 && flat(v.position, p) < 24) flee(v.position, Math.sin(v.yaw) * v.speed, Math.cos(v.yaw) * v.speed, v.size.width / 2);
    // Friendly with somebody who walks by.
    a.body.glad = world.onFoot && flat(p, world.position) < 3.5 && Math.abs(world.speed) < 2.5;
  }

  /** The player ran into something: was it a cow? It walks off, unharmed. */
  bumped(at) {
    const a = this.list.find((o) => o.solid && flat(o.position, at) < 2.6);
    if (a) { this.world.sound('moo', a.position); this.#aside(a, at, Math.atan2(a.position.x - at.x, a.position.z - at.z), 4); }
    return !!a;
  }

  refresh() { for (const a of [...this.list]) if (!a.kept) this.remove(a); this.started = false; this.timer = 0; }
  dispose() { for (const a of [...this.list]) this.remove(a); }
}
