import * as THREE from 'three';
import { RAPIER } from '../core/physics.js';
import { VEHICLES } from '../vehicle/tuning.js';

const MASS = { motorbike: 150, scooter: 120, superbike: 190, supercar: 1250, taxi: 620, micro: 1100, truck: 2400, jeep: 900, police: 900 };
const NEAR = 7.5, THROWN = 8; // metres around a vehicle that are checked, m/s lost at once that throw a rider off
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * How two upright boxes seen from above lie to each other. Returns the direction from a to b in which
 * they are closest to touching and the gap along it (negative when they overlap).
 */
function apart(a, b) {
  let gap = -Infinity, nx = 0, nz = 0;
  const dx = b.x - a.x, dz = b.z - a.z;
  for (const yaw of [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2]) {
    const ax = Math.sin(yaw), az = Math.cos(yaw), d = dx * ax + dz * az;
    const reach = (q) => { const c = Math.abs(Math.cos(q.yaw - yaw)), s = Math.abs(Math.sin(q.yaw - yaw)); return q.length * c + q.width * s; };
    const g = Math.abs(d) - reach(a) - reach(b);
    if (g > gap) { gap = g; const s = Math.sign(d) || 1; nx = ax * s; nz = az * s; }
  }
  return { gap, nx, nz };
}

/** Collisions between vehicles, and what they do to riders, drivers and paint. */
export class Crashes {
  constructor(world) {
    this.world = world;
    this.loose = []; // struck vehicles, moved by the physics engine
    this.damage = 0; // of the player's own vehicle, 0..100
    this.own = {}; this.other = {};
    this.up = new THREE.Vector3(); this.fwd = new THREE.Vector3();
  }

  #box(out, position, yaw, length, width) { return Object.assign(out, { x: position.x, z: position.z, yaw, length: length / 2, width: width / 2 }); }
  #velocity(v) { return v.loose ? v.body.linvel() : { x: Math.sin(v.yaw) * v.speed, y: 0, z: Math.cos(v.yaw) * v.speed }; }

  step(dt) {
    const { world } = this, { game } = world, me = game.vehicle;
    this.#settle(dt);
    const items = world.traffic.fleet.items;
    if (!world.onFoot) {
      const t = me.t, box = this.#box(this.own, me.position, game.vehicleYaw, t.length ?? t.wheelBase + t.wheelRadius * 1.6, t.halfWidth * 2);
      if (!world.combat.isQuiet) for (const v of items) if (flat(v.position, me.position) < NEAR && Math.abs(v.position.y - me.position.y) < 2) this.#touch(box, me.velocity, v, dt, true);
      this.#ownCrash(me);
    } else this.#onFoot(items);
    // What was pushed pushes others.
    for (const a of [...this.loose]) if (a.speed > 2.5) {
      const box = this.#box(this.own, a.position, a.yaw, a.size.length, a.size.width);
      for (const v of items) if (v !== a && !v.loose && flat(v.position, a.position) < NEAR) this.#touch(box, a.body.linvel(), v, dt, false);
    }
    if (this.damage > 60 && (this.puff = (this.puff ?? 0) - dt) <= 0) { this.puff = 0.1; const p = me.position; world.combat.effects.smoke({ x: p.x, y: p.y + 0.6, z: p.z }, (this.damage - 60) / 40); }
  }

  /** Two that are about to meet: the struck one leaves its way and becomes a loose body. */
  #touch(box, va, v, dt, mine) {
    const { nx, nz, gap } = apart(box, this.#box(this.other, v.position, v.yaw, v.size.length, v.size.width)), vb = this.#velocity(v);
    const closing = (va.x - vb.x) * nx + (va.z - vb.z) * nz;
    if (closing < (v.racer ? 4.5 : v.size.two ? 1.4 : 2.6) || gap > 0.05 + closing * dt * 1.5 || gap < -0.9) return;
    if (v.loose && v.loose.age < 0.35) return;
    const at = { x: v.position.x - nx * v.size.width * 0.5, y: v.position.y + 0.6, z: v.position.z - nz * v.size.width * 0.5 };
    if (!v.loose) this.strike(v);
    this.#dent(v, at, closing);
    this.#noise(at, closing, { x: -nx, z: -nz });
    if (!mine) return;
    const { combat } = this.world;
    if (v.cop) { if (va.x * nx + va.z * nz > 4) combat.crime(1, true); return; }
    if (v.racer) { v.thrown = false; return; } // they knew what they were getting into
    if (v.thrown) { v.thrown = false; combat.crime(closing > 9 ? 0.8 : 0.35); } else if (closing > 4) combat.crime(0.12);
  }

