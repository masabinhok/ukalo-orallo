import * as THREE from 'three';
import { lady } from './crowd.js';
import { PAST_ANIMALS } from './animals.js';
import { RAPIER } from '../core/physics.js';
import { Effects } from './effects.js';

/** damage per hit, seconds between shots, spread in radians, reach in metres; `npc` is what it does to the player. */
export const WEAPONS = {
  fists: { name: 'Fists', damage: 16, rate: 0.42, reach: 1.45 },
  pistol: { name: 'Pistol', damage: 27, rate: 0.2, spread: 0.011, reach: 75, mag: 12, reload: 1.3, kick: 0.018, npc: 7, burst: 2 },
  shotgun: { name: 'Shotgun', damage: 13, rate: 0.85, spread: 0.05, reach: 32, mag: 6, reload: 2.2, kick: 0.05, pellets: 8, npc: 15, burst: 1 },
  rifle: { name: 'Rifle', damage: 24, rate: 0.115, spread: 0.017, reach: 130, mag: 30, reload: 2, kick: 0.012, auto: true, npc: 6, burst: 4 },
};
export const ORDER = Object.keys(WEAPONS);
const POLICE = [0, 2, 3, 5, 7, 9], QUIET = 24; // officers per level, metres around a temple
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** Fists, guns, health, opponents and the police. */
export class Combat {
  constructor(world) {
    this.world = world;
    this.purse = world.purse; // money, weapons and rounds, which are saved
    this.health = 100;
    this.calm = 9;
    this.cool = 0; this.reloading = 0; this.ready = 0;
    this.heat = 0; this.unseen = 0; this.spawnTimer = 0;
    this.effects = new Effects();
    this.from = new THREE.Vector3(); this.aim = new THREE.Vector3(); this.point = new THREE.Vector3();
  }

  get weapon() { return this.purse.weapon; }
  get spec() { return WEAPONS[this.weapon]; }
  get wanted() { return Math.floor(this.heat); }
  get fighters() { return this.world.crowd.list.filter((c) => (c.role === 'enemy' || c.role === 'police') && c.mode !== 'down'); }

  /** Temples and stupas are quiet places: no weapon is drawn there, by anybody. */
  quiet(x, z) { return this.world.game.level.square?.has(x, z) ||  this.world.game.level.data.holy.some((h) => (h.x - x) ** 2 + (h.z - z) ** 2 < QUIET * QUIET); }

  // --- The player ---------------------------------------------------------

  select(name) {
    if (!this.purse.weapons[name]) return;
    this.purse.weapon = name;
    this.reloading = 0;
    this.#hold();
  }
  next(step) {
    const have = ORDER.filter((n) => this.purse.weapons[n]);
    this.select(have[(have.indexOf(this.weapon) + step + have.length) % have.length]);
  }
  #hold() { this.world.player.weapon = this.weapon === 'fists' || this.isQuiet ? null : this.weapon; }

  reload() {
    const w = this.purse.weapons[this.weapon], { mag, reload } = this.spec;
    if (!mag || this.reloading || w.mag >= mag || !w.rounds) return;
    this.reloading = reload;
    this.world.sound('reload', this.world.position);
  }

  give(name, rounds) {
    const w = (this.purse.weapons[name] ??= { mag: 0, rounds: 0 });
    w.rounds = Math.min(w.rounds + rounds, WEAPONS[name].mag * 12);
    if (!w.mag) { const n = Math.min(WEAPONS[name].mag, w.rounds); w.mag = n; w.rounds -= n; }
  }

