import * as THREE from 'three';
import { RAPIER } from '../core/physics.js';
import { Bodies, Person, dress } from '../people/bodies.js';
import { Walker } from '../people/walker.js';
import { FootCamera } from '../people/footCamera.js';
import { loadModel } from '../core/models.js';
import { Crowd } from './crowd.js';
import { Animals } from './animals.js';
import { Traffic, beside } from './traffic.js';
import { Patrol } from './patrol.js';
import { VEHICLES } from '../vehicle/tuning.js';
import { Combat } from './combat.js';
import { Story } from './story.js';
import { Crashes } from './crashes.js';
import { Day } from './day.js';
import { CLOTHES } from './places.js';
import { loadWorld, saveWorld } from '../core/storage.js';

const WALK = 1.7, RUN = 5.4, CROUCH = 1.2;

/** The open world: the player on foot, and everything that lives in the city around them. */
export class OpenWorld {
  static async create(game) {
    // Both bikes are loaded now, so that taking one in the street does not wait for a download.
    const [bodies] = await Promise.all([Bodies.load(game.level.env), loadModel('motorbike'), loadModel('scooter')]);
    bodies.near = 7 + 14 * game.engine.quality.scatter;
    const world = new OpenWorld(game, bodies);
    world.traffic = await Traffic.create(world);
    game.engine.scene.add(world.traffic.fleet.group);
    world.crowd = new Crowd(world);
    world.animals = new Animals(world);
    world.combat = new Combat(world);
    world.combat.select(world.purse.weapon);
    world.story = new Story(world);
    world.day = new Day(game, world.purse.hour);
    world.dressPlayer();
    game.engine.scene.add(world.combat.effects.group, world.story.shafts);
    return world;
  }

  constructor(game, bodies) {
    this.game = game;
    this.purse = loadWorld();
    this.bodies = bodies;
    this.player = bodies.add(new Person('jacket', { colors: dress('jacket', () => 0.35, { Shirt: [0.42, 0.4, 0.36, 0], Trim: [0.045, 0.06, 0.055, 0], Trousers: [0.045, 0.06, 0.11, 0], Shoes: [0.3, 0.29, 0.27, 0] }) }));
    this.walker = new Walker(game.physics.world, this.player);
    this.camera = new FootCamera(game.engine.camera);
    this.move = new THREE.Vector3();
    this.ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    game.engine.scene.add(bodies.group);
    this.onFoot = true;
    this.crashes = new Crashes(this);
    this.patrol = new Patrol(this);
    this.downed = 0;
  }

  /** Where the player is, on foot or riding. */
  get position() { return this.onFoot ? this.walker.position : this.game.vehicle.position; }
  get speed() { return this.onFoot ? this.player.speed : this.game.vehicle.speed; }

  start() {
    const { terrain } = this.game.level, room = this.purse.room && this.story.shops.find((s) => s.id === 'room'), spawn = room ? { ...room, yaw: this.game.level.nearestRoad(room).yaw } : this.game.level.spawn;
    if (room) this.game.respawn({ x: room.node.x, z: room.node.z, yaw: spawn.yaw });
    const x = spawn.x + Math.cos(spawn.yaw) * 1.3, z = spawn.z - Math.sin(spawn.yaw) * 1.3;
    this.#stand(x, terrain.heightAt(x, z) + 0.05, z, spawn.yaw);
  }

  /** At the edge of the map: back to the closest street. */
  turnBack() {
    const n = this.game.level.nearestRoad(this.walker.position);
    this.#stand(n.x, this.game.level.terrain.heightAt(n.x, n.z) + 0.05, n.z, n.yaw);
  }

  /** What a change of the graphics settings has to keep. */
  save() { const p = this.walker.position; return { onFoot: this.onFoot, health: this.combat.health, heat: this.combat.heat, paint: this.paint, x: p.x, y: p.y, z: p.z, yaw: this.camera.yaw }; }
  restore({ onFoot, health, heat, paint, x, y, z, yaw }) {
    Object.assign(this.combat, { health, heat });
    this.paint = paint;
    if (paint) this.game.visual.setPaint(paint);
    if (onFoot) this.#stand(x, y + 0.05, z, yaw); else this.#mount(true);
  }

