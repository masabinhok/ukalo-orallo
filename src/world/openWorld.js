import * as THREE from 'three';
import { RAPIER } from '../core/physics.js';
import { Bodies, Person, dress } from '../people/bodies.js';
import { Walker } from '../people/walker.js';
import { FootCamera } from '../people/footCamera.js';
import { loadModel } from '../core/models.js';
import { Crowd } from './crowd.js';
import { Traffic } from './traffic.js';

const WALK = 1.7, RUN = 5.4, CROUCH = 1.2;

/** The open world: the player on foot, and everything that lives in the city around them. */
export class OpenWorld {
  static async create(game) {
    // Both bikes are loaded now, so that taking one in the street does not wait for a download.
    const [bodies] = await Promise.all([Bodies.load(game.level.env), loadModel('motorbike'), loadModel('scooter')]);
    const world = new OpenWorld(game, bodies);
    world.traffic = await Traffic.create(world);
    game.engine.scene.add(world.traffic.fleet.group);
    world.crowd = new Crowd(world);
    return world;
  }

  constructor(game, bodies) {
    this.game = game;
    this.bodies = bodies;
    this.player = bodies.add(new Person('jacket', { colors: dress('jacket', () => 0.35, { Shirt: [0.42, 0.4, 0.36, 0], Trim: [0.045, 0.06, 0.055, 0], Trousers: [0.045, 0.06, 0.11, 0], Shoes: [0.3, 0.29, 0.27, 0] }) }));
    this.walker = new Walker(game.physics.world, this.player);
    this.camera = new FootCamera(game.engine.camera);
    this.move = new THREE.Vector3();
    this.ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    game.engine.scene.add(bodies.group);
    this.onFoot = true;
  }

  /** Where the player is, on foot or riding. */
  get position() { return this.onFoot ? this.walker.position : this.game.vehicle.position; }
  get speed() { return this.onFoot ? this.player.speed : this.game.vehicle.speed; }

  start() {
    const { spawn, terrain } = this.game.level, x = spawn.x + Math.cos(spawn.yaw) * 1.3, z = spawn.z - Math.sin(spawn.yaw) * 1.3;
    this.#stand(x, terrain.heightAt(x, z) + 0.05, z, spawn.yaw);
  }

  /** At the edge of the map: back to the closest street. */
  turnBack() {
    const n = this.game.level.nearestRoad(this.walker.position);
    this.#stand(n.x, this.game.level.terrain.heightAt(n.x, n.z) + 0.05, n.z, n.yaw);
  }

  /** What a change of the graphics settings has to keep. */
  save() { const p = this.walker.position; return { onFoot: this.onFoot, x: p.x, y: p.y, z: p.z, yaw: this.camera.yaw }; }
  restore({ onFoot, x, y, z, yaw }) { if (onFoot) this.#stand(x, y + 0.05, z, yaw); else this.#mount(); }

  #stand(x, y, z, yaw) {
    this.onFoot = true;
    this.walker.setActive(true);
    this.walker.place(x, y, z, yaw);
    this.camera.yaw = yaw;
    this.first = true;
    this.game.visual?.setRider(false);
  }

  /** Height of the first solid thing below a point. */
  floorAt(x, y, z) {
    Object.assign(this.ray.origin, { x, y, z });
    Object.assign(this.ray.dir, { x: 0, y: -1, z: 0 });
    const hit = this.game.physics.world.castRay(this.ray, 30, true, undefined, undefined, this.walker.collider, this.game.vehicle.body);
    return hit ? y - hit.timeOfImpact : this.game.level.terrain.heightAt(x, z);
  }

  /** How much of the way between two points is clear, for the camera. */
  free = (from, to) => {
    const dir = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
    const hit = this.game.physics.world.castRay(new RAPIER.Ray(from, dir), 1, true, undefined, undefined, this.walker.collider);
    return hit ? hit.timeOfImpact : 1;
  };

  /** Could the player see this place right now? Things appear and vanish only where nobody looks. */
  visible(x, z, far) {
    const { camera } = this.game.engine, dx = x - camera.position.x, dz = z - camera.position.z, d = Math.hypot(dx, dz);
    const f = (this.fwd ??= new THREE.Vector3()).set(0, 0, -1).applyQuaternion(camera.quaternion), l = Math.hypot(f.x, f.z) || 1;
    return d < 12 || (d < far && (dx * f.x + dz * f.z) / (d * l) > 0.5);
  }

