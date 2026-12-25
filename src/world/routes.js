import * as THREE from 'three';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** A way through the network as a smooth line: crossings leave small zigzags that nobody would drive. */
export function smooth(nodes) {
  let line = nodes.map((n) => ({ x: n.x, z: n.z, half: n.street.half }));
  for (let r = 0; r < 3; r++) line = line.map((p, i) => { const a = line[i - 1], b = line[i + 1]; return a && b ? { x: (a.x + 2 * p.x + b.x) / 4, z: (a.z + 2 * p.z + b.z) / 4, half: Math.min(a.half, p.half, b.half) } : p; });
  line = line.filter((p, i) => !i || flat(p, line[i - 1]) > 1.2);
  let far = 0;
  line.forEach((p, i) => { if (i) far += flat(p, line[i - 1]); p.far = far; });
  return line;
}

/** The closest point of a line, looked for around the last one. */
export function closest(line, p, from = 0, back = 6, ahead = 24) {
  let best = from, d = Infinity;
  for (let i = Math.max(0, from - back); i < Math.min(line.length, from + ahead); i++) { const q = flat(line[i], p); if (q < d) { d = q; best = i; } }
  return best;
}

/**
 * Drives a vehicle along `v.route`: brakes for corners, goes round what is in the way.
 * `v.pace` is its speed on a straight, `v.nerve` how much of the grip it uses.
 */
export function follow(world, v, dt) {
  const { traffic } = world, line = v.route, p = v.position;
  v.at = closest(line, p, v.at ?? 0, 3, 14);
  const end = line.length - 1, here = line[Math.min(v.at, end - 1)], next = line[Math.min(v.at + 1, end)], course = Math.atan2(next.x - here.x, next.z - here.z);
  // Corners within braking distance.
  let want = v.pace;
  for (let i = v.at; i < Math.min(end - 1, v.at + 3 + Math.ceil(v.speed * 0.9)); i++) {
    const a = line[Math.max(0, i - 1)], b = line[i], c = line[i + 1], d1 = flat(a, b) || 1, d2 = flat(b, c) || 1;
    const bend = Math.abs(wrap(Math.atan2(c.x - b.x, c.z - b.z) - Math.atan2(b.x - a.x, b.z - a.z))) / ((d1 + d2) / 2), corner = Math.sqrt((v.nerve ?? 6) / Math.max(bend, 0.004));
    want = Math.min(want, Math.max(2.6, Math.sqrt(corner ** 2 + 9 * Math.max(0, b.far - here.far - 4))));
  }
  if (v.at > end - 2) want = v.last ? 0 : Math.min(want, 6);
  // Whatever is in the way is passed on the side with more room.
  const rx = Math.cos(course), rz = -Math.sin(course), fx = Math.sin(course), fz = Math.cos(course), w = v.size.width / 2, room = Math.max(0, here.half - w - 0.25), mine = (p.x - here.x) * rx + (p.z - here.z) * rz;
  let side = Math.min(room, v.side ?? room * 0.45);
  const mind = (q, half, long, speed) => {
    const dx = q.x - p.x, dz = q.z - p.z, ahead = dx * fx + dz * fz - v.size.length / 2 - long, at = (q.x - here.x) * rx + (q.z - here.z) * rz;
    if (ahead < -1.5 || ahead > 7 + Math.max(0, v.speed - speed) * 1.6 || Math.abs(at - side) > half + w + 0.35) return;
    const left = at + half + w + 0.55, right = at - half - w - 0.55, l = left <= room, r = right >= -room;
    if (l && (!r || Math.abs(left - mine) < Math.abs(right - mine))) side = left; else if (r) side = right; else want = Math.min(want, Math.max(0, speed + (ahead - 1.2) * 1.4));
    if (Math.abs(mine - at) < half + w + 0.1 && ahead < 2.5) want = Math.min(want, Math.max(1.2, speed * 0.9));
  };
  for (const o of traffic.fleet.items) if (o !== v && flat(o.position, p) < 40) mind(o.position, o.size.width / 2, o.size.length / 2, Math.cos(o.yaw - course) > 0 ? o.speed : 0);
  for (const a of world.animals.list) if (flat(a.position, p) < 40) mind(a.position, world.animals.half(a, course), 0.8, 0);
  const me = world.game.vehicle;
  // Somebody faster comes up from behind: they leave a gap.
  if (v.racer && !world.onFoot) {
    const dx = me.position.x - p.x, dz = me.position.z - p.z, behind = -(dx * fx + dz * fz), at = (me.position.x - here.x) * rx + (me.position.z - here.z) * rz;
    if (behind > 0 && behind < 12 && me.speed > v.speed + 0.5 && Math.abs(at - mine) < w + me.t.halfWidth + 0.5) side = THREE.MathUtils.clamp(mine + (at > mine ? -1.6 : 1.6), -room, room);
  }
  if (!v.rams) { mind(me.position, me.t.halfWidth, (me.t.length ?? 2) / 2, Math.max(0, me.speed) * Math.cos(world.game.vehicleYaw - course)); if (world.onFoot) mind(world.position, 0.4, 0.4, 0); }
  if ((v.shout = (v.shout ?? 0) - dt) < 0) { v.shout = 0.5; world.crowd.makeWay(p, v.yaw, 9 + v.speed); }
  world.crowd.near(p.x + fx * 4, p.z + fz * 4, 4.5, (c) => { if (c.mode !== 'down') mind(c.person.position, 0.35, 0.3, 0); });

  v.speed += THREE.MathUtils.clamp(want - v.speed, -9.5 * dt, (v.pull ?? 4) * dt);
  // Aims at a point a little ahead of itself on the line.
  let i = v.at, reach = 3.2 + v.speed * 0.42;
  while (i < end && line[i].far - here.far < reach) i++;
  const aim = line[i], b = line[Math.max(0, i - 1)], h = i ? Math.atan2(aim.x - b.x, aim.z - b.z) : course, off = Math.min(Math.max(side, -aim.half + w + 0.25), Math.max(0, aim.half - w - 0.25));
  const turn = THREE.MathUtils.clamp(wrap(Math.atan2(aim.x + Math.cos(h) * off - p.x, aim.z - Math.sin(h) * off - p.z) - v.yaw) * 4.2, -2.6, 2.6) * Math.min(1, v.speed / 1.5);
  traffic.pose(v, turn, dt);
}
