// BP Highway at Sindhuli Gadhi: a narrow paved road that climbs through forest in stacked hairpins.
import { distanceField, fbm, resample, smoothstep } from '../../src/levels/fields.js';
import { chain, clip, lerp, limitGrade, smooth1, smoothLine } from '../terrain-lib.mjs';

const BOX = '(27.274,85.962,27.319,86.013)';
const STEP = 3;
const ROUTE = 4800; // metres of road that are the ride; it ends at the fort

export default {
  center: { lat: 27.29611, lon: 85.98737 },
  query: `[out:json][timeout:60];(way["highway"]${BOX};way["waterway"]${BOX};way["landuse"]${BOX};way["natural"]${BOX};way["building"]${BOX};node["place"]${BOX};);out geom;`,
  heightScale: 0.005, // fine steps, or smooth asphalt shows ripples
  farCell: 256, farSink: 60,
  shape,
};

/** Gaussian blur by three box passes; `r` in cells. */
function blur(src, n, r) {
  let a = Float32Array.from(src), b = new Float32Array(src.length);
  for (let pass = 0; pass < 6; pass++) {
    const dx = pass % 2 ? n : 1, dy = pass % 2 ? 1 : n;
    for (let j = 0; j < n; j++) {
      let sum = 0;
      const at = (i) => a[j * dy + Math.min(n - 1, Math.max(0, i)) * dx];
      for (let i = -r; i <= r; i++) sum += at(i);
      for (let i = 0; i < n; i++) { b[j * dy + i * dx] = sum / (2 * r + 1); sum += at(i + r + 1) - at(i - r); }
    }
    [a, b] = [b, a];
  }
  return a;
}

