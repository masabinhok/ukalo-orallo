// Decides where everything stands in the Upper Mustang level. Pure placement: no three.js.
// Everything is seeded, so the world is the same on every visit.
import { fbm, hash2, smoothstep } from './fields.js';

const HOUSES = [['house_a', 9.3, 7.3, 5.7], ['house_b', 7.6, 5.8, 3], ['house_c', 11.4, 6.8, 4.2]];
const BOULDERS = ['boulder_a', 'boulder_b', 'boulder_c'];

export function layoutMustang(terrain, { path, villages, pathStep }) {
  const items = [], colliders = [], flagSpans = [], wires = [], blocks = [];
  const y = (x, z) => terrain.heightAt(x, z);
  const heading = (i) => {
    const a = path[Math.max(0, i - 2)], b = path[Math.min(path.length - 1, i + 2)];
    return Math.atan2(b[0] - a[0], b[1] - a[1]);
  };
  /** Point beside the road: side +1 = left when riding north. */
  const beside = (i, offset) => {
    const yaw = heading(i);
    return { x: path[i][0] + Math.cos(yaw) * offset, z: path[i][1] - Math.sin(yaw) * offset, yaw };
  };
  const free = (x, z, r) => blocks.every((b) => Math.hypot(b.x - x, b.z - z) > b.r + r);
  const block = (x, z, r) => blocks.push({ x, z, r });
  const nearestIndex = (x, z) => path.reduce((best, p, i) => { const d = (p[0] - x) ** 2 + (p[1] - z) ** 2; return d < best[0] ? [d, i] : best; }, [Infinity, 0])[1];

  const put = (prop, x, z, yaw, size, scale = 1, sink = 0) => {
    const base = y(x, z) - sink;
    items.push({ prop, x, y: base, z, yaw, scale });
    if (size) colliders.push({ shape: size.length === 3 ? [size[0] * scale / 2, size[1] * scale / 2, size[2] * scale / 2] : size.map((v) => v * scale), x, y: base + (size.length === 3 ? size[1] / 2 : size[0]) * scale, z, yaw });
    return base;
  };

  // --- Race route -------------------------------------------------------------------
  const first = 14, last = path.length - 24, count = 10;
  const gates = Array.from({ length: count + 1 }, (_, k) => {
    const i = Math.round(first + ((last - first) * k) / count);
    return { x: path[i][0], z: path[i][1], yaw: heading(i), width: 13, index: i };
  });
  for (const g of gates) block(g.x, g.z, 11);
  const s = path[first - 3];
  const spawn = { x: s[0], z: s[1], yaw: heading(first - 3) };

  const [home, ...others] = [...villages].sort((a, b) => (a.name === 'Chhusang' ? -1 : b.name === 'Chhusang' ? 1 : 0));
  const homeIndex = nearestIndex(home.x, home.z);

  // --- Chortens and mani walls stand beside the road, clear of the riding line -----------
  const shrine = (i, side, strings = true) => {
    for (let o = 13; o < 24; o += 1.5) {
      const a = beside(i, side * o);
      const flat = Math.max(...[[3, 0], [-3, 0], [0, 3], [0, -3]].map(([dx, dz]) => Math.abs(y(a.x + dx, a.z + dz) - y(a.x, a.z))));
      if (flat > 1.3 || terrain.maskAt(a.x, a.z).road < 8 || !free(a.x, a.z, 5)) continue;
      const base = put('chorten', a.x, a.z, a.yaw, [4.9, 6, 4.9]);
      block(a.x, a.z, 6);
      if (strings) for (const [dx, dz] of [[11, 6], [-11, 7], [9, -10], [-8, -11]]) {
        const px = a.x + dx, pz = a.z + dz;
        if (terrain.maskAt(px, pz).road < 7) continue;
        const pole = put('flag_pole', px, pz, 0.6 + hash2(px | 0, pz | 0) * 0.8, [2, 0.12]);
        flagSpans.push([[a.x, base + 7.6, a.z], [px, pole + 7.8, pz], 1.3]);
        block(px, pz, 1);
      }
      return true;
    }
    return false;
  };
  const mani = (i, side) => {
    const a = beside(i, side * 9);
    if (terrain.maskAt(a.x, a.z).road < 7 || !free(a.x, a.z, 5)) return;
    put('mani_wall', a.x, a.z, a.yaw, [1.7, 1.6, 10.2]);
    block(a.x, a.z, 5.5);
  };
  shrine(first + 16, -1) || shrine(first + 16, 1);
  mani(first + 26, 1);
  for (const d of [-62, 66]) { shrine(homeIndex + d, 1) || shrine(homeIndex + d, -1); mani(homeIndex + d + 8, -1); mani(homeIndex + d - 7, -1); }
  // Every pass on the road gets its flags, as in real life.
  const heights = path.map(([x, z]) => y(x, z));
  for (let i = 60, prev = 0; i < path.length - 60; i++) {
    const h = heights[i];
    if (i - prev < 130 || heights.slice(i - 45, i + 46).some((v) => v > h)) continue;
    prev = i;
    shrine(i, 1) || shrine(i, -1);
    const l = beside(i, 7.6), r = beside(i, -7.6);
    const yl = put('flag_pole', l.x, l.z, 0.5, [2, 0.12]), yr = put('flag_pole', r.x, r.z, 0.5, [2, 0.12]);
    flagSpans.push([[l.x, yl + 7.7, l.z], [r.x, yr + 7.7, r.z], 1.1]);
  }

  // --- Houses ---------------------------------------------------------------------------
  const village = (vx, vz, radius, limit, axis) => {
    const spots = [];
    for (let gx = -radius; gx <= radius; gx += 13.5) for (let gz = -radius; gz <= radius; gz += 13.5) {
      const r1 = hash2(gx | 0, gz | 0, 3), r2 = hash2(gx | 0, gz | 0, 4);
      const x = vx + Math.cos(axis) * gx + Math.sin(axis) * gz + (r1 - 0.5) * 5, z = vz - Math.sin(axis) * gx + Math.cos(axis) * gz + (r2 - 0.5) * 5;
      spots.push({ x, z, r1, r2, d: Math.hypot(x - vx, z - vz) * (0.75 + r1 * 0.5) });
    }
    spots.sort((a, b) => a.d - b.d);
    let made = 0;
    for (const { x, z, r1, r2 } of spots) {
      if (made >= limit) break;
      const [name, w, d, h] = HOUSES[Math.floor(r2 * 2.999)];
      if (Math.max(Math.abs(x), Math.abs(z)) > 1990 || !free(x, z, 6.4)) continue;
      const yaw = axis + (r1 > 0.5 ? Math.PI / 2 : 0) + (r2 > 0.6 ? Math.PI : 0) + (r1 - 0.5) * 0.16;
      const c = Math.cos(yaw), n = Math.sin(yaw);
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].map(([a, b]) => [x + c * a * w / 2 + n * b * d / 2, z - n * a * w / 2 + c * b * d / 2]);
      if (corners.some(([a, b]) => { const m = terrain.maskAt(a, b); return m.road < 8.5 || m.river > 0.3; })) continue;
      const hs = corners.map(([a, b]) => y(a, b)), top = Math.max(...hs);
      if (top - Math.min(...hs) > 2.2) continue;
      items.push({ prop: name, x, y: top - 0.12, z, yaw });
      colliders.push({ shape: [w / 2, h / 2 + 1, d / 2], x, y: top + h / 2 - 1, z, yaw });
      block(x, z, 6.4);
      if (made % 4 === 1) flagSpans.push([[x, top + h + 1.5, z], [x + c * 13, top + h + 0.6 + r1, z - n * 13], 1.2]);
      made++;
    }
    return made;
  };
  village(home.x, home.z, 170, 40, heading(homeIndex));
  for (const v of others) village(v.x, v.z, 120, 16, 0.5);

  // --- Power line along the village road ---------------------------------------------------
  let before = null;
  for (let i = homeIndex - 120; i <= homeIndex + 150; i += Math.round(46 / pathStep)) {
    const a = beside(i, 8.2);
    if (!free(a.x, a.z, 1) || terrain.maskAt(a.x, a.z).road < 6.5) continue;
    const base = put('power_pole', a.x, a.z, a.yaw, [3.5, 0.14]);
    block(a.x, a.z, 1);
    const tips = [-0.65, 0, 0.65].map((o) => [a.x + Math.cos(a.yaw) * o, base + 7.09, a.z - Math.sin(a.yaw) * o]);
    if (before && Math.hypot(before[0][0] - tips[0][0], before[0][2] - tips[0][2]) < 110) before.forEach((p, k) => {
      const at = (t) => [0, 1, 2].map((c) => p[c] + (tips[k][c] - p[c]) * t - (c === 1 ? 3.2 * t * (1 - t) : 0));
      for (let j = 0; j < 10; j++) wires.push(...at(j / 10), ...at((j + 1) / 10));
    });
    before = tips;
  }

  // --- Dry-stone walls and poplars around the fields --------------------------------------------
  for (const side of [1, -1]) for (let i = homeIndex - 130; i < homeIndex + 130; i++) {
    const a = beside(i, side * 6.9), field = beside(i, side * 13);
    if (terrain.maskAt(field.x, field.z).farm < 0.5 || !free(a.x, a.z, 1.6) || fbm(i * 0.06, side * 9, 2, 8) < 0.42) continue;
    const base = y(a.x, a.z);
    const ahead = y(a.x + Math.sin(a.yaw) * 2, a.z + Math.cos(a.yaw) * 2), behind = y(a.x - Math.sin(a.yaw) * 2, a.z - Math.cos(a.yaw) * 2);
    items.push({ prop: 'stone_wall', x: a.x, y: base - 0.05, z: a.z, yaw: a.yaw, tiltX: 0 });
    if (Math.abs(ahead - behind) < 2.4) colliders.push({ shape: [0.27, 0.6, 2.05], x: a.x, y: base + 0.4, z: a.z, yaw: a.yaw });
  }
  for (const v of villages) for (let gx = -430; gx <= 430; gx += 8.5) for (let gz = -430; gz <= 430; gz += 8.5) {
    const r = hash2(gx * 2 | 0, gz * 2 | 0, 12), r2 = hash2(gx * 2 | 0, gz * 2 | 0, 13);
    const x = v.x + gx + (r - 0.5) * 6, z = v.z + gz + (r2 - 0.5) * 6;
    if (Math.max(Math.abs(x), Math.abs(z)) > 1990) continue;
    const m = terrain.maskAt(x, z);
    if (m.farm < 0.12 || m.road < 8 || m.water > 0.1) continue;
    if (r > 0.16 * smoothstep(0.5, 0.64, fbm(x * 0.017, z * 0.017, 3, 44)) * 3.2 || !free(x, z, 2)) continue;
    put(r2 > 0.5 ? 'poplar_a' : 'poplar_b', x, z, r2 * 6.28, [1.5, 0.16], 0.62 + r2 * 0.6);
    block(x, z, 1.4);
  }

  // --- Boulders: solid, so they are placed for the whole map up front -----------------------------
  const cell = 32;
  for (let cx = -62; cx < 62; cx++) for (let cz = -62; cz < 62; cz++) for (let k = 0; k < 2; k++) {
    const r = [0, 1, 2, 3].map((c) => hash2(cx * 4 + k, cz * 4 + c, 77));
    const x = (cx + r[0]) * cell, z = (cz + r[1]) * cell, m = terrain.maskAt(x, z);
    if (r[2] > (m.river > 0.4 ? 0.30 : 0.42) * smoothstep(0.35, 0.65, fbm(x * 0.008, z * 0.008, 3, 78)) * 1.6) continue;
    if (m.road < 9 || m.farm > 0.2 || m.water > 0.4) continue;
    const scale = 0.45 + r[3] ** 3 * 2.7;
    if (!free(x, z, scale)) continue;
    items.push({ prop: BOULDERS[(r[2] * 97 | 0) % 3], x, y: y(x, z) - 0.12 * scale, z, yaw: r[0] * 6.28, scale, tiltX: (r[1] - 0.5) * 0.5, tiltZ: (r[3] - 0.5) * 0.5 });
    if (scale > 0.6) colliders.push({ shape: [0.52 * scale], x, y: y(x, z) + 0.12 * scale, z });
  }

  // Behind the menus: parked on the road below the village, with the red cliffs behind.
  const park = homeIndex - 58;
  const showcase = { x: path[park][0], z: path[park][1], yaw: heading(park), view: 2.5 };

  return {
    items, colliders, flagSpans, wires, gates, spawn, showcase,
    landmarks: { villageIndex: homeIndex, chortens: items.filter((i) => i.prop === 'chorten').map(({ x, z }) => ({ x, z })) },
  };
}