  /** Takes a parked bike, or pulls the rider off a moving one. */
  async #take(item) {
    if (this.taking) return;
    this.taking = true;
    const { game, traffic } = this, id = item.kind.split('_')[0], { x, z } = item.position, { yaw } = item, old = game.vehicle.position, stolen = item.kind.endsWith('_rider');
    traffic.park(game.vehicleId, old.x, old.z, game.vehicleYaw, this.paint ?? (game.vehicleId === 'scooter' ? [0.045, 0.16, 0.19] : [0.24, 0.016, 0.012]));
    if (typeof item.key === 'number') traffic.taken.add(item.key);
    this.paint = item.color;
    traffic.remove(item);
    if (stolen) {
      const c = this.crowd.add('jacket', x - Math.cos(yaw) * 1.1, z + Math.sin(yaw) * 1.1, { yaw });
      c.from = this.streets.nearest(x, z); c.to = c.from.links[0].to;
      Object.assign(c, { mode: 'flee', timer: 14, fear: { x, z } });
    }
    await game.setVehicle(id);
    game.visual.setPaint(this.paint);
    game.respawn({ x, z, yaw });
    this.#mount();
    this.taking = false;
    this.onTheft?.(stolen);
  }

  get streets() { return this.game.level.streets; }

  get canMount() {
    const v = this.game.vehicle.position, p = this.walker.position;
    return this.onFoot && Math.hypot(v.x - p.x, v.z - p.z) < 2.4 && Math.abs(v.y - p.y) < 1.5;
  }

  action(name) {
    if (name === 'use') { if (this.canMount) this.#mount(); else if (this.bike) this.#take(this.bike); else if (!this.onFoot) this.#dismount(); return true; }
    if (!this.onFoot && name === 'reset') return false;
    if (name === 'crouch' && this.onFoot) { this.crouched = !this.crouched; return true; }
    return this.onFoot && name === 'camera';
  }

  #mount() {
    this.onFoot = false;
    this.crouched = false;
    this.walker.setActive(false);
    this.game.visual.setRider(true);
    this.game.camera.snap(this.game.vehicle.position, this.game.vehicleYaw);
  }

  #dismount() {
    const { vehicle, vehicleYaw: yaw } = this.game;
    if (Math.abs(vehicle.speed) > 3.5) { this.game.hud.toast('Slow down to get off'); return; }
    // To the left, or to the right when a wall stands there.
    const p = vehicle.position, from = { x: p.x, y: p.y + 1, z: p.z }, at = (s) => ({ x: p.x + Math.cos(yaw) * s, y: p.y + 1, z: p.z - Math.sin(yaw) * s });
    const clear = (s) => { const to = at(s), hit = this.game.physics.world.castRay(new RAPIER.Ray(from, { x: to.x - from.x, y: 0, z: to.z - from.z }), 1.4, true, undefined, undefined, this.walker.collider, vehicle.body); return !hit; };
    const s = clear(0.85) ? 0.85 : clear(-0.85) ? -0.85 : 0, to = at(s);
    this.#stand(to.x, this.floorAt(to.x, to.y + (s ? 0 : 0.6), to.z) + 0.05, to.z, yaw);
  }

  tick(dt, input) {
    const { player, walker, camera } = this;
    if (this.onFoot) {
      camera.look(input.lookX, input.lookY);
      const f = input.throttle - input.brake, l = input.steer, size = Math.min(1, Math.hypot(f, l)), s = Math.sin(camera.yaw), c = Math.cos(camera.yaw);
      player.crouch += ((this.crouched ? 1 : 0) - player.crouch) * (1 - Math.exp(-10 * dt));
      const pace = this.crouched ? CROUCH : input.run ? RUN : WALK + 1.1, k = size ? (pace * size) / Math.hypot(f, l) : 0;
      this.move.set((s * f + c * l) * k, 0, (c * f - s * l) * k);
      walker.step(dt, this.move, { jump: input.drift && !this.crouched });
    }
    this.bike = this.onFoot && !this.canMount ? this.traffic.bikeNear(walker.position) : null;
    this.traffic.step(dt);
    this.crowd.step(dt);
    this.#collisions();
  }

  /** People hit by the player's bike fall over. */
  #collisions() {
    const v = this.game.vehicle, speed = Math.abs(v.speed);
    if (this.onFoot || speed < 4) return;
    this.crowd.near(v.position.x, v.position.z, 0.95, (c) => {
      if (c.mode === 'down') return;
      c.mode = 'down'; c.timer = 25; c.hp = 0;
      c.person.act = null; c.person.fallen = true; c.person.back = Math.random() < 0.5;
      this.crowd.scare(v.position.x, v.position.z, 18);
    });
  }

  frame(dt, alpha) {
    const { player, walker, camera, game } = this;
    if (this.onFoot) {
      player.position.lerpVectors(walker.previous, walker.position, alpha);
      camera.update(dt, player.position, { crouch: player.crouch, speed: Math.abs(player.speed) }, this.free, this.first);
      this.first = false;
    }
    player.animate(dt);
    this.bodies.update(game.engine.camera);
    this.traffic.fleet.update(game.engine.camera);
  }

  get hint() {
    if (this.canMount) return ['use', `Ride your ${this.game.vehicleId}`];
    return this.bike ? ['use', `Take the ${this.bike.kind.split('_')[0]}`] : null;
  }

  dispose() {
    this.game.engine.scene.remove(this.bodies.group, this.traffic.fleet.group);
    this.crowd.dispose();
    this.traffic.dispose();
    this.walker.dispose();
    this.bodies.dispose();
    this.game.visual?.setRider(true);
  }
}