  /** Hands a vehicle over from its path to the physics engine. */
  strike(v) {
    const { world } = this, { traffic, crowd } = world, { size: s, body, collider } = v, vel = this.#velocity(v), rider = v.kind.endsWith('_rider');
    traffic.moving = traffic.moving.filter((o) => o !== v);
    if (v.key !== undefined) { traffic.parked.delete(v.key); if (typeof v.key === 'number') traffic.taken.add(v.key); v.empty = true; v.key = undefined; }
    v.kind = v.kind.split('_')[0];
    body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    const bike = s.two ? 0.5 : 0; // a narrow foot, so that it falls over
    collider.setHalfExtents({ x: (s.width / 2) * (1 - bike), y: s.two ? 0.5 : s.height / 2 - 0.04, z: s.length / 2 });
    collider.setTranslationWrtParent({ x: 0, y: s.two ? 0.54 : s.height / 2, z: 0 });
    collider.setMass(MASS[v.kind] ?? 700); collider.setFriction(0.55); collider.setRestitution(0.15);
    body.setTranslation({ x: v.position.x, y: v.position.y + 0.06, z: v.position.z }, true);
    body.setLinvel(vel, true); const roll = s.two ? (Math.random() < 0.5 ? 3.4 : -3.4) : 0;
    body.setAngvel({ x: Math.sin(v.yaw) * roll, y: 0, z: Math.cos(v.yaw) * roll }, true);
    body.setLinearDamping(0.25); body.setAngularDamping(0.9);
    v.loose = { age: 0, still: 0, roll };
    v.quaternion = new THREE.Quaternion().copy(body.rotation());
    this.loose.push(v);
    if (this.loose.length > 12) { const old = this.loose.find((o) => o.loose.still > 1 && !world.visible(o.position.x, o.position.z, 90)); if (old) traffic.remove(old); }
    if (!rider || v.runner) { v.empty ||= s.two; return; }
    // The rider comes off, and gets up again unless it was a heavy blow.
    v.empty = v.thrown = true;
    const c = crowd.add('jacket', v.position.x - Math.cos(v.yaw) * 0.9, v.position.z + Math.sin(v.yaw) * 0.9, { yaw: v.yaw });
    c.from = world.streets.nearest(v.position.x, v.position.z); c.to = c.from.links[0].to;
    Object.assign(c, { mode: 'dazed', timer: 2 + Math.random(), grudge: Math.random() < 0.4, fear: { ...world.position } });
    c.person.fallen = true; c.person.back = Math.random() < 0.5;
    v.rider = c;
  }

