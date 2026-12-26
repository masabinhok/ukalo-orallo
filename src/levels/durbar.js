// Durbar Square: where its temples stand, on their mapped outlines, and what the houses around it look like.
import { FLOOR } from './cityBuildings.js';

const CENTRE = [-1362, -812], REACH = 118, LANE = 1.5;
// Model, a point inside the mapped outline, plinth steps, step height, side of the ground floor as a share of the plinth.
const TEMPLES = [
  ['maju_dega', -1412.1, -805.2, 9, 0.4, 0.42], ['kasthamandap', -1451, -768.6, 1, 0.4, 0.44], ['narayan', -1401.4, -826, 5, 0.38, 0.46], ['jagannath', -1308.9, -847.6, 3, 0.4, 0.56],
  ['gopinath', -1300.4, -863.5, 4, 0.38, 0.5], ['trailokya', -1402.1, -771.3, 5, 0.38, 0.48], ['shiva', -1457.9, -786.7, 3, 0.36, 0.52], ['saraswati', -1352.6, -846.4, 2, 0.36, 0.56],
  ['krishna', -1344.6, -859.1, 3, 0.38, 0.52], ['shiva_parvati', -1380.7, -821.7, 3, 0.4, 0.72], ['bell', -1360.6, -840, 3, 0.36, 0], ['niche', -1321.5, -856.3, 1, 0.36, 0], ['taleju', -1236.3, -876.1, 0, 0, 0], ['basantapur', -1297.9, -766.3, 0, 0, 1],
];
const GADDI = [-1350, -776], PALACE = [[-1304.5, -801.6], [-1279.8, -764.5], [-1328.6, -827.6], [-1366.8, -830.1], [-1315.5, -769.7], [-1328.9, -786.8], [-1345.4, -830.9], [-1349.1, -797.3], [-1330.7, -809.2], [-1289.7, -828.3], [-1362, -812.1]];

const contains = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
/** The rectangle around an outline, turned like its longest side. */
function fit(p) {
  let long = 0, yaw = 0;
  p.forEach((a, i) => { const b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > long) { long = l; yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]); } });
  const c = Math.cos(yaw), s = Math.sin(yaw), span = (v) => [Math.min(...v), Math.max(...v)], [u0, u1] = span(p.map((q) => q[0] * c - q[1] * s)), [v0, v1] = span(p.map((q) => q[0] * s + q[1] * c)), u = (u0 + u1) / 2, v = (v0 + v1) / 2;
  return { x: u * c + v * s, z: -u * s + v * c, yaw, w: u1 - u0, d: v1 - v0 };
}

// Open paving where people feed the pigeons: x, z, radius.
const FEEDING = [[-1332, -845, 6], [-1385, -790, 8], [-1340, -746, 9]];

export const square = { has: (x, z) => (x - CENTRE[0]) ** 2 + (z - CENTRE[1]) ** 2 < REACH * REACH || (x + 1236) ** 2 + (z + 876) ** 2 < 45 * 45 };