  /** Called every step while the player is on foot. */
  control(dt, input) {
    const { player, walker, camera } = this.world, armed = !!player.weapon;
    const q = this.quiet(walker.position.x, walker.position.z);
    if (q !== this.isQuiet) { this.isQuiet = q; this.#hold(); if (q && this.weapon !== 'fists') this.world.game.hud.toast('Weapons stay away near the temple'); }
    this.cool -= dt; this.ready -= dt;
    if (this.reloading) {
      this.reloading -= dt;
      if (this.reloading <= 0) { const w = this.purse.weapons[this.weapon], n = Math.min(this.spec.mag - w.mag, w.rounds); w.mag += n; w.rounds -= n; this.reloading = 0; }
    }
    this.zoom = armed && input.aim;
    if (armed && (input.aim || input.fire)) this.ready = 0.7;
    player.aiming = armed && this.ready > 0 && !this.reloading;
    player.pitch = camera.pitch;
    player.guard = !armed && (this.ready > 0 || input.aim) && !q;
    if (input.fire && this.cool <= 0 && !q && (this.spec.auto || !this.held)) this.#fire();
    this.held = input.fire;
    if (this.swing && (this.swing -= dt) <= 0) { this.swing = 0; this.#land(); }
  }
  /** While aiming or boxing the body looks where the camera looks. */
  get facing() { return this.world.player.aiming || this.world.player.guard || this.ready > 0; }

  #fire() {
    const { player, walker, camera, game } = this.world, s = this.spec;
    if (!player.weapon) {
      this.cool = s.rate; this.ready = 1.2;
      player.punch = 1; player.punchSide = !player.punchSide; this.swing = 0.13;
      return;
    }
    const w = this.purse.weapons[this.weapon];
    if (this.reloading) return;
    if (!w.mag) { if (w.rounds) this.reload(); else { this.cool = 0.4; this.world.sound('empty', walker.position); } return; }
    w.mag--; this.cool = s.rate;
    player.recoil = 1;
    game.emit('rumble', 0.2 + s.kick * 10);
    camera.kick += s.kick; camera.yaw += (Math.random() - 0.5) * s.kick * 0.6;
    const cam = game.engine.camera, dir = this.aim;
    // The muzzle; the hand reaches it only a moment after the arm comes up.
    const muzzle = new THREE.Vector3(walker.position.x + Math.sin(camera.yaw) * 0.75 - Math.cos(camera.yaw) * 0.16, walker.position.y + 1.42 - 0.4 * player.crouch + Math.sin(camera.pitch) * 0.6, walker.position.z + Math.cos(camera.yaw) * 0.75 + Math.sin(camera.yaw) * 0.16);
    const spread = s.spread * (this.zoom ? 0.45 : 1) * (1 + Math.min(1, Math.abs(player.speed) / 5));
    for (let i = 0; i < (s.pellets ?? 1); i++) {
      dir.copy(camera.direction).add(this.point.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(spread * 2)).normalize();
      // From the camera through the cross, but only from the player's own distance onwards.
      const ahead = Math.max(0, (walker.position.x - cam.position.x) * dir.x + (walker.position.z - cam.position.z) * dir.z);
      this.from.copy(cam.position).addScaledVector(dir, ahead);
      const seen = this.#trace(this.from, dir, s.reach);
      // A corner right beside the muzzle still stops the bullet.
      const to = new THREE.Vector3().copy(this.from).addScaledVector(dir, seen.t), d = to.clone().sub(muzzle), length = d.length();
      const block = length > 0.6 && this.#wall(muzzle, d.divideScalar(length), length - 0.3);
      const end = block ? muzzle.clone().addScaledVector(d, block.t) : to;
      if (i < 3) this.effects.tracer(muzzle, end);
      if (seen.person && !block) this.hit(seen.person, s.damage * (seen.head ? 2.6 : 1), walker.position, end);
      else if (block || seen.normal) this.effects.impact(end, (block || seen).normal);
    }
    this.effects.flash(muzzle);
    this.world.sound(this.weapon, muzzle);
    this.world.danger = { x: walker.position.x, z: walker.position.z, left: 6 };
    this.world.crowd.scare(walker.position.x, walker.position.z, 45);
    this.alarm(walker.position, 45);
    this.crime(0.05);
  }

  #land() {
    const { player, walker } = this.world;
    let best = null, d = this.spec.reach;
    this.world.crowd.near(walker.position.x, walker.position.z, this.spec.reach, (c) => {
      const q = c.person.position, k = flat(q, walker.position);
      if (c.mode !== 'down' && k < d && Math.abs(wrap(Math.atan2(q.x - walker.position.x, q.z - walker.position.z) - player.yaw)) < 0.95) { d = k; best = c; }
    });
    this.world.sound(best ? 'punch' : 'swing', walker.position);
    if (best) this.hit(best, WEAPONS.fists.damage, walker.position, null, true);
  }