function shape({ N, CELL, MIN, base, osm, toXZ, sample, grid }) {
  // The DEM measures treetops. A 20 m blur takes most of the canopy out.
  const ground = blur(base, N, 5);
  const fort = osm.find((e) => e.type === 'node' && e.tags.place && /Gadhi/i.test(e.tags['name:en'] ?? ''));
  const [fx, fz] = toXZ(fort.lat, fort.lon);
  let road = smoothLine(resample(clip(chain(osm.filter((e) => e.type === 'way' && e.tags.highway === 'trunk'), toXZ), 2030), STEP), 6);
  const near = (line, x, z) => line.reduce((m, p, i) => { const d = Math.hypot(p[0] - x, p[1] - z); return d < m[0] ? [d, i] : m; }, [Infinity, 0]);
  if (near(road, fx, fz)[1] < road.length / 2) road.reverse(); // uphill, towards the fort
  const top = near(road, fx, fz)[1];

  // --- Height profile: smooth, because the real road climbs steadily through the bends ---------
  let profile = road.map(([x, z]) => sample(ground, x, z));
  profile = smooth1(limitGrade(smooth1(profile, 16), STEP, 0.1, 6000), 6);

  // --- Terrain: the road is fixed, the open hillside is the DEM, the slopes between are solved ----
  const field = distanceField(road, grid, 90);
  const roadY = (k) => { const i = field.along[k], i0 = Math.floor(i); return lerp(profile[i0], profile[Math.min(i0 + 1, profile.length - 1)], i - i0); };
  const h = Float32Array.from(ground);
  // Level strip beside the road, in metres from its middle. It is wider than the road, because one
  // terrain triangle spans almost 3 m; where two arms of a hairpin run close it has to be narrower.
  const half = smooth1(road.map((p, i) => {
    let other = Infinity;
    for (let j = 0; j < road.length; j++) if (Math.abs(j - i) > 14) other = Math.min(other, Math.hypot(road[j][0] - p[0], road[j][1] - p[1]));
    return Math.min(7.6, Math.max(4.2, other / 2 - 1.5));
  }), 3);
  const halfAt = (k) => half[Math.round(field.along[k])] ?? 7.6;

  // Level lay-bys for the tea houses, where the hill beside the road is gentlest.
  const PAD = 8.5, first = Math.max(0, top - Math.round(ROUTE / STEP)), along = top + 30 - first, pads = [];
  for (const [from, to] of [[0.03, 0.09], [0.3, 0.42], [0.58, 0.72], [0.955, 0.98]]) {
    let best = null;
    for (let i = first + Math.round(from * along); i < first + Math.round(to * along); i++) for (const side of [1, -1]) {
      const a = road[i - 2], b = road[i + 2], yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
      const x = road[i][0] + Math.cos(yaw) * side * 12.5, z = road[i][1] - Math.sin(yaw) * side * 12.5;
      if (near(road, x, z)[0] < 12) continue;
      let cost = 0;
      for (let q = 0; q < 8; q++) cost += Math.abs(sample(ground, x + Math.cos(q * 0.785) * 9, z + Math.sin(q * 0.785) * 9) - profile[i]);
      if (!best || cost < best.cost) best = { cost, x, z, i, side, yaw: yaw - side * Math.PI / 2 };
    }
    if (best) pads.push(best);
  }
  const padAt = (x, z) => pads.find((p) => Math.hypot(p.x - x, p.z - z) < PAD);
  const free = [], hold = [];
  for (let z = 1; z < N - 1; z++) for (let x = 1; x < N - 1; x++) {
    const k = z * N + x, d = field.dist[k];
    if (d >= 90) continue;
    const HALF = halfAt(k);
    const pad = padAt(MIN + x * CELL, MIN + z * CELL);
    if (pad && d > HALF) { h[k] = profile[pad.i]; continue; }
    // Start from the nearest road height, so the solver begins close to the answer.
    h[k] = lerp(roadY(k), ground[k], smoothstep(HALF, 60, d));
    if (d > HALF) { free.push(k); hold.push(0.0015 + 0.25 * smoothstep(30, 90, d)); }
  }
  for (let pass = 0; pass < 260; pass++) for (let i = 0; i < free.length; i++) {
    const k = free[i], w = hold[i];
    const v = (h[k - 1] + h[k + 1] + h[k - N] + h[k + N] + w * ground[k]) / (4 + w);
    h[k] += 1.6 * (v - h[k]);
  }

  const forest = new Float32Array(N * N), bank = new Float32Array(N * N), field2 = new Float32Array(N * N);
  // --- Relief and land cover -----------------------------------------------------------------------
  const homes = osm.filter((e) => e.type === 'way' && e.tags.building).map((e) => toXZ(e.geometry[0].lat, e.geometry[0].lon));
  const places = osm.filter((e) => e.type === 'node' && e.tags.place).map((e) => ({ name: e.tags['name:en'] ?? e.tags.name, xz: toXZ(e.lat, e.lon) })).filter((p) => Math.max(...p.xz.map(Math.abs)) < 1980);
  const open = new Float32Array(N * N);
  for (const [cx, cz, R] of [...places.map((p) => [...p.xz, 200]), ...homes.map((p) => [...p, 60])]) {
    for (let z = Math.max(0, Math.floor((cz - R - MIN) / CELL)); z < Math.min(N, (cz + R - MIN) / CELL); z++) for (let x = Math.max(0, Math.floor((cx - R - MIN) / CELL)); x < Math.min(N, (cx + R - MIN) / CELL); x++) {
      const k = z * N + x;
      open[k] = Math.max(open[k], smoothstep(R, R * 0.45, Math.hypot(MIN + x * CELL - cx, MIN + z * CELL - cz)));
    }
  }
  const plain = Float32Array.from(h);
  for (let z = 1; z < N - 1; z++) for (let x = 1; x < N - 1; x++) {
    const k = z * N + x, px = MIN + x * CELL, pz = MIN + z * CELL, d = field.dist[k];
    const HALF = halfAt(k);
    const pad = pads.reduce((m, p) => Math.min(m, Math.hypot(p.x - px, p.z - pz)), 1e9);
    const slope = Math.hypot(plain[k + 1] - plain[k - 1], plain[k + N] - plain[k - N]) / (2 * CELL);
    const edge = smoothstep(1840, 2030, Math.max(Math.abs(px), Math.abs(pz)));
    const away = smoothstep(HALF + 1, 34, d) * smoothstep(PAD, PAD + 20, pad) * (1 - edge);
    // Water runs down the slopes: shallow gullies, plus humps under the trees.
    const warp = (fbm(px * 0.007, pz * 0.007, 3, 21) - 0.5) * 80;
    const gully = Math.abs(fbm((px + warp) * 0.013, (pz - warp) * 0.013, 3, 31) - 0.5) * 2;
    h[k] += away * ((gully - 0.3) * 11 * smoothstep(0.15, 0.6, slope) + (fbm(px * 0.045, pz * 0.045, 3, 11) - 0.5) * 3);
    // Farm terraces around the houses.
    const farm = smoothstep(0.35, 0.65, open[k] + (fbm(px * 0.012, pz * 0.012, 3, 5) - 0.5) * 0.7) * smoothstep(0.75, 0.5, slope) * smoothstep(7, 11, d) * smoothstep(PAD, PAD + 5, pad);
    if (farm > 0) {
      const step = 1.6, q = h[k] / step, f = q - Math.floor(q);
      h[k] = lerp(h[k], (Math.floor(q) + smoothstep(0.7, 1, f)) * step, farm * away);
    }
    field2[k] = farm;
    // The road is cut into the hill: bare soil and rock above it, scree below.
    bank[k] = Math.max(smoothstep(0.8, 1.3, slope) * smoothstep(15, 8, d), 0.7 * smoothstep(PAD + 3, PAD - 1, pad));
    const clearing = smoothstep(0.30, 0.42, fbm(px * 0.006, pz * 0.006, 3, 44));
    forest[k] = (1 - farm) * (1 - bank[k]) * smoothstep(5.5, 9, d) * (0.55 + 0.45 * clearing) * smoothstep(2.2, 1.5, slope);
  }
  // The outermost ring meets the distant mesh, which is the plain DEM.
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const e = smoothstep(1840, 2030, Math.max(Math.abs(MIN + x * CELL), Math.abs(MIN + z * CELL))), k = z * N + x;
    if (e > 0 && field.dist[k] > halfAt(k)) h[k] = lerp(h[k], base[k], e * smoothstep(halfAt(k), 40, field.dist[k]));
  }

  // --- Report: is it rideable? ------------------------------------------------------------------------
  const start = Math.max(0, top - Math.round(ROUTE / STEP)), route = road.slice(start, Math.min(road.length, top + 30));
  let tight = Infinity, steepest = 0, close = Infinity;
  const bends = [];
  for (let i = 4; i < route.length - 4; i++) {
    const [a, b, c] = [route[i - 4], route[i], route[i + 4]];
    const A = Math.hypot(b[0] - a[0], b[1] - a[1]), B = Math.hypot(c[0] - b[0], c[1] - b[1]), C = Math.hypot(c[0] - a[0], c[1] - a[1]);
    const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2, r = area < 1e-3 ? Infinity : (A * B * C) / (4 * area);
    tight = Math.min(tight, r);
    if (r < 16 && !(i - bends.at(-1) < 12)) bends.push(i);
    steepest = Math.max(steepest, Math.abs(profile[start + i + 1] - profile[start + i]) / STEP);
    for (let j = i + 24; j < route.length; j += 2) close = Math.min(close, Math.hypot(route[j][0] - b[0], route[j][1] - b[1]));
  }
  let wall = 0;
  for (const k of free) if (field.dist[k] < 14) wall = Math.max(wall, Math.abs(h[k] - h[k + 1]) / CELL, Math.abs(h[k] - h[k + N]) / CELL);
  console.log(`road ${((road.length * STEP) / 1000).toFixed(1)} km, ride ${((route.length * STEP) / 1000).toFixed(2)} km, climbs ${(profile[Math.min(road.length - 1, top)] - profile[start]).toFixed(0)} m`);
  console.log(`tightest radius ${tight.toFixed(1)} m, sharp bends ${bends.length}, steepest grade ${(steepest * 100).toFixed(1)} %, closest arms ${close.toFixed(0)} m, steepest slope beside road ${wall.toFixed(1)}; buildings ${homes.length}, places ${places.map((p) => p.name)}`);

  const round = (v) => Math.round(v * 100) / 100;
  return {
    h,
    masks: [(k) => (field.dist[k] / 16) * 255, (k) => forest[k] * 255, (k) => bank[k] * 255, (k) => field2[k] * 255],
    info: {
      pathStep: STEP, path: route.map((p) => p.map(round)), road: road.filter((_, i) => i % 3 === 0).map((p) => p.map(round)),
      pads: pads.map((p) => ({ x: round(p.x), z: round(p.z), yaw: round(p.yaw), index: p.i - start, side: p.side })),
      fort: { x: round(fx), z: round(fz) }, places: places.map((p) => ({ name: p.name, x: round(p.xz[0]), z: round(p.xz[1]) })), homes: homes.filter((p) => Math.max(...p.map(Math.abs)) < 1950).map((p) => p.map(round)),
    },
    color: (k) => (field.dist[k] < 4 ? (field.along[k] >= start && field.along[k] <= start + route.length ? [255, 60, 30] : [220, 220, 220]) : bank[k] > 0.4 ? [190, 140, 90] : field2[k] > 0.5 ? [190, 200, 90] : [70 + 60 * (1 - forest[k]), 130, 60]),
  };
}