/** Pebbles and thorn scrub for one cell near the camera. Too small to collide with. */
export function scatterCell(terrain, cx, cz, size, density) {
  const out = [];
  const total = Math.round(900 * density);
  for (let i = 0; i < total; i++) {
    const r = [0, 1, 2, 3].map((c) => hash2(cx * 331 + i, cz * 173 + c * 7919, 5));
    const x = (cx + r[0]) * size, z = (cz + r[1]) * size, m = terrain.maskAt(x, z);
    if (m.water > 0.25) continue;
    const isShrub = i % 18 === 0;
    if (isShrub) {
      if (m.road < 4.6 || m.river > 0.5 || m.farm > 0.4 || fbm(x * 0.03, z * 0.03, 2, 14) < 0.44) continue;
      out.push({ prop: 'shrub', x, y: terrain.heightAt(x, z) - 0.02, z, yaw: r[2] * 6.28, scale: 0.6 + r[3] * 1.0 });
    } else {
      if (m.road < 2.3 || (m.road < 5 && r[2] > 0.45)) continue;
      const scale = (0.4 + r[3] ** 3 * 2.2) * (m.river > 0.5 ? 1.25 : 1);
      out.push({ prop: i % 2 ? 'stone_a' : 'stone_b', x, y: terrain.heightAt(x, z) - 0.02 * scale, z, yaw: r[2] * 6.28, scale, tiltX: r[0] - 0.5, tiltZ: r[1] - 0.5 });
    }
  }
  return out;
}