  hurt(amount, from) {
    if (this.dead || this.world.safe) return;
    if (!this.world.onFoot && this.world.game.vehicle.t.cabin && from) amount *= 0.55; // sheet metal
    this.health = Math.max(0, this.health - amount); this.calm = 0;
    const { player, camera } = this.world;
    player.hurt = Math.min(1, player.hurt + 0.5);
    camera.kick += 0.006;
    this.world.game.emit('rumble', Math.min(1, 0.25 + amount / 30));
    this.world.game.hud.flash(from && wrap(Math.atan2(from.x - this.world.position.x, from.z - this.world.position.z) - camera.yaw));
    if (this.health <= 0) this.world.fall('hospital');
  }

  // --- Rays ---------------------------------------------------------------

  #wall(from, dir, reach) {
    const hit = this.world.game.physics.world.castRayAndGetNormal(new RAPIER.Ray(from, dir), reach, true, undefined, PAST_ANIMALS, this.world.walker.collider);
    return hit && { t: hit.timeOfImpact, normal: hit.normal };
  }
  /** The first wall or person on a line. */
  #trace(from, dir, reach) {
    const out = this.#wall(from, dir, reach) || { t: reach }, h = dir.x ** 2 + dir.z ** 2;
    if (h < 1e-4) return out;
    for (const c of this.world.crowd.list) {
      if (c.mode === 'down' || c.role === 'contact') continue;
      const b = c.person, dx = b.position.x - from.x, dz = b.position.z - from.z, t = (dx * dir.x + dz * dir.z) / h;
      if (t < 0 || t > out.t || Math.abs(dx * dir.z - dz * dir.x) / Math.sqrt(h) > 0.27) continue;
      const y = (from.y + dir.y * t - b.position.y) / b.scale, top = 1.78 - 0.5 * b.crouch - (b.act === 'cower' ? 0.75 : 0);
      if (y < 0 || y > top || this.quiet(b.position.x, b.position.z)) continue;
      Object.assign(out, { t, person: c, head: y > top - 0.27, normal: null });
    }
    return out;
  }
  /** Nothing solid between two people. */
  clear(a, b, low = 1.35, high = 1.35) {
    const from = { x: a.x, y: a.y + low, z: a.z }, d = { x: b.x - a.x, y: b.y + high - a.y - low, z: b.z - a.z };
    return !this.world.game.physics.world.castRay(new RAPIER.Ray(from, d), 0.97, true, undefined, PAST_ANIMALS, this.world.walker.collider, this.world.onFoot ? undefined : this.world.game.vehicle.body);
  }

  // --- Other people -------------------------------------------------------

  hit(c, damage, from, at, fist = false) {
    const b = c.person;
    if (c.mode === 'down') return;
    if (this.quiet(b.position.x, b.position.z)) return;
    c.hp -= damage; b.hurt = 1; b.act = null;
    if (at) this.effects.cloth(at);
    this.lastHit = 0.18; if (c.hp <= 0) this.lastFall = 0.32;
    this.world.game.emit('cue', { kind: c.hp <= 0 ? 'felled' : 'tick', distance: 0, pan: 0, pitch: 1 });
    const kind = c.role;
    c.awake = true; c.seen = 1;
    if (c.mode === 'dazed') b.fallen = false;
    if (c.hp <= 0) {
      c.mode = 'down'; c.timer = 30;
      b.back = Math.abs(wrap(Math.atan2(from.x - b.position.x, from.z - b.position.z) - b.yaw)) < 1.57;
      b.fallen = true; b.aiming = b.guard = false; b.crouch = 0;
      this.world.sound('fall', b.position);
      if (kind === 'enemy' && c.gang) c.loot = { money: 60 + Math.round(Math.random() * 14) * 10, weapon: b.weapon };
      if (kind === 'police' && b.weapon) c.loot = { money: 0, weapon: b.weapon };
      this.world.onKill?.(c);
    }
    if (kind === 'police') this.crime(c.hp <= 0 ? 1 : 0.6, true);
    else if (!kind) {
      this.crime(c.hp <= 0 ? 1 : 0.35);
      // Some hit back when it is only fists.
      if (c.mode !== 'down') { if (fist && !lady(b.kind) && b.kind !== 'topi' && Math.random() < 0.45) this.anger(c); else { c.mode = 'flee'; c.timer = 14; c.fear = { x: from.x, z: from.z }; } }
      if (!fist || c.mode === 'down') this.world.crowd.scare(from.x, from.z, 22);
    }
  }
  anger(c) { Object.assign(c, { role: 'enemy', mode: 'stand', awake: true, seen: 1, brawler: true }); c.person.act = null; }

  /** Opponents within earshot wake up. */
  alarm(p, r) { this.world.crowd.near(p.x, p.z, r, (c) => { if (c.role === 'enemy') c.awake = true; }); }

  /** Only counts when somebody sees it. */
  crime(amount, sure = false) {
    if (!sure) { let seen = false; const p = this.world.position; this.world.crowd.near(p.x, p.z, 40, (c) => { if (c.mode !== 'down' && c.role !== 'enemy') seen = true; }); if (!seen) return; }
    const before = this.wanted;
    this.heat = Math.min(5.9, this.heat + amount);
    this.unseen = 0;
    this.known = { x: this.world.position.x, z: this.world.position.z };
    if (this.wanted > before) { this.world.sound('siren', this.world.position); this.spawnTimer = Math.min(this.spawnTimer, 3); }
  }
  clearWanted() {
    this.heat = 0;
    for (const c of this.fighters) if (c.role === 'police') this.#release(c);
  }
  /** The player is suddenly somewhere else: nobody sees them any more. */
  lose() { for (const c of this.fighters) { c.sees = false; c.seen = 0; c.think = 0.3; if (c.role === 'enemy') c.awake = false; } }
  /** Turns a fighter back into somebody who walks along the street. */
  #release(c) {
    const n = this.world.streets.nearest(c.person.position.x, c.person.position.z);
    Object.assign(c, { role: null, mode: 'walk', from: n, to: n.links[0]?.to ?? n });
    Object.assign(c.person, { weapon: null, aiming: false, guard: false, crouch: 0 });
  }

  #police(dt) {
    const { world } = this, level = this.wanted;
    if (!level) { this.heat = Math.max(0, this.heat - dt * 0.012); return; }
    const p = world.position, list = this.fighters.filter((c) => c.role === 'police');
    if (list.some((c) => c.sees) || world.patrol.sees) { this.unseen = 0; this.known = { x: p.x, z: p.z }; }
    else if ((this.unseen += dt) > 8 + level * 3) { this.heat = level - 1 + 0.4; this.unseen = 6; if (level === 1) { this.clearWanted(); world.game.hud.toast('The police have lost you'); return; } }
    for (const c of list) if (flat(c.person.position, p) > 135) world.crowd.remove(c);
    if ((this.spawnTimer -= dt) > 0 || list.length >= POLICE[level]) return;
    this.spawnTimer = 2.2;
    const far = world.onFoot ? 0 : 25, near = world.streets.around(p.x, p.z, 85 + far).filter((n) => flat(n, p) > 42 + far && !this.quiet(n.x, n.z)
      // Out of sight, they search where the player was last seen.
      && (this.unseen < 4 || !this.known || flat(n, this.known) < 80));
    for (let i = 0; i < 8; i++) {
      const n = near[Math.floor(Math.random() * near.length)];
      if (!n || world.visible(n.x, n.z, 120)) continue;
      const c = world.crowd.add('police', n.x, n.z, { role: 'police', hp: 70, weapon: level < 2 ? null : level > 3 && Math.random() < 0.6 ? (Math.random() < 0.5 ? 'rifle' : 'shotgun') : 'pistol' });
      Object.assign(c, { awake: true, seen: 0 });
      return;
    }
  }

  /** One decision and one step of an opponent. */
  #fight(c, dt) {
    const { world } = this, b = c.person, p = world.position, dx = p.x - b.position.x, dz = p.z - b.position.z, d = Math.hypot(dx, dz), arrest = c.role === 'police' && this.wanted < 2;
    const gun = arrest ? null : b.weapon, spec = gun && WEAPONS[gun], to = Math.atan2(dx, dz);
    c.cool = (c.cool ?? 0.5) - dt; c.plan = (c.plan ?? 0) - dt; c.busy = (c.busy ?? 0) - dt;
    if ((c.think = (c.think ?? 0) - dt) <= 0) {
      c.think = 0.2 + Math.random() * 0.12;
      c.sees = d < 75 && !this.isHidden && this.clear(b.position, p, 1.4 - 0.5 * b.crouch, 1.2 - 0.4 * world.player.crouch);
      if (c.sees && !c.awake && d < 22 && Math.abs(wrap(to - b.yaw)) < 1.3) { c.awake = true; this.alarm(b.position, 18); }
      c.seen = c.sees ? (c.seen ?? 0) + 0.25 : Math.max(0, (c.seen ?? 0) - 0.12);
    }
    if (!c.awake) { b.speed *= 0.8; return; }
    if (c.brawler && (d > 40 || this.dead)) { this.#release(c); return; }
    if (this.dead) { b.aiming = b.guard = false; b.speed *= 0.9; return; }
    let goal = null, pace = 3.6, crouch = 0;
    if (c.flank && this.#flank(c, p, d, dt)) { goal = c.flank.path[0]; pace = 4.7; }
    else
    if (!gun) {
      // Bare hands: run up and swing.
      b.aiming = false; b.guard = d < 4;
      if (arrest && d < 1.7 && world.onFoot && !this.isQuiet) { c.hold = (c.hold ?? 0) + dt; if (c.hold > 1.3) { world.fall('police'); return; } } else c.hold = 0;
      if (d > 1.15) { goal = c.sees ? p : this.#way(c, c.role === 'police' ? this.known ?? p : p); pace = 4.7; }
      else if (!arrest && c.cool <= 0) { c.cool = 0.75 + Math.random() * 0.7; b.punch = 1; b.punchSide = !b.punchSide; if (Math.random() < 0.7) { world.sound('punch', b.position); this.hurt(8, b.position); } }
    } else if (!c.sees && c.busy <= 0) { b.aiming = false; goal = this.#way(c, c.role === 'police' ? this.known ?? p : p); }
    else {
      const range = Math.min(28, spec.reach * 0.5);
      b.aiming = c.sees; b.pitch = Math.atan2(p.y + 1.1 - b.position.y - 1.35, d);
      if (c.spot) { goal = c.spot; if (flat(b.position, c.spot) < 0.5) { if (c.hide > 0) { c.hide -= dt; crouch = 1; goal = null; b.aiming = false; c.busy = 0.3; } else if (c.peek) { c.spot = c.peek; c.peek = null; } else c.spot = null; } }
      else if (d > range) goal = p;
      else if (c.plan <= 0 && c.sees) { c.plan = 2.5 + Math.random() * 3; this.#cover(c, p); }
      if (c.sees && c.seen > 0.7 && c.cool <= 0 && !this.isQuiet && !this.quiet(b.position.x, b.position.z)) this.#shoot(c, spec, gun, d);
    }
    b.crouch += (crouch - b.crouch) * Math.min(1, 9 * dt);
    const v = c.velocity;
    let vx = 0, vz = 0;
    if (goal) { const gx = goal.x - b.position.x, gz = goal.z - b.position.z, g = Math.hypot(gx, gz) || 1; vx = (gx / g) * pace; vz = (gz / g) * pace; }
    // Nobody stands inside somebody else.
    world.crowd.near(b.position.x, b.position.z, 0.9, (o) => { if (o === c || o.mode === 'down') return; const q = o.person.position, k = flat(q, b.position) || 0.1; vx += ((b.position.x - q.x) / k) * (0.9 - k) * 4; vz += ((b.position.z - q.z) / k) * (0.9 - k) * 4; });
    v.x += (vx - v.x) * Math.min(1, 9 * dt); v.z += (vz - v.z) * Math.min(1, 9 * dt);
    const speed = Math.hypot(v.x, v.z);
    if (speed > 0.15) {
      const step = { x: v.x / speed, y: 0, z: v.z / speed }, wall = c.sees && !c.spot ? null : this.#wall({ x: b.position.x, y: b.position.y + 0.9, z: b.position.z }, step, 0.45);
      if (!wall) { b.position.x += v.x * dt; b.position.z += v.z * dt; } else { const into = v.x * wall.normal.x + v.z * wall.normal.z; b.position.x += (v.x - wall.normal.x * into) * dt; b.position.z += (v.z - wall.normal.z * into) * dt; c.spot = null; }
      b.position.y = world.game.level.terrain.heightAt(b.position.x, b.position.z);
    }
    const look = b.aiming || b.guard || speed < 0.4 ? to : Math.atan2(v.x, v.z);
    b.yaw += wrap(look - b.yaw) * Math.min(1, 9 * dt);
    b.speed = speed * (Math.cos(Math.atan2(v.x, v.z) - b.yaw) < -0.3 ? -1 : 1);
  }

  /** Along the streets to a place that is out of sight. */
  #way(c, target) {
    const b = c.person.position;
    if (!c.path || c.plan <= 0) {
      c.plan = 2 + Math.random();
      const { streets } = this.world, a = streets.nearest(b.x, b.z), z = streets.nearest(target.x, target.z);
      c.path = (a && z && streets.route(a, z)) || [];
      if (c.path.length > 1) c.path.shift();
    }
    while (c.path.length && flat(c.path[0], b) < 1.4) c.path.shift();
    return c.path[0] ?? (flat(target, b) > 2 ? target : null);
  }

  /**
   * Every few seconds one of a group leaves the firing line and comes through the side streets from
   * beside or behind the player, while the others keep shooting.
   */
  #tactics(dt) {
    if ((this.tactic = (this.tactic ?? 3) - dt) > 0) return;
    this.tactic = 2.5 + Math.random() * 2;
    const { world } = this, p = world.position, { streets } = world, group = this.fighters.filter((c) => c.awake && c.person.weapon && flat(c.person.position, p) < 60 && !(c.role === 'police' && this.wanted < 2));
    if (this.dead || group.length < 2 || group.filter((c) => c.flank).length >= Math.floor(group.length / 2)) return;
    // Whoever is not in a duel right now goes.
    const c = group.filter((o) => !o.flank && !o.boss && flat(o.person.position, p) > 9).sort((a, b) => (a.seen ?? 0) - (b.seen ?? 0))[0];
    if (!c) return;
    const b = c.person.position, front = Math.atan2(b.x - p.x, b.z - p.z), side = Math.random() < 0.5 ? 1 : -1;
    for (const turn of [1.9, -1.9, 2.7, -1.3, 1.3]) {
      const a = front + turn * side, r = 11, to = streets.around(p.x + Math.sin(a) * r, p.z + Math.cos(a) * r, 9).filter((n) => flat(n, p) > 6 && !this.quiet(n.x, n.z)).sort((m, n) => flat(m, { x: p.x + Math.sin(a) * r, z: p.z + Math.cos(a) * r }) - flat(n, { x: p.x + Math.sin(a) * r, z: p.z + Math.cos(a) * r }))[0], from = streets.nearest(b.x, b.z);
      if (!to || !from) continue;
      // The open ground in front of the player costs more than a way around the block.
      const path = streets.route(from, to, (n) => { const d = flat(n, p), k = Math.cos(Math.atan2(n.x - p.x, n.z - p.z) - front); return d < 9 ? 6 : k > 0.75 ? 3 : 1; });
      if (!path || path.length < 3 || path.length > 45) continue;
      path.shift(); c.flank = { path, left: 14 }; c.spot = null;
      return;
    }
  }
  /** On the way around; false when there or when it makes no sense any more. */
  #flank(c, p, d, dt) {
    const f = c.flank, b = c.person;
    while (f.path.length && flat(f.path[0], b.position) < 1.4) f.path.shift();
    if ((f.left -= dt) < 0 || !f.path.length || flat(f.path.at(-1), p) > 26 || (c.sees && d < 7)) { c.flank = null; c.busy = 0; c.seen = Math.max(c.seen ?? 0, 0.6); return false; }
    b.aiming = false;
    return true;
  }

  /** Looks for a place close by that the player cannot see, otherwise steps aside. */
  #cover(c, p) {
    const b = c.person.position, start = Math.random() * 6.28;
    let aside = null;
    for (let i = 0; i < 9; i++) {
      const a = start + i * 0.7, r = 2 + (i % 3) * 2, s = { x: b.x + Math.sin(a) * r, y: b.y, z: b.z + Math.cos(a) * r };
      s.y = this.world.game.level.terrain.heightAt(s.x, s.z);
      if (!this.clear(b, s, 0.8, 0.8)) continue;
      if (!this.clear(s, p, 0.75, 1.3)) { c.spot = s; c.hide = 0.9 + Math.random() * 1.6; c.peek = { x: b.x, y: b.y, z: b.z }; return; }
      if (i < 3) aside = s;
    }
    if (aside && Math.random() < 0.6) { c.spot = aside; c.hide = 0; c.peek = null; }
  }

  #shoot(c, s, gun, d) {
    const { world } = this, b = c.person, p = world.position;
    c.burst = (c.burst ?? s.burst) - 1;
    c.cool = c.burst > 0 ? Math.max(s.rate, 0.16) : 1.1 + Math.random() * 1.1;
    if (c.burst <= 0) c.burst = s.burst;
    b.recoil = 1;
    const muzzle = { x: b.position.x + Math.sin(b.yaw) * 0.75, y: b.position.y + 1.4 - 0.4 * b.crouch, z: b.position.z + Math.cos(b.yaw) * 0.75 };
    // Fair opponents: they miss more from afar, at a runner, at a rider, and right after spotting someone.
    const chance = Math.max(0.05, (gun === 'shotgun' ? 0.75 - d * 0.024 : 0.5 - d * 0.007) - Math.min(0.28, Math.abs(world.speed) * 0.045) - (c.seen < 1.6 ? 0.15 : 0) - world.player.crouch * 0.1);
    const hit = Math.random() < chance, miss = hit ? 0.12 : 0.9, end = { x: p.x + (Math.random() - 0.5) * 2 * miss, y: p.y + 1.15 + (Math.random() - 0.4) * miss, z: p.z + (Math.random() - 0.5) * 2 * miss };
    if (!hit) { const k = 1.5; end.x += (p.x - muzzle.x) * (k - 1); end.z += (p.z - muzzle.z) * (k - 1); }
    this.effects.tracer(muzzle, end); this.effects.flash(muzzle);
    world.sound(gun, muzzle);
    if (hit) this.hurt(s.npc, b.position);
    world.crowd.scare(b.position.x, b.position.z, 30);
  }

  step(dt) {
    const { world } = this, p = world.position;
    this.calm += dt;
    if (!this.dead && this.calm > 6 && this.health < 50) this.health = Math.min(50, this.health + dt * 5);
    if (world.danger && (world.danger.left -= dt) < 0) world.danger = null;
    if (!world.onFoot) this.isQuiet = this.quiet(p.x, p.z);
    this.lastFall = Math.max(0, (this.lastFall ?? 0) - dt);
    this.lastHit = Math.max(0, (this.lastHit ?? 0) - dt);
    this.#police(dt);
    this.#tactics(dt);
    for (const c of this.fighters) this.#fight(c, dt);
    if (world.onFoot && !this.dead) world.crowd.near(p.x, p.z, 1.6, (c) => { if (c.mode === 'down' && c.loot) this.#collect(c); });
  }

  #collect(c) {
    const { money, weapon } = c.loot, got = [];
    c.loot = null; c.person.weapon = null;
    if (money) { this.world.earn(money); got.push(`Rs ${money}`); }
    if (weapon) { const n = Math.ceil(WEAPONS[weapon].mag * 0.8); this.give(weapon, n); got.push(`${WEAPONS[weapon].name}, ${n} rounds`); }
    this.world.sound('pick', c.person.position);
    this.world.game.hud.toast(got.join('   '));
  }

  frame(dt) { this.effects.update(dt, this.world.game.engine.renderer.domElement.height); }
  dispose() { this.effects.dispose(); }
}
