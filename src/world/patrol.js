import * as THREE from 'three';
import { smooth, follow } from './routes.js';

const CARS = [0, 0, 1, 1, 2, 3]; // police jeeps per wanted level
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** Police jeeps: they drive to the player, keep behind a vehicle, and let two officers out. */
export class Patrol {
  constructor(world) { this.world = world; this.cars = []; this.timer = 4; }

  /** Somebody in a jeep has the player in view. */
  get sees() { return this.cars.some((v) => v.sees); }

  step(dt) {
    const { world } = this, { combat, traffic } = world, p = world.position, level = combat.wanted;
    this.cars = this.cars.filter((v) => traffic.fleet.items.has(v));
    if (level && (this.timer -= dt) <= 0) { this.timer = 5; if (this.cars.filter((v) => v.crew || flat(v.position, p) < 60).length < CARS[level]) this.#spawn(p); }
    for (const v of [...this.cars]) {
      const d = flat(v.position, p);
      if (d > 210 || (d > 70 && (!level || !v.crew) && !world.visible(v.position.x, v.position.z, 160))) { traffic.remove(v); continue; }
      if (v.loose) { if (v.crew && v.loose.age > 1 && v.speed < 1) this.#out(v); continue; }
      if (!v.crew) continue;
      if (!level) { v.sees = false; v.pace = 6; v.last = true; if (v.speed < 0.3) v.pace = 0; if (v.route) follow(world, v, dt); continue; }
      if ((v.look = (v.look ?? 0) - dt) < 0) { v.look = 0.3 + Math.random() * 0.1; v.sees = d < 80 && combat.clear(v.position, p, 2.3, 1.3); }
      if ((v.siren = (v.siren ?? 0) - dt) < 0) { v.siren = 2.25; if (v === this.#near(p)) world.sound('siren', v.position); }
      const still = Math.abs(world.speed) < (world.onFoot ? 9 : 3.5), stop = world.onFoot ? 15 : 9;
      if (d < stop && still) { v.pace = 0; v.speed = Math.max(0, v.speed - 7 * dt); if (v.speed < 0.6) { this.#out(v); continue; } }
      else {
        // Close behind somebody who drives they stay at their speed instead of running them over.
        v.pace = d < 14 ? Math.max(5, Math.abs(world.speed) + 2.2) : 17.5;
        if ((v.plan = (v.plan ?? 0) - dt) < 0) { v.plan = 0.8 + d / 60; this.#way(v, combat.unseen > 4 && combat.known ? combat.known : p); }
      }
      if (v.route) follow(world, v, dt);
    }
  }

  #near(p) { return this.cars.filter((v) => v.crew && !v.loose).reduce((a, v) => (!a || flat(v.position, p) < flat(a.position, p) ? v : a), null); }

  #way(v, to) {
    const { streets } = this.world, wide = (n) => n.street.half > 1.9, h = { x: v.position.x + Math.sin(v.yaw) * 4, z: v.position.z + Math.cos(v.yaw) * 4 };
    const a = streets.nearest(h.x, h.z, wide), b = streets.nearest(to.x, to.z, wide), path = a && b && streets.route(a, b, (n) => (n.street.half < 1.9 ? 9 : n.street.half < 2.6 ? 1.6 : 1));
    if (path?.length > 3) { v.route = smooth(path); v.at = 0; } else if (!v.route) v.pace = 0;
  }

  #spawn(p) {
    const { world } = this, { traffic, streets, combat } = world, far = world.onFoot ? 70 : 95;
    const near = streets.around(p.x, p.z, far + 70).filter((n) => n.street.half > 2.6 && n.links.length > 1 && flat(n, p) > far && !combat.quiet(n.x, n.z) && !world.visible(n.x, n.z, 170));
    for (let i = 0; i < 10 && near.length; i++) {
      const n = near[Math.floor(Math.random() * near.length)];
      if ([...traffic.fleet.items].some((o) => flat(o.position, n) < 9)) continue;
      const v = traffic.add('police', n.x, n.z, 0, [0.03, 0.06, 0.16], false);
      Object.assign(v, { cop: true, crew: 2, rams: true, pace: 17.5, nerve: 6.5, pull: 4.4, speed: 6 });
      this.#way(v, p);
      if (!v.route) { traffic.remove(v); continue; }
      const [a, b] = v.route; v.yaw = Math.atan2(b.x - a.x, b.z - a.z);
      traffic.moving.push(v); this.cars.push(v);
      return v;
    }
    return null;
  }

  /** Two officers get out; the jeep stays where it is with its lights on. */
  #out(v) {
    const { world } = this, { combat, crowd } = world;
    for (const s of [1, -1]) {
      const o = s * (v.size.width / 2 + 0.55), c = crowd.add('police', v.position.x + Math.cos(v.yaw) * o, v.position.z - Math.sin(v.yaw) * o, { role: 'police', hp: 70, yaw: v.yaw, weapon: combat.wanted > 3 ? 'rifle' : 'pistol' });
      Object.assign(c, { awake: true, seen: 0 });
    }
    world.sound('door', v.position);
    Object.assign(v, { crew: 0, empty: true, sees: false, speed: 0, route: null });
  }

  /** The player is somewhere else now, or not wanted any more. */
  clear() { for (const v of this.cars) if (this.world.traffic.fleet.items.has(v)) this.world.traffic.remove(v); this.cars = []; this.timer = 4; }
}
