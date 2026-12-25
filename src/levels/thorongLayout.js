// Decides where everything stands on the way to Thorong La. Pure placement: no three.js.
// Everything is seeded, so the world is the same on every visit.
import { fbm, hash2, smoothstep } from './fields.js';

export function layoutThorong(terrain, { path, pathStep, camp, pass }) {
  const items = [], colliders = [], flagSpans = [], blocks = [], last = path.length - 1;
  const y = (x, z) => terrain.heightAt(x, z);
  const heading = (i) => { const a = path[Math.max(0, i - 2)], b = path[Math.min(last, i + 2)]; return Math.atan2(b[0] - a[0], b[1] - a[1]); };
  /** Beside the trail: positive offsets lie left on the way up. */
  const beside = (i, offset) => { const yaw = heading(i); return { x: path[i][0] + Math.cos(yaw) * offset, z: path[i][1] - Math.sin(yaw) * offset, yaw }; };
  const free = (x, z, r) => blocks.every((b) => Math.hypot(b.x - x, b.z - z) > b.r + r), block = (x, z, r) => blocks.push({ x, z, r });
  const put = (prop, x, z, yaw, size, more = {}) => {
    const base = more.y ?? y(x, z);
    items.push({ prop, x, z, yaw, ...more, y: base });
    if (size) colliders.push({ shape: [size[0] / 2, size[1] / 2, size[2] / 2], x, y: base + size[1] / 2, z, yaw });
    return base;
  };

  // --- Ride: from below the lodges to the far side of the pass ---------------------------------------
  const first = 10, count = 9, finish = Math.min(last - 8, pass.index + 12);
  const gates = Array.from({ length: count + 1 }, (_, k) => { const i = Math.round(first + ((finish - first) * k) / count); return { x: path[i][0], z: path[i][1], yaw: heading(i), width: 11, index: i }; });
  for (const g of gates) block(g.x, g.z, 9);
  const spot = (i) => ({ x: path[i][0], z: path[i][1], yaw: heading(i) });

  // --- Lodges: at High Camp, and the tea house at the pass --------------------------------------------
  const lodge = (cx, cz, wanted, reach) => {
    const spots = [];
    for (let dx = -reach; dx <= reach; dx += 6) for (let dz = -reach; dz <= reach; dz += 6) for (const yaw of [0.4, 1.9]) {
      const x = cx + dx, z = cz + dz, c = Math.cos(yaw), s = Math.sin(yaw), hs = [[-7, -3], [7, -3], [7, 3], [-7, 3], [0, 0]].map(([u, v]) => y(x + c * u + s * v, z - s * u + c * v));
      const road = Math.min(...[-7, 0, 7].map((u) => terrain.maskAt(x + c * u, z - s * u).road));
      if (road < 7 || Math.max(Math.abs(x), Math.abs(z)) > 1970) continue;
      spots.push({ x, z, yaw, top: Math.max(...hs), rise: Math.max(...hs) - Math.min(...hs), d: Math.hypot(dx, dz) });
    }
    spots.sort((a, b) => a.rise * 14 + a.d - b.rise * 14 - b.d);
    let made = 0;
    for (const p of spots) {
      if (made >= wanted) break;
      if (p.rise > 2.8 || !free(p.x, p.z, 8)) continue;
      put('lodge', p.x, p.z, p.yaw, [13.2, 3, 5.6], { y: p.top - 0.1 });
      block(p.x, p.z, 8.5);
      made++;
      if (made % 2) flagSpans.push([[p.x, p.top + 3.7, p.z], [p.x + Math.cos(p.yaw + 0.9) * 15, y(p.x + Math.cos(p.yaw + 0.9) * 15, p.z - Math.sin(p.yaw + 0.9) * 15) + 1.2, p.z - Math.sin(p.yaw + 0.9) * 15], 0.9]);
    }
    return made;
  };
  const lodges = lodge(camp.x, camp.z, 5, 90);

  // --- The pass: its sign on a heap of stones, buried in prayer flags ----------------------------------
  const top = beside(pass.index, 9.5), base = put('pass_sign', top.x, top.z, top.yaw - Math.PI / 2, [3, 2.4, 3]);
  block(top.x, top.z, 4);
  for (let k = 0; k < 11; k++) {
    const a = (k / 11) * 6.283 + 0.2, r = 9 + 7 * hash2(k, 3, 5), x = top.x + Math.cos(a) * r, z = top.z + Math.sin(a) * r;
    if (terrain.maskAt(x, z).road < 5.2) continue;
    const g = put('cairn', x, z, a, [1.1, 1, 1.1]);
    flagSpans.push([[top.x, base + 2.7, top.z], [x, g + 1.25, z], 0.7 + 0.5 * hash2(k, 4, 5)]);
    block(x, z, 1.2);
  }
  const l = beside(pass.index + 3, 6.4), r = beside(pass.index + 3, -6.4), yl = put('flag_pole', l.x, l.z, 0.5, [0.24, 5, 0.24]), yr = put('flag_pole', r.x, r.z, 0.5, [0.24, 5, 0.24]);
  flagSpans.push([[l.x, yl + 7.7, l.z], [r.x, yr + 7.7, r.z], 1.1]);
  lodge(path[pass.index][0], path[pass.index][1], 1, 60);

  // --- Marker poles, which show the way in bad weather, and cairns -----------------------------------------
  for (let i = 6; i < last; i += 9) {
    const side = (i / 9) % 2 ? 1 : -1, a = beside(i, side * 4.6);
    if (free(a.x, a.z, 0.5)) put('trail_pole', a.x, a.z, i, null, { tiltZ: (hash2(i, 2, 9) - 0.5) * 0.12 });
    if (i % 63 === 6) { const b = beside(i, -side * 6.4); if (free(b.x, b.z, 1.5)) { put('cairn', b.x, b.z, i, [1.1, 1.1, 1.1]); block(b.x, b.z, 1.5); } }
  }

  // --- Boulders: solid, so they are placed for the whole map up front -----------------------------------------
  const cell = 26, kinds = ['snow_rock_a', 'snow_rock_b', 'snow_rock_c'], bare = ['boulder_a', 'boulder_b', 'boulder_c'];
  for (let cx = -76; cx < 76; cx++) for (let cz = -76; cz < 76; cz++) {
    const q = [0, 1, 2, 3].map((c) => hash2(cx * 5, cz * 4 + c, 77)), x = (cx + q[0]) * cell, z = (cz + q[1]) * cell, m = terrain.maskAt(x, z);
    if (q[2] > 0.18 + 0.55 * m.moraine + 0.25 * smoothstep(0.5, 0.65, fbm(x * 0.008, z * 0.008, 3, 78))) continue;
    const scale = 0.5 + q[3] ** 3 * (2 + 2 * m.moraine);
    if (m.road < 6.5 + scale || m.ice > 0.3 || !free(x, z, scale)) continue;
    items.push({ prop: (m.snow > 0.4 ? kinds : bare)[(q[2] * 97 | 0) % 3], x, y: y(x, z) - 0.16 * scale, z, yaw: q[0] * 6.28, scale, tiltX: (q[1] - 0.5) * 0.3, tiltZ: (q[3] - 0.5) * 0.3 });
    if (scale > 0.6) colliders.push({ shape: [0.52 * scale], x, y: y(x, z) + 0.1 * scale, z });
  }

  /** Stones of one cell near the camera, mostly where the snow is thin. Too small to collide with. */
  const stones = (cx, cz, size, density) => {
    const out = [], total = Math.round(620 * density);
    for (let i = 0; i < total; i++) {
      const q = [0, 1, 2, 3].map((c) => hash2(cx * 331 + i, cz * 173 + c * 7919, 5)), x = (cx + q[0]) * size, z = (cz + q[1]) * size, m = terrain.maskAt(x, z);
      if (m.road < 2.4 || m.ice > 0.2 || q[2] > 1.05 - 0.85 * m.snow + 0.2 * m.moraine) continue;
      const scale = 0.5 + q[3] ** 3 * 2.8;
      out.push({ prop: i % 2 ? 'stone_a' : 'stone_b', x, y: y(x, z) - 0.03 * scale, z, yaw: q[2] * 6.28, scale, tiltX: q[0] - 0.5, tiltZ: q[1] - 0.5 });
    }
    return out;
  };

  return { items, colliders, flagSpans, gates, stones, spawn: spot(first - 4), showcase: { ...spot(pass.index - 9), view: 2.3 }, landmarks: { lodges, pass: { x: top.x, z: top.z } } };
}
