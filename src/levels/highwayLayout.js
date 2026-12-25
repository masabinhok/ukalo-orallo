// Decides where everything stands on a forest road: the BP Highway and the road to Nagarkot. Pure placement: no three.js.
// Everything is seeded, so the world is the same on every visit.
import { fbm, hash2, smoothstep } from './fields.js';

const TREE_STEP = 5.6;

export function layoutHighway(terrain, { path, pathStep, pads, fort, tower, homes }, { stones = 'km', show = 975, view = 2.5 } = {}) {
  const items = [], colliders = [], blocks = [], strips = [], wires = [];
  const y = (x, z) => terrain.heightAt(x, z), last = path.length - 1;
  const heading = (i) => {
    const a = path[Math.max(0, i - 2)], b = path[Math.min(last, i + 2)];
    return Math.atan2(b[0] - a[0], b[1] - a[1]);
  };
  const yaws = path.map((_, i) => heading(i)), level = path.map(([x, z]) => y(x, z));
  /** Point beside the road: positive offset = left when riding uphill. */
  const beside = (i, offset) => ({ x: path[i][0] + Math.cos(yaws[i]) * offset, z: path[i][1] - Math.sin(yaws[i]) * offset, yaw: yaws[i] });
  const free = (x, z, r) => blocks.every((b) => Math.hypot(b.x - x, b.z - z) > b.r + r);
  const block = (x, z, r) => blocks.push({ x, z, r });
  const put = (prop, x, z, yaw, size, more) => {
    const base = more?.y ?? y(x, z);
    items.push({ prop, x, z, yaw, ...more, y: base });
    if (size) colliders.push({ shape: [size[0] / 2, size[1] / 2, size[2] / 2], x, y: base + size[1] / 2, z, yaw });
  };

  // --- Race route ----------------------------------------------------------------------------
  const first = 14, count = 10;
  const gates = Array.from({ length: count + 1 }, (_, k) => {
    const i = Math.round(first + ((last - 24 - first) * k) / count);
    return { x: path[i][0], z: path[i][1], yaw: yaws[i], width: 9, index: i };
  });
  const spot = (i) => ({ x: path[i][0], z: path[i][1], yaw: yaws[i] });

  // --- Tea houses on their lay-bys --------------------------------------------------------------
  for (const p of pads) {
    put('tea_house', p.x + Math.sin(p.yaw) * -1.6, p.z + Math.cos(p.yaw) * -1.6, p.yaw, [8.4, 3, 4.6]);
    block(p.x, p.z, 10);
  }
  const besidePad = (i, side) => pads.some((p) => p.side === side && Math.abs(p.index - i) * pathStep < 10);

  // --- Which side is the hill, and how sharp is the bend? -------------------------------------------
  const rise = (i, offset) => { const a = beside(i, offset); return y(a.x, a.z) - level[i]; };
  const clear = (i, offset) => { const a = beside(i, offset); return terrain.maskAt(a.x, a.z).road > Math.abs(offset) - 1.6; };
  const terrainClear = (i, side) => { const a = beside(i, side * 8); return terrain.maskAt(a.x, a.z).road > 6.8; };
  const raw = path.map((_, i) => rise(i, 8) - rise(i, -8));
  const hill = raw.map((_, i) => (raw.slice(Math.max(0, i - 4), i + 5).reduce((s, v) => s + Math.sign(v), 0) >= 0 ? 1 : -1));
  const bend = yaws.map((_, i) => { const d = yaws[Math.min(last, i + 3)] - yaws[Math.max(0, i - 3)]; return Math.atan2(Math.sin(d), Math.cos(d)) / (6 * pathStep); }); // positive = turning left

  /** Calls make(from, to) for every unbroken run of path points where test(i) holds. */
  const runs = (test, shortest, make) => {
    for (let i = 0, from = -1; i <= path.length; i++) {
      const on = i < path.length && test(i);
      if (on && from < 0) from = i;
      if (!on && from >= 0) { if (i - 1 - from >= shortest) make(from, i - 1); from = -1; }
    }
  };
  const smooth = (a, r) => a.map((_, i) => { const w = a.slice(Math.max(0, i - r), i + r + 1); return w.reduce((s, v) => s + v, 0) / w.length; });
  /** Strip between two (offset, height above road) edges; normal: 'up', or +1/-1 along the offset axis. */
  const strip = (from, to, material, a, b, normal) => strips.push({ from, to, material, at: (i) => {
    const [ao, ah] = a(i), [bo, bh] = b(i), p = beside(i, ao), q = beside(i, bo), c = Math.cos(yaws[i]), s = Math.sin(yaws[i]);
    return [p.x, level[i] + ah, p.z, q.x, level[i] + bh, q.z, ...(normal === 'up' ? [0, 1, 0] : [c * normal, 0, -s * normal])];
  } });

  for (const side of [1, -1]) {
    // Retaining wall that holds the hill, with a concrete drain at its foot.
    const up = smooth(path.map((_, i) => Math.min(3.1, Math.max(0, rise(i, side * 9)))), 2);
    runs((i) => hill[i] === side && up[i] > 0.7 && terrainClear(i, side) && !besidePad(i, side), 4, (from, to) => {
      const height = (i) => up[i] * smoothstep(-0.5, 2, Math.min(i - from, to - i)) + 0.12;
      strip(from, to, 'stone', () => [side * 5.3, -0.3], (i) => [side * (5.3 + 0.06 * height(i)), height(i)], -side);
      strip(from, to, 'stone', (i) => [side * (5.3 + 0.06 * height(i)), height(i)], (i) => [side * (5.7 + 0.06 * height(i)), height(i)], 'up');
      // Earth fills the gap up to where the hillside takes over.
      strip(from, to, 'soil', (i) => [side * (5.7 + 0.06 * height(i)), height(i) - 0.05], (i) => [side * 9.4, Math.max(height(i), Math.min(height(i) + 2.2, rise(i, side * 9.4))) + 0.05], 'up');
      for (let i = from; i < to; i += 2) {
        const a = beside(Math.min(to, i + 1), side * 5.65);
        colliders.push({ shape: [0.3, 1, pathStep + 0.2], x: a.x, y: level[i] + 0.8, z: a.z, yaw: a.yaw });
      }
    });
    runs((i) => hill[i] === side && rise(i, side * 8) > 0.9 && clear(i, side * 5) && !besidePad(i, side), 6, (from, to) => {
      strip(from, to, 'concrete', () => [side * 4.25, 0.0], () => [side * 4.25, 0.11], -side);
      strip(from, to, 'concrete', () => [side * 4.25, 0.11], () => [side * 4.41, 0.11], 'up');
      strip(from, to, 'dark', () => [side * 4.41, 0.03], () => [side * 5.3, 0.03], 'up');
    });
    // Masonry below the valley side of the road.
    const drop = smooth(path.map((_, i) => Math.max(0, -rise(i, side * 8.6))), 1);
    const edge = (i) => hill[i] === -side && drop[i] > 0.8 && terrainClear(i, side) && !besidePad(i, side);
    runs(edge, 3, (from, to) => {
      strip(from, to, 'stone', () => [side * 4.5, 0.03], () => [side * 6.2, 0.03], 'up');
      strip(from, to, 'stone', () => [side * 6.2, 0.03], (i) => [side * 6.45, -drop[i] - 0.8], side);
    });
    // Outside of bends: a low parapet in short lengths. Straights: painted guard stones.
    const outside = (i) => edge(i) && -side * bend[i] > 0.018;
    runs((i) => outside(i) && i % 7 !== 0, 2, (from, to) => {
      const [a, b] = [side * 5.0, side * 5.42], h = (i) => (i === from || i === to ? 0 : 0.78); // sloping ends
      strip(from, to, 'stone', () => [a, 0], (i) => [a, h(i)], -side);
      strip(from, to, 'concrete', (i) => [a, h(i)], (i) => [b, h(i)], 'up');
      strip(from, to, 'stone', (i) => [b, h(i)], () => [b, 0], side);
      for (let i = from; i < to; i++) {
        const p = beside(i, side * 5.2), q = beside(i + 1, side * 5.2);
        colliders.push({ shape: [0.21, 0.6, Math.hypot(q.x - p.x, q.z - p.z) / 2], x: (p.x + q.x) / 2, y: level[i] + 0.4, z: (p.z + q.z) / 2, yaw: Math.atan2(q.x - p.x, q.z - p.z) });
      }
    });
    for (let i = 4; i < last - 2; i++) {
      const p = beside(i, side * 5.1);
      if (edge(i) && !outside(i) && i % 2 === 0) put('guard_stone', p.x, p.z, p.yaw, [0.3, 0.85, 0.3], { y: level[i], tiltZ: (hash2(i, side, 4) - 0.5) * 0.12 });
    }
  }

  // --- Distance stones count down to the fort ----------------------------------------------------------
  const end = gates.at(-1).index;
  for (let km = 1; km <= 4; km++) {
    const i = Math.round(end - (km * 1000) / pathStep);
    if (i < 5) continue;
    const side = -hill[i], a = beside(i, side * 4.35);
    put(`${stones}_${km}`, a.x, a.z, a.yaw + Math.PI, [0.42, 0.83, 0.2], { y: level[i] });
  }

  const goal = fort ?? tower;
  // --- Fort ruins, or the view tower, on high ground that riders see as they come up to the pass --------------------------------
  const watch = Array.from({ length: 20 }, (_, k) => end + 8 - k * 5).map((i) => [path[i][0], level[i] + 2, path[i][1]]);
  const seen = (x, top, z) => watch.filter(([wx, wy, wz]) => {
    for (let t = 0.08; t < 0.9; t += 0.06) if (y(wx + (x - wx) * t, wz + (z - wz) * t) > wy + (top - wy) * t) return false;
    return true;
  }).length;
  let hilltop = { score: -Infinity };
  for (let dx = -420; dx <= 420; dx += 12) for (let dz = -420; dz <= 420; dz += 12) {
    const x = goal.x + dx, z = goal.z + dz;
    if (Math.max(Math.abs(x), Math.abs(z)) > 1900 || path.some((p) => Math.hypot(p[0] - x, p[1] - z) < 46)) continue;
    const h = y(x, z), rim = Math.min(...[0, 1, 2, 3, 4, 5].map((q) => y(x + Math.cos(q * 1.05) * 26, z + Math.sin(q * 1.05) * 26)));
    if (h - rim > 17) continue; // too steep to stand on
    const score = seen(x, h + 2, z) * 12 + h * 0.4 - Math.hypot(x - path[end][0], z - path[end][1]) * 0.35;
    if (score > hilltop.score) hilltop = { x, z, h, score, seen: seen(x, h + 2, z) };
  }
  if (fort) {
    const ring = 17, R = 25, gateYaw = Math.atan2(path[end][0] - hilltop.x, path[end][1] - hilltop.z);
    for (let i = 0; i < ring; i++) {
      const a = gateYaw + (i / ring) * Math.PI * 2, x = hilltop.x + Math.sin(a) * R, z = hilltop.z + Math.cos(a) * R;
      if (i === 0) put('fort_gate', x, z, a, null);
      else put(hash2(i, 3, 8) > 0.62 ? 'fort_broken' : 'fort_wall', x, z, a + Math.PI / 2, [1.1, 2, 9]);
    }
    for (const [d, a, t] of [[9, 0.6, 0.1], [9, 3.8, 0.1], [13, 2.2, 1.7], [12, 5.2, 1.6]]) {
      put('fort_broken', hilltop.x + Math.sin(gateYaw + a) * d, hilltop.z + Math.cos(gateYaw + a) * d, gateYaw + t, [1.1, 1.4, 9]);
    }
  } else {
    put('view_tower', hilltop.x, hilltop.z, Math.atan2(path[end][0] - hilltop.x, path[end][1] - hilltop.z), [5, 11, 5], { y: hilltop.h + 0.3 });
  }
  block(hilltop.x, hilltop.z, fort ? 44 : 9);

  // --- Hotels along the last kilometre, their balconies towards the mountains in the north ------------------
  if (tower) for (let i = end - 330, made = 0; i < last - 4 && made < 16; i += 7) for (const side of [1, -1]) {
    const a = beside(i, side * (15 + 5 * hash2(i, side, 71))), yaw = Math.PI + (hash2(i, side, 72) - 0.5) * 0.7;
    if (!free(a.x, a.z, 9) || terrain.maskAt(a.x, a.z).road < 12.5 || besidePad(i, side)) continue;
    const hs = [[-5.5, -4], [5.5, -4], [5.5, 4], [-5.5, 4]].map(([u, v]) => y(a.x + Math.cos(yaw) * u + Math.sin(yaw) * v, a.z - Math.sin(yaw) * u + Math.cos(yaw) * v)), top = Math.max(...hs);
    if (top - Math.min(...hs) > 6) continue;
    put(`hotel_${'abc'[Math.floor(hash2(i, side, 73) * 2.999)]}`, a.x, a.z, yaw, [11, 12, 8.6], { y: top - 0.1 });
    block(a.x, a.z, 11);
    made++;
  }

  // --- Houses where the map has buildings -------------------------------------------------------------------
  const roadDistance = (x, z) => path.reduce((m, p) => Math.min(m, Math.hypot(p[0] - x, p[1] - z)), Infinity);
  let built = 0;
  for (const [hx, hz] of homes.map((p) => [...p, roadDistance(...p)]).filter((p) => p[2] < 900).sort((a, b) => a[2] - b[2])) {
    if (built >= 150) break;
    const r = hash2(hx | 0, hz | 0, 6);
    if (!free(hx, hz, 7.5) || terrain.maskAt(hx, hz).road < 11) continue;
    // Houses stand along the contour and look down the valley.
    const gx = y(hx + 4, hz) - y(hx - 4, hz), gz = y(hx, hz + 4) - y(hx, hz - 4), yaw = Math.atan2(-gx, -gz) + (r - 0.5) * 0.3;
    const hs = [[-4, -3], [4, -3], [4, 3], [-4, 3], [0, 0]].map(([a, b]) => y(hx + Math.cos(yaw) * a + Math.sin(yaw) * b, hz - Math.sin(yaw) * a + Math.cos(yaw) * b));
    const base = Math.max(...hs) - 0.35;
    if (Math.max(...hs) - Math.min(...hs) > 3) continue;
    put(r > 0.45 ? 'house_red' : 'house_clay', hx, hz, yaw, [7.8, 6, 5], { y: base });
    block(hx, hz, 7.5);
    built++;
    for (let k = 0; k < 2; k++) {
      const a = r * 40 + k * 2.2, x = hx + Math.cos(a) * 8.5, z = hz + Math.sin(a) * 8.5;
      if (!tower && terrain.maskAt(x, z).road > 7) items.push({ prop: 'banana', x, y: y(x, z), z, yaw: a, scale: 0.85 + 0.4 * hash2(k, hx | 0, 2) });
    }
  }

  // --- Trees ------------------------------------------------------------------------------------------------
  /** The trees of one cell. Used for drawing and, close to the road, for collisions. */
  const treesIn = (cx, cz, size) => {
    const out = [], n = Math.round(size / TREE_STEP), step = size / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const gx = cx * n + i, gz = cz * n + j, r = [0, 1, 2, 3].map((c) => hash2(gx, gz, 30 + c));
      const x = (gx + 0.1 + r[0] * 0.8) * step, z = (gz + 0.1 + r[1] * 0.8) * step;
      if (Math.max(Math.abs(x), Math.abs(z)) > 2030) continue;
      const m = terrain.maskAt(x, z);
      if (r[2] > m.forest + (m.road > 9 ? 0.02 : 0) || m.road < 8.4 || !free(x, z, 1.5)) continue;
      // Pine stands on some slopes, mixed broadleaf forest elsewhere.
      const stand = fbm(x * 0.0045, z * 0.0045, 2, 61) + (r[3] - 0.5) * 0.16;
      const prop = stand > 0.53 ? 'pine_a' : r[2] * 37 % 1 > 0.5 ? 'tree_a' : 'tree_b';
      out.push({ prop, x, y: y(x, z) - 0.1, z, yaw: r[3] * 6.28, scale: 0.62 + 0.55 * r[1] * (0.6 + 0.4 * m.forest) + 0.15 * r[0] });
    }
    return out;
  };
  const cells = new Set(path.flatMap(([x, z]) => [-14, 14].flatMap((a) => [-14, 14].map((b) => `${Math.floor((x + a) / 64)},${Math.floor((z + b) / 64)}`))));
  for (const key of cells) for (const t of treesIn(...key.split(',').map(Number), 64)) {
    if (terrain.maskAt(t.x, t.z).road < 15.5) colliders.push({ shape: [2, 0.22 * t.scale], x: t.x, y: t.y + 2, z: t.z });
  }

  /** Bushes, grass and stones of one cell near the camera. Too small to collide with. */
  const undergrowth = (cx, cz, size, density) => {
    const out = [], total = Math.round(1700 * density);
    for (let i = 0; i < total; i++) {
      const r = [0, 1, 2, 3].map((c) => hash2(cx * 331 + i, cz * 173 + c * 7919, 5));
      const x = (cx + r[0]) * size, z = (cz + r[1]) * size, m = terrain.maskAt(x, z);
      if (m.road < 9 || !free(x, z, -1)) continue;
      const base = y(x, z);
      if (i % 9 === 0) {
        if (m.farm > 0.5 || r[2] > 0.35 + 0.5 * m.forest) continue;
        out.push({ prop: 'bush', x, y: base - 0.1, z, yaw: r[2] * 6.28, scale: 0.6 + 1.1 * r[3] });
      } else if (i % 61 === 0) out.push({ prop: r[2] > 0.5 ? 'rock_a' : 'rock_b', x, y: base - 0.1, z, yaw: r[2] * 6.28, scale: 0.25 + 0.9 * r[3] ** 3 });
      else if (m.farm < 0.6 && m.bank < 0.6) out.push({ prop: 'grass', x, y: base - 0.03, z, yaw: r[2] * 6.28, scale: 0.7 + 0.7 * r[3] ** 2 });
    }
    return out;
  };

  return { items, colliders, strips, wires, gates, treesIn, undergrowth, spawn: spot(first - 4), showcase: { ...spot(show), view }, landmarks: { hilltop, pads, built } };
}