  #dent(v, at, closing) {
    const { x, z } = at, c = Math.cos(v.yaw), s = Math.sin(v.yaw), dx = x - v.position.x, dz = z - v.position.z, most = v.size.two ? 60 : 200;
    v.hp = Math.max(0, v.hp - closing * (v.size.two ? 3 : 8));
    if (!v.size.two) v.dent = [dx * c - dz * s, 0.65, dx * s + dz * c, Math.min(0.3, (v.dent?.[3] ?? 0) + closing * 0.018)];
    if (v.rider && closing > 11) { const r = v.rider; Object.assign(r, { mode: 'down', timer: 30, hp: 0 }); }
    v.rider = null;
    v.smokes = v.hp < most * 0.35;
  }

  #noise(at, closing, n) {
    const { world } = this;
    world.sound(closing > 5 ? 'crash' : 'bump', at, closing > 11 ? 0.8 : 1);
    if (closing > 3) world.combat.effects.sparks(at, n, Math.min(14, 3 + closing));
    if (closing > 7) world.crowd.scare(at.x, at.z, 9);
  }

  /** What a sudden stop does to the player. */
  #ownCrash(me) {
    const { world } = this, k = me.bump;
    if (k < 2.4 || world.combat.isQuiet) return;
    const p = me.position, soft = me.t.cabin ? 0.45 : 1;
    const cow = world.animals.bumped({ x: p.x + me.bumpX, z: p.z + me.bumpZ });
    if (cow) world.sound('fall', p); else if (!this.loose.some((v) => v.loose.age < 0.05)) this.#noise({ x: p.x + me.bumpX * 0.5, y: p.y + 0.6, z: p.z + me.bumpZ * 0.5 }, k, { x: -me.bumpX, z: -me.bumpZ });
    const was = this.damage;
    if (me.t.cabin && k > 4) { const c = Math.cos(world.game.vehicleYaw), n = Math.sin(world.game.vehicleYaw), x = me.bumpX * c - me.bumpZ * n, z = me.bumpX * n + me.bumpZ * c, w = me.t.halfWidth, l = me.t.length / 2, f = Math.min(w / Math.max(Math.abs(x), 0.01), l / Math.max(Math.abs(z), 0.01)); this.dent = [x * f, 0.65, z * f, Math.min(0.3, (this.dent?.[3] ?? 0) + k * 0.016)]; world.game.visual.setDent(this.dent); }
    this.damage = Math.min(100, this.damage + Math.max(0, k - 2.4) * 2.6 * soft);
    if (was <= 60 && this.damage > 60) world.game.hud.toast(`Your ${VEHICLES[world.game.vehicleId].label.toLowerCase()} is badly damaged. A workshop can repair it`, 4);
    me.fit = 1 - 0.5 * Math.max(0, (this.damage - 40) / 60);
    world.game.emit('rumble', Math.min(1, k / 10));
    if (k > THROWN && !me.t.cabin) {
      me.down = Math.random() < 0.5 ? 1 : -1;
      world.throwOff({ x: me.before.x * 0.6, y: 2.2 + k * 0.08, z: me.before.z * 0.6 }, (k - 6) * 4.2);
    } else { me.wobble = Math.min(1, k / 7); if (k > THROWN) world.combat.hurt((k - 7) * (me.t.cabin ? 1.6 : 3)); }
  }
  repair() { this.damage = 0; this.dent = null; this.world.game.visual.setDent?.(null); this.world.game.vehicle.fit = 1; }

  /** Vehicles that run into the player on foot. */
  #onFoot(items) {
    const { world } = this, p = world.walker.position;
    if (world.downed > 0 || world.transit || world.combat.dead || world.combat.isQuiet || world.settling > 0) return;
    for (const v of items) {
      if (v.speed < 2.6 || flat(v.position, p) > 4 || Math.abs(v.position.y - p.y) > 1.5) continue;
      const dx = p.x - v.position.x, dz = p.z - v.position.z, s = Math.sin(v.yaw), c = Math.cos(v.yaw), ahead = dx * s + dz * c, side = dx * c - dz * s, vel = this.#velocity(v);
      if (Math.abs(side) > v.size.width / 2 + 0.3 || Math.abs(ahead) > v.size.length / 2 + 0.36 || vel.x * dx + vel.z * dz < 0) continue;
      this.#noise({ x: p.x, y: p.y + 0.7, z: p.z }, 4, { x: s, z: c });
      world.throwOff({ x: vel.x * 0.8, y: 1.6 + v.speed * 0.12, z: vel.z * 0.8 }, v.speed * 3.6);
      return;
    }
  }

  /** Loose vehicles slide, roll and come to rest; then their driver goes on, or leaves. */
  #settle(dt) {
    const { world } = this;
    for (const v of [...this.loose]) {
      if (!world.traffic.fleet.items.has(v)) { this.loose = this.loose.filter((o) => o !== v); continue; }
      const { loose: l, body } = v, vel = body.linvel(), spin = body.angvel();
      v.position.copy(body.translation()); v.quaternion.copy(body.rotation());
      this.fwd.set(0, 0, 1).applyQuaternion(v.quaternion); this.up.set(0, 1, 0).applyQuaternion(v.quaternion);
      v.yaw = Math.atan2(this.fwd.x, this.fwd.z); v.speed = Math.hypot(vel.x, vel.z);
      l.age += dt;
      l.still = v.speed < 0.35 && Math.abs(spin.x) + Math.abs(spin.y) + Math.abs(spin.z) < 0.5 ? l.still + dt : 0;
      // Two wheels without a rider do not stay up.
      if (l.roll && l.age < 4 && this.up.y > 0.7) body.setAngvel({ x: this.fwd.x * l.roll, y: spin.y, z: this.fwd.z * l.roll }, true);
      const ground = world.game.level.terrain.heightAt(v.position.x, v.position.z);
      if (v.position.y < ground - 1.5) { world.traffic.remove(v); continue; }
      if (v.smokes && (v.puff = (v.puff ?? 0) - dt) <= 0) { v.puff = 0.16; world.combat.effects.smoke({ x: v.position.x + this.fwd.x * v.size.length * 0.36, y: v.position.y + v.size.height * 0.6, z: v.position.z + this.fwd.z * v.size.length * 0.36 }, 1); }
      if (l.still > (v.racer ? 0.5 : 1.4) && !v.empty && !v.crew) {
        if (this.up.y > 0.93 && v.hp > 0 && (v.racer || Math.random() < 0.75) && this.#driveOn(v)) continue;
        this.#leave(v);
      }
      if (l.still > 45 && !world.visible(v.position.x, v.position.z, 110) || flat(v.position, world.position) > 170) world.traffic.remove(v);
    }
  }

  #driveOn(v) {
    const { world } = this, { traffic } = world;
    if (!traffic.join(v)) return false;
    const { size: s, body, collider } = v;
    body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    collider.setHalfExtents({ x: s.width / 2, y: s.height / 2 - 0.1, z: s.length / 2 });
    collider.setTranslationWrtParent({ x: 0, y: s.height / 2 + 0.1, z: 0 });
    collider.setFriction(0.1);
    Object.assign(v, { speed: 0, pitch: 0, lean: 0, loose: null, quaternion: null });
    this.loose = this.loose.filter((o) => o !== v);
    world.sound('horn', v.position, 0.85);
    return true;
  }

  /** The driver has had enough: out of the door, away or towards the one who did it. */
  #leave(v) {
    const { world } = this, side = v.size.width / 2 + 0.5;
    v.empty = true;
    const c = world.crowd.add('man', v.position.x - Math.cos(v.yaw) * side, v.position.z + Math.sin(v.yaw) * side, { yaw: v.yaw });
    c.from = world.streets.nearest(v.position.x, v.position.z); c.to = c.from.links[0].to;
    if (Math.random() < 0.4 && !world.combat.quiet(v.position.x, v.position.z) && flat(v.position, world.position) < 25) world.combat.anger(c);
    else Object.assign(c, { mode: 'flee', timer: 12, fear: { ...world.position } });
  }
}