/** Takes the plain houses that the models replace out of the list and restyles the palace and the old town around it. */
export function layoutDurbar(terrain) {
  const items = [], colliders = [], y = (x, z) => terrain.heightAt(x, z);
  const solid = (x, z, yaw, w, h, d, base) => colliders.push({ shape: [w / 2, h / 2, d / 2], x, y: base + h / 2, z, yaw });
  const old = (houses) => {
    const gone = new Set(), at = (x, z) => houses.find((b) => contains(b.p, x, z)) ?? houses.reduce((m, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(m.x - x, m.z - z) ? b : m));
    for (const [prop, px, pz, steps, step, core] of TEMPLES) {
      const b = at(px, pz), r = fit(b.p), g = Math.max(...b.p.map((q) => y(...q)), y(r.x, r.z)) - (prop === 'taleju' ? 0.6 : 0.12);
      gone.add(b);
      // The guardians and the great door look towards the open square.
      const front = Math.atan2(CENTRE[0] - r.x, CENTRE[1] - r.z), turns = Math.round((front - r.yaw) / Math.PI) * Math.PI;
      const yaw = r.yaw + (Math.abs(r.w - r.d) < 1 ? Math.round((front - r.yaw) / (Math.PI / 2)) * (Math.PI / 2) : turns);
      items.push({ prop, x: r.x, y: g, z: r.z, yaw });
      if (prop === 'taleju') { let side = 44; for (let k = 0, h = 0; k < 12; k++) { solid(r.x, r.z, yaw, side, h + 1.95, side, g - 1); h += 0.95; side -= k === 6 ? 3.4 : 1.5; } continue; }
      if (prop === 'basantapur') { solid(r.x, r.z, yaw, 15.4, 24, 11.6, g - 1); continue; }
      const w = { maju_dega: 22.5, kasthamandap: 21.6, narayan: 12.8, jagannath: 14.7, gopinath: 10.4, trailokya: 13.1, shiva: 8.2, saraswati: 5.9, krishna: 11.7, shiva_parvati: 15.8, bell: 7.4, niche: 5.6 }[prop], d = { shiva_parvati: 11, bell: 7, niche: 5.2 }[prop] ?? w * 0.985;
      // Where the ground falls away, the first step would be too high: a landing goes round it.
      if (steps) solid(r.x, r.z, yaw, w + 1, 1.02, d + 1, g - 1);
      for (let k = 0; k < steps; k++) {
        const t = k / steps, last = core ? [w * core + 2 * LANE, d * core + 2 * LANE] : [w * 0.5, d * 0.5];
        solid(r.x, r.z, yaw, w + (last[0] - w) * t, (k + 1) * step + 1, d + (last[1] - d) * t, g - 1);
      }
      if (core) solid(r.x, r.z, yaw, w * core, 5, d * core, g + steps * step);
      if (prop === 'niche') solid(r.x - Math.sin(yaw) * 1.2, r.z - Math.cos(yaw) * 1.2, yaw, 4.6, 4, 0.8, g);
      if (prop === 'bell') solid(r.x, r.z, yaw, 2, 2.2, 2, g + 1.6);
    }
    // The palace: brick wings below tiled eaves, without shops, and the white court front on its longest wall.
    for (const [x, z] of PALACE) Object.assign(at(x, z), { style: 0, floors: 3, bare: true, eaves: true });
    const gaddi = Object.assign(at(...GADDI), { style: 1, floors: 3, bare: true, white: true });
    // Its two southern walls are not quite in line; the front stands before the one further out.
    const g = fit(gaddi.p), sn = Math.cos(g.yaw) > 0 ? 1 : -1, nx = Math.sin(g.yaw) * sn, nz = Math.cos(g.yaw) * sn, mx = g.x + nx * (g.d / 2), mz = g.z + nz * (g.d / 2), facing = Math.atan2(nx, nz);
    items.push({ prop: 'gaddi_front', x: mx, y: y(mx, mz) - 0.1, z: mz, yaw: facing, scale: g.w / 45 });
    solid(mx + nx * 0.5, mz + nz * 0.5, facing, g.w, 11, 1.1, y(mx, mz));
    const px = -1325.5, pz = -838.5;
    items.push({ prop: 'column', x: px, y: y(px, pz), z: pz, yaw: -0.19 });
    solid(px, pz, -0.19, 1.8, 3, 1.8, y(px, pz));
    // Platforms and small shelters in the open are mapped as houses, too.
    gone.add(at(-1362.3, -751.6));
    for (const h of houses) if (h.r < 5.5 && h.style !== 3 && square.has(h.x, h.z) && terrain.maskAt(h.x + h.r + 1.5, h.z).road < 6.5 && terrain.maskAt(h.x - h.r - 1.5, h.z).road < 6.5) Object.assign(h, { floors: 1, bare: true, style: 0, eaves: h.r > 1.8 });
    // Old brick houses around the square keep their tiled eaves.
    const kept = houses.filter((h) => !gone.has(h));
    for (const h of kept) if (!h.bare && h.style !== 3 && Math.hypot(h.x - CENTRE[0], h.z - CENTRE[1]) < 190 && h.r > 2.5 && (h.style === 0 || h.seed % 3)) { h.style = 0; h.floors = Math.min(h.floors, square.has(h.x, h.z) ? 4 : 5); h.eaves = true; h.top = h.y + h.floors * FLOOR; }
    for (const h of kept) h.top = h.y + h.floors * FLOOR;
    return kept;
  };
  return { items, colliders, old, square, feeding: FEEDING };
}
