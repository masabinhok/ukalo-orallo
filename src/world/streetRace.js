import { VEHICLES } from '../vehicle/tuning.js';
import { smooth, closest, follow } from './routes.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const COLORS = [[0.62, 0.27, 0.015], [0.03, 0.14, 0.42], [0.35, 0.02, 0.12], [0.08, 0.3, 0.14]];
export const PLACE = ['', '1st', '2nd', '3rd', '4th'];

/** One race through the streets against three others who know the way. */
export class StreetRace {
  constructor(world, spec) {
    Object.assign(this, { world, spec, count: 3, time: 0, next: 0, place: 4, out: 0, done: null });
    this.line = StreetRace.course(world, spec);
    const { line } = this, end = line.at(-1).far, gates = Math.round(end / 150);
    this.gates = Array.from({ length: gates }, (_, i) => line.findIndex((p) => p.far >= (end - 3) * ((i + 1) / gates)));
    this.length = end;
    const { game, traffic } = world, car = spec.kind === 'car', grid = (k) => { const at = closest(line, line[0], 0, 0, 1) + 3 - (k >> 1), p = line[Math.max(0, at)], q = line[Math.max(0, at) + 1], h = Math.atan2(q.x - p.x, q.z - p.z), o = (k % 2 ? 1 : -1) * Math.min(car ? 1.6 : 1.1, p.half * 0.45); return { x: p.x + Math.cos(h) * o, z: p.z - Math.sin(h) * o, yaw: h }; };
    // The street belongs to the race.
    traffic.calm = 0.3; world.animals.refresh();
    for (const v of [...traffic.moving]) if (!v.runner && (line.some((p) => flat(p, v.position) < 12) || flat(v.position, line[0]) < 60)) traffic.remove(v);
    for (const v of [...traffic.parked.values()]) if (line.slice(0, 12).some((p) => flat(p, v.position) < 6)) traffic.remove(v);
    this.riders = [0, 1, 2].map((k) => {
      const g = grid(k), kind = car ? ['taxi', 'jeep', 'taxi'][k] : ['motorbike_rider', 'scooter_rider', 'motorbike_rider'][k], v = traffic.add(kind, g.x, g.z, g.yaw, COLORS[k], false);
      Object.assign(v, { racer: true, route: line, at: 0, pace: 0, speed: 0, side: (k - 1) * 0.7, nerve: 8.4 + k * 0.8, pull: car ? 4 : 5, last: true, progress: 0 });
      traffic.moving.push(v);
      return v;
    });
    const g = grid(3);
    game.respawn(g);
    this.at = 0;
  }

  static course(world, { via }) {
    const { streets, combat } = world, nodes = via.map(([x, z]) => streets.nearest(x, z, (n) => n.street.half > 2.6 && n.links.length > 1)), cost = (n) => (n.street.half < 2 ? 14 : n.street.half < 2.7 ? 3 : 1) * (combat.quiet(n.x, n.z) ? 9 : 1);
    const all = [];
    for (let i = 1; i < nodes.length; i++) all.push(...(streets.route(nodes[i - 1], nodes[i], cost) ?? []).slice(i > 1 ? 1 : 0));
    // A via point on the other side of a crossing would send everybody there and back.
    for (let i = 1; i < all.length - 1;) if (all[i - 1] === all[i + 1] || all[i] === all[i + 1]) { all.splice(i, 2); i = Math.max(1, i - 1); } else i++;
    // Neither does anybody follow a detour that comes back to where it began.
    for (let i = 0; i < all.length - 3; i++) for (let j = Math.min(all.length - 1, i + 40); j > i + 2; j--) if (flat(all[i], all[j]) < 4) { all.splice(i + 1, j - i); break; }
    return smooth(all);
  }

  get held() { return this.count > 0; }
  get goal() { return this.line[this.gates[Math.min(this.next, this.gates.length - 1)]]; }
  /** The rest of the course, for the map. */
  get path() { return this.line.slice(this.at); }
  get text() { return this.count > 0 ? this.spec.name : `${PLACE[this.place]} of 4, checkpoint ${Math.min(this.next + 1, this.gates.length)} of ${this.gates.length}`; }

  /** Returns 'won', 'lost' or an explanation of why it is over. */
  step(dt) {
    const { world, line, riders } = this, p = world.position;
    if (this.count > 0) { this.count -= dt; if (this.count <= 0) world.game.emit('race', 'go'); return null; }
    this.time += dt;
    this.at = closest(line, p, this.at);
    const near = flat(line[this.at], p) < 25, mine = this.done ? Infinity : near ? line[this.at].far : line[this.gates[this.next - 1] ?? 0].far;
    for (const v of riders) {
      if (!world.traffic.fleet.items.has(v) || v.loose || v.empty) continue;
      // The others wait a little for somebody who falls behind and hurry after somebody who leads.
      v.pace = this.spec.pace * Math.min(1.18, Math.max(0.8, 1 + ((this.done ? 0 : mine) - v.progress) / 260));
      follow(world, v, dt);
      v.progress = line[v.at].far;
      if (!v.time && v.at >= line.length - 3) v.time = this.time;
    }
    if (this.done) return this.done;
    this.place = 1 + riders.filter((v) => v.time || (!v.empty && v.progress > mine)).length;
    if (world.onFoot) { if ((this.out += dt) > 14) return 'You left the race'; } else this.out = 0;
    const g = this.goal;
    if (!world.onFoot && flat(g, p) < g.half + 5) {
      this.next++;
      if (this.next >= this.gates.length) { this.place = 1 + riders.filter((v) => v.time).length; this.done = this.place < 3 ? 'won' : 'lost'; return this.done; }
      world.game.emit('race', 'checkpoint');
    }
    if (riders.filter((v) => v.time).length === 3 && this.time - Math.max(...riders.map((v) => v.time ?? 0)) > 30) return 'The others went home';
    return null;
  }

  /** The others ride off into the traffic. */
  end() {
    const { traffic } = this.world;
    traffic.calm = 1;
    for (const v of this.riders) if (traffic.fleet.items.has(v)) { v.racer = false; if (!v.loose && !v.empty) traffic.join(v); }
  }

  static fits(kind, id) { return (kind === 'car') === !!VEHICLES[id].cabin; }
}