  #stand(x, y, z, yaw) {
    this.onFoot = true;
    this.walker.setActive(true);
    this.walker.place(x, y, z, yaw);
    this.camera.yaw = yaw;
    this.first = true;
    this.game.visual?.setRider(false);
    this.#hold();
  }

  setHour(hour) { this.day.hour = hour; this.day.apply(); this.day.timer = 1; }

  /** One quiet sound for each foot that comes down. */
  #steps() {
    const { player } = this, side = Math.cos(player.phase) > 0;
    if (this.onFoot && side !== this.stepSide && Math.abs(player.speed) > 0.8 && !player.air) this.sound('step', player.position);
    this.stepSide = side;
  }

  dressPlayer() {
    const [, , Shirt, Trim, Trousers] = CLOTHES[this.purse.clothes ?? 0];
    this.player.colors = dress('jacket', () => 0.35, { Shirt: Trim, Trim: Shirt, Trousers, Shoes: [0.3, 0.29, 0.27, 0] });
  }

  earn(money) { this.purse.money = Math.max(0, this.purse.money + money); this.keep(); }
  keep() { saveWorld(this.purse); }

  /** A sound somewhere in the street, heard from the camera. */
  sound(kind, at, pitch = 1) {
    const { position: e } = this.game.engine.camera, dx = at.x - e.x, dz = at.z - e.z, d = Math.hypot(dx, dz), { yaw } = this.camera;
    const heading = this.onFoot ? yaw : this.game.vehicleYaw;
    this.game.emit('cue', { kind, distance: d, pan: d < 1.5 ? 0 : (-(dx * Math.cos(heading) - dz * Math.sin(heading)) / d) * 0.8, pitch });
  }

  /** Out of health, or arrested: the screen goes dark and the player starts again close by. */
  fall(why) {
    const { combat, game } = this;
    if (combat.dead) return;
    if (this.transit) { this.transit = null; this.player.act = null; this.walker.collider.setEnabled(true); }
    combat.dead = 3.2; this.why = why;
    if (!this.onFoot) { const { x, z } = this.#door(1); this.#stand(x, game.vehicle.position.y + 0.1, z, game.vehicleYaw); }
    if (why === 'hospital') { this.player.fallen = true; this.player.back = true; } else this.player.act = 'handsup';
    this.player.aiming = this.player.guard = false;
    game.hud.fade(true, why === 'hospital' ? 'You are hurt' : 'Arrested');
    this.story.fail(why === 'hospital' ? 'You were hurt' : 'You were arrested');
  }
  #wake() {
    const { combat, game, purse } = this, hospital = this.why === 'hospital', { data } = game.level, p = this.walker.position;
    const place = (hospital ? data.hospitals : data.police).filter((h) => !combat.quiet(h.x, h.z)).reduce((a, h) => (Math.hypot(h.x - p.x, h.z - p.z) < Math.hypot(a.x - p.x, a.z - p.z) ? h : a));
    const n = this.streets.nearest(place.x, place.z), cost = Math.min(purse.money, Math.round(Math.min(1500, 100 + purse.money * 0.1) / 10) * 10);
    this.downed = 0;
    combat.dead = 0; combat.health = 100; combat.clearWanted(); combat.lose(); this.patrol.clear();
    Object.assign(this.player, { fallen: false, down: 0, act: null, hurt: 0 });
    game.level.tick(n);
    this.#stand(n.x, game.level.terrain.heightAt(n.x, n.z) + 0.05, n.z, this.camera.yaw);
    game.respawn({ x: n.x + 1.5, z: n.z, yaw: game.level.nearestRoad(n).yaw });
    this.camera.pitch = -0.08;
    this.crowd.refresh(); this.traffic.refresh(); this.animals.refresh();
    this.earn(-cost);
    game.hud.fade(false);
    game.hud.toast(hospital ? `Treated in hospital for Rs ${cost}` : `Released by the police for Rs ${cost}`, 4);
  }

  /** Height of the first solid thing below a point. */
  floorAt(x, y, z) {
    Object.assign(this.ray.origin, { x, y, z });
    Object.assign(this.ray.dir, { x: 0, y: -1, z: 0 });
    const hit = this.game.physics.world.castRay(this.ray, 30, true, undefined, undefined, this.walker.collider, this.game.vehicle.body);
    return hit ? y - hit.timeOfImpact : this.game.level.terrain.heightAt(x, z);
  }

  /** How much of the way between two points is clear, for the camera. */
  free = (from, to, groups) => {
    const dir = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
    const hit = this.game.physics.world.castRay(new RAPIER.Ray(from, dir), 1, true, undefined, groups, this.walker.collider);
    return hit ? hit.timeOfImpact : 1;
  };

  /** Could the player see this place right now? Things appear and vanish only where nobody looks. */
  visible(x, z, far) {
    const { camera } = this.game.engine, dx = x - camera.position.x, dz = z - camera.position.z, d = Math.hypot(dx, dz);
    const f = (this.fwd ??= new THREE.Vector3()).set(0, 0, -1).applyQuaternion(camera.quaternion), l = Math.hypot(f.x, f.z) || 1;
    return d < 12 || (d < far && (dx * f.x + dz * f.z) / (d * l) > 0.5);
  }

  /** Knocked down or off the bike: a flight, a slide, and up again. */
  throwOff(velocity, damage) {
    const { game, walker, player } = this;
    if (this.transit) { this.transit = null; player.act = null; walker.collider.setEnabled(true); }
    game.glide(0.5);
    if (!this.onFoot) { const p = game.vehicle.position; this.#stand(p.x, p.y + 0.75, p.z, game.vehicleYaw); }
    walker.velocity.set(velocity.x, velocity.y, velocity.z); walker.grounded = false;
    player.fallen = true; player.back = Math.random() < 0.5; player.down = Math.max(player.down, 0.35);
    this.downed = 1.5 + Math.min(1.2, damage / 40);
    this.sound('fall', walker.position);
    this.combat.hurt(damage);
  }

  /** A place beside the seat: 1 left, -1 right; `more` metres away from the vehicle. */
  #door(s, more = 0.6) { const { vehicle: v, vehicleYaw: a } = this.game, o = s * ((v.t.cabin ? v.t.halfWidth : 0.25) + more); return new THREE.Vector3(v.position.x + Math.cos(a) * o, v.position.y, v.position.z - Math.sin(a) * o); }

  /** Takes a parked vehicle, or pulls the driver out of a moving one. */
  async #take(item) {
    if (this.taking) return;
    this.taking = true;
    const { game, traffic } = this, id = item.kind.split('_')[0], { x, z } = item.position, { yaw } = item, old = game.vehicle.position, two = item.size.two, stolen = item.kind.endsWith('_rider') || (!two && !item.empty && item.key === undefined), dent = item.dent;
    const left = traffic.park(game.vehicleId, old.x, old.z, game.vehicleYaw, this.paint ?? VEHICLES[game.vehicleId].paint);
    left.empty = true; left.dent = this.crashes.dent;
    if (typeof item.key === 'number') traffic.taken.add(item.key);
    left.hp *= 1 - this.crashes.damage / 100;
    this.paint = item.color;
    const worn = 100 * (1 - item.hp / (two ? 60 : 200)), out = item.size.width / 2 + 0.75;
    traffic.remove(item);
    if (stolen) {
      const c = this.crowd.add(two ? 'jacket' : 'man', x - Math.cos(yaw) * out, z + Math.sin(yaw) * out, { yaw });
      c.from = this.streets.nearest(x, z); c.to = c.from.links[0].to;
      Object.assign(c, { mode: 'flee', timer: 14, fear: { x, z } });
    }
    await game.setVehicle(id);
    game.visual.setPaint(this.paint);
    game.respawn({ x, z, yaw });
    this.crashes.damage = Math.max(0, worn); game.vehicle.fit = 1;
    this.crashes.dent = game.vehicle.t.cabin ? dent : null; game.visual.setDent?.(this.crashes.dent);
    this.#mount();
    this.taking = false;
    this.combat.crime(stolen ? 0.6 : 0.3);
  }

  get streets() { return this.game.level.streets; }

  get canMount() {
    const v = this.game.vehicle.position, p = this.walker.position;
    const { t } = this.game.vehicle;
    return this.onFoot && (t.cabin ? beside(p, v, this.game.vehicleYaw, t.length, t.halfWidth * 2) < 1.3 : Math.hypot(v.x - p.x, v.z - p.z) < 2.4) && Math.abs(v.y - p.y) < 1.5;
  }

  action(name) {
    if (this.combat.dead || this.downed > 0 || this.transit) return true;
    if (name === 'use') { if (this.story.use()) return true; if (this.canMount) this.#mount(); else if (this.bike) this.#take(this.bike); else if (!this.onFoot) this.#dismount(); return true; }
    if (!this.onFoot && name === 'reset') return false;
    if (this.onFoot && name === 'reset') { this.combat.reload(); return true; }
    if (this.onFoot && (name === 'weapon' || name === 'weaponBack')) { this.combat.next(name === 'weapon' ? 1 : -1); return true; }
    if (name === 'crouch' && this.onFoot) { this.crouched = !this.crouched; return true; }
    return this.onFoot && name === 'camera';
  }

  /** Walks the body over to the saddle, or down from it, before the change. */
  #move(on, to, done) {
    const { player, game } = this, from = player.position.clone();
    this.transit = { t: 0, seconds: on ? 0.55 : 0.42, from, to, yaw: player.yaw, on, done };
    const side = (from.x - to.x) * Math.cos(game.vehicleYaw) - (from.z - to.z) * Math.sin(game.vehicleYaw);
    player.swingSide = side < 0 ? -1 : 1;
    Object.assign(player, { aiming: false, guard: false, speed: 0, weapon: null });
  }
  #transit(dt) {
    const { transit: m, player, game } = this;
    if (!m) return;
    m.t = Math.min(1, m.t + dt / m.seconds);
    const k = m.t * m.t * (3 - 2 * m.t), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    player.position.lerpVectors(m.from, m.to, k);
    player.position.y += Math.sin(k * Math.PI) * 0.22;
    player.yaw = m.yaw + wrap(game.vehicleYaw - m.yaw) * Math.min(1, k * 1.6);
    if (game.vehicle.t.cabin) player.speed = m.on ? 1.8 : 1.2; else player.act = (m.on ? k > 0.7 : k < 0.25) ? 'ride' : 'swing';
    if (m.t >= 1) { this.transit = null; player.act = null; m.done(); }
  }
  /** Where the body is while it sits on the bike. */
  get seat() { const { vehicle, vehicleYaw: a } = this.game, p = vehicle.position; return new THREE.Vector3(p.x - Math.sin(a) * 0.22, p.y + 0.02, p.z - Math.cos(a) * 0.22); }

  /** Gets on; `quick` skips the movement. */
  #mount(quick = false) {
    const sit = () => { this.#sit(); };
    this.game.vehicle.down = 0;
    if (quick || this.game.frozen) { sit(); return; }
    this.walker.collider.setEnabled(false);
    this.game.visual.setRider(false);
    if (!this.game.vehicle.t.cabin) { this.#move(true, this.seat, sit); return; }
    // In through the closer door.
    const p = this.walker.position, [a, b] = [this.#door(1, 0.05), this.#door(-1, 0.05)];
    this.sound('door', p);
    this.#move(true, a.distanceTo(p) < b.distanceTo(p) ? a : b, sit);
  }
  #sit() {
    this.game.glide(0.6);
    this.onFoot = false;
    this.crouched = false;
    this.game.vehicle.down = 0;
    this.walker.setActive(false);
    this.game.visual.setRider(true);
    this.game.camera.snap(this.game.vehicle.position, this.game.vehicleYaw);
  }

  #dismount() {
    const { vehicle, vehicleYaw: yaw } = this.game;
    if (Math.abs(vehicle.speed) > 3.5) { this.game.hud.toast('Slow down to get off'); return; }
    // To the left, or to the right when a wall stands there.
    const p = vehicle.position, from = { x: p.x, y: p.y + 1, z: p.z }, { cabin, halfWidth } = vehicle.t, near = cabin ? halfWidth + 0.55 : 0.85, at = (s) => ({ x: p.x + Math.cos(yaw) * s, y: p.y + 1, z: p.z - Math.sin(yaw) * s });
    const clear = (s) => { const to = at(s), hit = this.game.physics.world.castRay(new RAPIER.Ray(from, { x: to.x - from.x, y: 0, z: to.z - from.z }), 1.4, true, undefined, undefined, this.walker.collider, vehicle.body); return !hit; };
    const [one, two] = cabin ? [-near, near] : [near, -near], s = clear(one) ? one : clear(two) ? two : 0;
    if (cabin && !s) { this.game.hud.toast('No room to open the door'); return; }
    if (cabin) this.sound('door', p);
    const to = at(s), y = this.floorAt(to.x, to.y + (s ? 0 : 0.6), to.z) + 0.05, view = this.game.camera.yaw + (this.game.camera.sway ?? 0);
    const seat = cabin ? this.#door(Math.sign(s), 0.05) : this.seat, land = () => { this.walker.collider.setEnabled(true); this.#hold(); };
    this.#stand(to.x, y, to.z, yaw);
    this.camera.yaw = view;
    if (this.game.frozen) return;
    this.walker.collider.setEnabled(false);
    this.player.position.copy(seat);
    this.#move(false, new THREE.Vector3(to.x, y, to.z), land);
    this.game.glide(0.55);
  }

  /** The weapon comes back into the hand. */
  #hold() { this.combat.select(this.purse.weapon); }

  tick(dt, input) {
    const { player, walker, camera, combat } = this;
    if (combat.dead) { if ((combat.dead -= dt) <= 0) this.#wake(); else walker.step(dt, this.move.set(0, 0, 0)); }
    else if (this.transit) camera.look(input.lookX, input.lookY);
    else if (this.onFoot && this.downed > 0) {
      camera.look(input.lookX, input.lookY);
      this.downed -= dt;
      const { velocity: v } = walker, slide = walker.grounded ? Math.exp(-0.6 * dt * 12) : 1;
      walker.step(dt, this.move.set(v.x * slide, 0, v.z * slide), { face: player.yaw });
      if (this.downed <= 0) player.fallen = false;
    } else if (this.onFoot) {
      const help = this.#aimHelp(dt, input);
      camera.look(input.lookX * help, input.lookY * help);
      const f = input.throttle - input.brake, l = input.steer, size = Math.min(1, Math.hypot(f, l)), s = Math.sin(camera.yaw), c = Math.cos(camera.yaw);
      player.crouch += ((this.crouched ? 1 : 0) - player.crouch) * (1 - Math.exp(-10 * dt));
      combat.control(dt, input);
      const pace = this.crouched ? CROUCH : combat.zoom ? WALK : input.run ? RUN : WALK + 1.1, k = size ? (pace * size) / Math.hypot(f, l) : 0;
      this.move.set((s * f + c * l) * k, 0, (c * f - s * l) * k);
      walker.step(dt, this.move, { jump: input.drift && !this.crouched, face: combat.facing ? camera.yaw : null, turn: combat.facing ? 22 : 12 });
      if (combat.dead) player.aiming = false;
    }
    this.bike = this.onFoot && !this.canMount ? this.traffic.rideNear(walker.position) : null;
    if (this.game.honking) this.#honk(dt); else this.honkTimer = 0;
    this.traffic.fleet.remember();
    this.traffic.step(dt);
    this.patrol.step(dt);
    this.crashes.step(dt);
    this.crowd.step(dt);
    this.animals.step(dt);
    combat.step(dt);
    this.story.step(dt);
    this.#collisions();
  }

  /** Gamepad only: near an opponent the view slows down and settles on them a little. */
  #aimHelp(dt, input) {
    const { camera, combat } = this;
    if (!input.pad || !combat.zoom || this.game.settings.aimHelp === false) { this.settled = 0; return 1; }
    const eye = this.game.engine.camera.position;
    let best = null, near = 0.16;
    for (const c of combat.fighters) {
      const q = c.person.position, dx = q.x - eye.x, dz = q.z - eye.z, d = Math.hypot(dx, dz);
      if (d > 60 || d < 1.5) continue;
      const a = Math.atan2(Math.sin(Math.atan2(dx, dz) - camera.yaw), Math.cos(Math.atan2(dx, dz) - camera.yaw)), b = Math.atan2(q.y + 1.2 - 0.4 * c.person.crouch - eye.y, d) - camera.pitch, off = Math.hypot(a, b);
      if (off < near && combat.clear(this.walker.position, q)) { near = off; best = { a, b }; }
    }
    if (!best) return 1;
    // Strong for the first moment of aiming, then only a hint.
    this.settled = Math.min(1, (this.settled ?? 0) + dt * 1.8);
    const pull = 1 - Math.exp(-(10 - 7.5 * this.settled) * dt);
    camera.yaw += best.a * pull; camera.pitch += best.b * pull;
    return 0.55;
  }

  /** People in the way step aside, and those who drive ahead make room or answer. */
  #honk(dt) {
    if ((this.honkTimer = (this.honkTimer ?? 0) - dt) > 0) return;
    this.honkTimer = 0.35;
    const p = this.game.vehicle.position, yaw = this.game.vehicleYaw, reach = 12 + Math.abs(this.speed) * 1.3;
    this.crowd.makeWay(p, yaw, reach);
    this.animals.makeWay(p, yaw, reach);
    this.traffic.makeWay(p, yaw, reach + 8);
  }

  /** People hit by the player's bike fall over. */
  #collisions() {
    const v = this.game.vehicle, speed = Math.abs(v.speed);
    if (this.onFoot || this.combat.isQuiet) return;
    const { cabin, length = 1.9, halfWidth } = v.t;
    if (speed < 4) { if (speed > 0.8) this.crowd.makeWay(v.position, this.game.vehicleYaw, length / 2 + 0.95); return; }
    this.crowd.near(v.position.x, v.position.z, cabin ? length / 2 + 0.8 : 0.95, (c) => {
      if (c.mode === 'down' || (cabin && beside(c.person.position, v.position, this.game.vehicleYaw, length, halfWidth * 2) > 0.3)) return;
      this.combat.hit(c, speed * 9, v.position, null);
      this.sound('fall', v.position);
    });
  }

  frame(dt, alpha) {
    const { player, walker, camera, game } = this;
    if (this.onFoot) {
      if (this.transit) this.#transit(dt); else player.position.lerpVectors(walker.previous, walker.position, alpha);
      camera.update(dt, player.position, { aiming: this.combat.zoom && !this.combat.dead, crouch: player.crouch, speed: Math.abs(player.speed), land: player.land }, this.free, this.first);
      this.first = false;
    }
    player.animate(dt);
    this.bodies.update(game.engine.camera, alpha);
    this.traffic.fleet.update(game.engine.camera, alpha);
    this.combat.frame(dt);
    this.day.update(dt, this.onFoot ? player.position : game.pose.position, !this.onFoot);
    this.purse.hour = this.day.hour;
    this.#steps();
    this.story.frame();
  }

  get hint() {
    if (this.combat.zoom || this.combat.dead) return null;
    if (this.story.hint) return this.story.hint;
    if (this.downed > 0 || this.transit) return null;
    if (this.canMount) return ['use', `${this.game.vehicle.t.cabin ? 'Drive' : 'Ride'} your ${VEHICLES[this.game.vehicleId].label.toLowerCase()}`];
    return this.bike ? ['use', `Take the ${VEHICLES[this.bike.kind.split('_')[0]].label.toLowerCase()}`] : null;
  }

  dispose() {
    this.game.engine.scene.remove(this.bodies.group, this.traffic.fleet.group, this.combat.effects.group, this.story.shafts);
    this.keep();
    this.day.dispose();
    this.story.dispose();
    this.combat.dispose();
    this.crowd.dispose();
    this.animals.dispose();
    this.traffic.dispose();
    this.walker.dispose();
    this.bodies.dispose();
    this.game.visual?.setRider(true);
  }
}
