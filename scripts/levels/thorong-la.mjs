// Thorong La, 5,416 m: the trail from High Camp over snow, moraine and frozen ponds to the pass.
import { distanceField, fbm, resample, smoothstep } from '../../src/levels/fields.js';
import { blur, clip, lerp, limitGrade, smooth1, smoothLine, wayBetween } from '../terrain-lib.mjs';

const BOX = '(28.77,83.925,28.812,83.98)', STEP = 4;

export default {
  center: { lat: 28.79, lon: 83.952 },
  query: `[out:json][timeout:60];(way["highway"]${BOX};node["natural"="saddle"]${BOX};node["place"]${BOX};way["natural"="water"]${BOX};);out geom;`,
  heightScale: 0.02, farCell: 160, farSink: 30, farFallback: 4500,
  shape,
};

function shape({ N, CELL, MIN, base, osm, toXZ, sample, grid }) {
  const named = (re) => { const e = osm.find((o) => o.type === 'node' && re.test(o.tags?.['name:en'] ?? o.tags?.name ?? '')); return toXZ(e.lat, e.lon); };
  const camp = named(/High Camp/i), pass = named(/Thorong La/i);
  const ways = osm.filter((e) => e.type === 'way' && e.tags.highway), beyond = toXZ(28.7965, 83.9285);
  const raw = [...wayBetween(ways, toXZ, camp, pass), ...wayBetween(ways, toXZ, pass, beyond).slice(1)];
  const trail = smoothLine(resample(clip(raw, 1960), STEP), 6);
  const top = trail.reduce((b, p, i) => { const d = Math.hypot(p[0] - pass[0], p[1] - pass[1]); return d < b[0] ? [d, i] : b; }, [Infinity, 0])[1];

  const ponds = osm.filter((e) => e.type === 'way' && e.tags.natural === 'water').map((e) => e.geometry.map((p) => toXZ(p.lat, p.lon)));
  const inside = (poly, x, z) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [d, e] = poly[j]; if ((b > z) !== (e > z) && x < ((d - a) * (z - b)) / (e - b) + a) c = !c; } return c; };
  const broad = blur(base, N, 9), h = new Float32Array(N * N), snow = new Float32Array(N * N), ice = new Float32Array(N * N), moraine = new Float32Array(N * N);

  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const k = z * N + x, px = MIN + x * CELL, pz = MIN + z * CELL, y = base[k];
    const gx = (base[z * N + Math.min(N - 1, x + 4)] - base[z * N + Math.max(0, x - 4)]) / (8 * CELL), gz = (base[Math.min(N - 1, z + 4) * N + x] - base[Math.max(0, z - 4) * N + x]) / (8 * CELL);
    const slope = Math.hypot(gx, gz), steep = smoothstep(0.55, 1.0, slope), hollow = smoothstep(-3, 5, broad[k] - y);
    // Ribs and couloirs in the faces.
    const warp = (fbm(px * 0.007, pz * 0.007, 3, 21) - 0.5) * 80, rib = Math.abs(fbm((px + warp) * 0.014, (pz - warp) * 0.014, 4, 31) - 0.5) * 2;
    let v = y + (rib - 0.28) * 30 * smoothstep(0.3, 0.95, slope) + (fbm(px * 0.05, pz * 0.05, 4, 41) - 0.5) * 7 * steep;
    // Moraine: heaps of stones between which the snow lies deep.
    const heaps = fbm(px * 0.022, pz * 0.022, 4, 51), m = smoothstep(0.46, 0.62, fbm(px * 0.0042, pz * 0.0042, 3, 61)) * smoothstep(0.62, 0.35, slope);
    v += (heaps - 0.5) * (2.2 + 7 * m) * smoothstep(0.7, 0.4, slope);
    // Wind packs the snow into long low waves.
    const drift = fbm(px * 0.03 + pz * 0.012, pz * 0.004 - px * 0.0015, 3, 71);
    const lying = smoothstep(1.02, 0.62, slope + (fbm(px * 0.02, pz * 0.02, 3, 81) - 0.5) * 0.5) * (0.62 + 0.38 * hollow) * smoothstep(0.72, 0.5, heaps * m + (rib < 0.12 ? -0.05 : 0.12) * steep);
    v += lying * (drift - 0.5) * 1.6;
    snow[k] = lying; moraine[k] = m;
    h[k] = lerp(v, y, smoothstep(1840, 2030, Math.max(Math.abs(px), Math.abs(pz))));
  }
  // Frozen ponds are level.
  for (const poly of ponds) {
    const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]), cells = [];
    for (let z = Math.max(1, Math.floor((Math.min(...zs) - MIN) / CELL)); z <= Math.min(N - 2, Math.ceil((Math.max(...zs) - MIN) / CELL)); z++) for (let x = Math.max(1, Math.floor((Math.min(...xs) - MIN) / CELL)); x <= Math.min(N - 2, Math.ceil((Math.max(...xs) - MIN) / CELL)); x++) if (inside(poly, MIN + x * CELL, MIN + z * CELL)) cells.push(z * N + x);
    const level = cells.reduce((s, k) => s + base[k], 0) / cells.length - 0.6;
    for (const k of cells) { h[k] = level; ice[k] = 1; snow[k] *= 0.4; }
  }

  // --- Trail: a bench cut into the slope, trodden and swept -------------------------------------------
  let profile = trail.map(([x, z]) => { let s = 0; for (const [a, b] of [[0, 0], [9, 0], [-9, 0], [0, 9], [0, -9]]) s += sample(base, x + a, z + b) / 5; return s; });
  profile = smooth1(limitGrade(smooth1(profile, 7), STEP, 0.19, 4000), 4);
  const field = distanceField(trail, grid, 60);
  for (let k = 0; k < N * N; k++) {
    const d = field.dist[k];
    if (d >= 60) continue;
    const i = field.along[k], i0 = Math.floor(i), y = lerp(profile[i0], profile[Math.min(i0 + 1, profile.length - 1)], i - i0), px = MIN + (k % N) * CELL, pz = MIN + Math.floor(k / N) * CELL;
    const width = Math.min(50, 7 + Math.abs(h[k] - y) * 1.3);
    h[k] = lerp(y + (fbm(px * 0.1, pz * 0.1, 2, 101) - 0.5) * 0.25, h[k], smoothstep(4.2, 4.2 + width, d));
    if (d < 7) ice[k] = 0;
    snow[k] = lerp(Math.max(snow[k], 0.55), snow[k], smoothstep(5, 14, d));
  }
  // The 2 m grid cannot show a crest sharper than this, as between two arms of a bend: it would turn into teeth.
  let active = Array.from({ length: N * N }, (_, k) => k);
  for (let pass = 0; pass < 300 && active.length; pass++) {
    const next = new Set();
    for (const k of active) {
      const x = k % N, z = Math.floor(k / N);
      if (x < 1 || z < 1 || x > N - 2 || z > N - 2 || field.dist[k] < 6) continue;
      const a = (h[k - 1] + h[k + 1]) / 2, b = (h[k - N] + h[k + N]) / 2, c = (h[k - N - 1] + h[k + N + 1]) / 2, d = (h[k - N + 1] + h[k + N - 1]) / 2;
      if (Math.max(Math.abs(h[k] - a), Math.abs(h[k] - b), Math.abs(h[k] - c), Math.abs(h[k] - d)) <= 1.6) continue;
      h[k] = lerp(h[k], (a + b + c + d) / 4, 0.7);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) next.add(k + dz * N + dx);
    }
    active = [...next];
  }
  console.log(`cells still too sharp: ${active.length}`);
  let steepest = 0;
  for (let i = 1; i <= top; i++) steepest = Math.max(steepest, Math.abs(profile[i] - profile[i - 1]) / STEP);
  console.log(`trail ${((trail.length * STEP) / 1000).toFixed(2)} km, to the pass ${((top * STEP) / 1000).toFixed(2)} km, climbs ${(profile[top] - profile[0]).toFixed(0)} m, steepest ${(steepest * 100).toFixed(0)} %, ponds ${ponds.length}`);

  const round = (v) => Math.round(v * 100) / 100, at = (p) => ({ x: round(p[0]), z: round(p[1]) });
  return {
    h,
    masks: [(k) => (field.dist[k] / 16) * 255, (k) => snow[k] * 255, (k) => ice[k] * 255, (k) => moraine[k] * 255],
    info: { pathStep: STEP, path: trail.map((p) => p.map(round)), camp: at(camp), pass: { ...at(trail[top]), index: top } },
    color: (k) => (field.dist[k] < 4 ? [255, 60, 30] : ice[k] > 0.5 ? [90, 150, 190] : [110 + 130 * snow[k], 105 + 138 * snow[k], 100 + 148 * snow[k]]),
  };
}
