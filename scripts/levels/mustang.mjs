// Upper Mustang around Chhusang, between Tangbe and Chele: dry canyon, braided river, farm terraces.
import { distanceField, fbm, hash2, resample, smoothstep } from '../../src/levels/fields.js';
import { chain, clip, lerp, limitGrade, smooth1, smoothLine } from '../terrain-lib.mjs';

const BOX = '(28.885,83.78,28.945,83.85)';

export default {
  center: { lat: 28.9125, lon: 83.816 },
  query: `[out:json][timeout:60];(way["highway"]${BOX};way["waterway"]${BOX};node["place"]${BOX};);out geom;`,
  farFallback: 3500,
  shape,
};

function shape({ N, CELL, MIN, base, osm, toXZ, sample, grid }) {
  const STEP = 4;
  const osmRoad = chain(osm.filter((e) => e.type === 'way' && e.tags.highway === 'primary' && e.geometry.some((p) => p.lat > 28.888 && p.lat < 28.935 && p.lon > 83.79)), toXZ);
  const road = smoothLine(resample(clip(osmRoad, 2010), STEP), 10);
  const river = smoothLine(resample(clip(chain(osm.filter((e) => e.type === 'way' && e.tags.waterway === 'river'), toXZ), 2300), 8), 6);

  // --- River: level bed with braided channels --------------------------------------------
  const riverField = distanceField(river, grid, 420);
  let bed = river.map(([x, z]) => { // lowest ground near the line; it must fall going downstream
    let m = Infinity;
    for (let a = 0; a < 12; a++) for (const r of [0, 25, 50]) m = Math.min(m, sample(base, x + Math.cos(a / 12 * 6.283) * r, z + Math.sin(a / 12 * 6.283) * r));
    return m;
  });
  for (let i = 1; i < bed.length; i++) bed[i] = Math.max(bed[i], bed[i - 1]);
  bed = smooth1(bed, 14);
  const h = new Float32Array(N * N), riverbed = new Float32Array(N * N), water = new Float32Array(N * N);
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const k = z * N + x, px = MIN + x * CELL, pz = MIN + z * CELL, y = base[k];
    // Slope from the smooth DEM decides where rock detail goes.
    const gx = (base[z * N + Math.min(N - 1, x + 4)] - base[z * N + Math.max(0, x - 4)]) / (8 * CELL);
    const gz = (base[Math.min(N - 1, z + 4) * N + x] - base[Math.max(0, z - 4) * N + x]) / (8 * CELL);
    const slope = Math.hypot(gx, gz);
    const steep = smoothstep(0.34, 0.75, slope);

    let v = y + (fbm(px * 0.035, pz * 0.035, 4, 11) - 0.5) * (0.7 + 5.5 * smoothstep(0.12, 0.5, slope));
    // Erosion gullies: ridged noise, deeper on steeper ground.
    const warp = (fbm(px * 0.006, pz * 0.006, 3, 21) - 0.5) * 90;
    const ridge = Math.abs(fbm((px + warp) * 0.016, (pz - warp) * 0.016, 4, 31) - 0.5) * 2;
    v += (ridge - 0.28) * 34 * smoothstep(0.22, 0.8, slope);
    // Harder and softer rock layers: ledges and short cliffs, which a 30 m DEM cannot show.
    const s = 38 + 26 * fbm(px * 0.0016, pz * 0.0016, 2, 41);
    const lift = (fbm(px * 0.009, pz * 0.009, 5, 51) - 0.5) * 95;
    const q = (v + lift) / s, f = q - Math.floor(q);
    const ledge = (Math.floor(q) + 0.3 * f + 0.7 * smoothstep(0.38, 0.74, f)) * s - lift;
    const banded = smoothstep(0.42, 0.62, fbm(px * 0.0045, pz * 0.0045, 3, 111)); // only some faces are layered
    v = lerp(v, ledge, steep * (0.12 + 0.68 * banded));

    const d = riverField.dist[k];
    if (d < 420) {
      const i = riverField.along[k], i0 = Math.floor(i), level = lerp(bed[i0], bed[Math.min(i0 + 1, bed.length - 1)], i - i0);
      const flat = smoothstep(7, 2.5, y - level) * smoothstep(420, 300, d) * smoothstep(0.3, 0.15, slope);
      const bars = fbm(px * 0.03, pz * 0.012, 4, 61);
      const main = smoothstep(1, 0, d / (13 + 16 * fbm(px * 0.01, pz * 0.01, 2, 71)));
      const w2 = (fbm(px * 0.004, pz * 0.004, 2, 91) - 0.5) * 120;
      const braid = Math.abs(fbm((px + w2) * 0.009, pz * 0.0035, 3, 81) - 0.5);
      const side = smoothstep(0.035, 0.008, braid) * smoothstep(260, 120, d) * 0.7;
      const wet = Math.max(main, side) * smoothstep(0.5, 0.9, flat);
      v = lerp(v, level + 0.6 + (bars - 0.45) * 2.6, flat);
      v = lerp(v, level - 0.15, wet * 0.9);
      riverbed[k] = flat;
      water[k] = wet;
    }
    // Blend back to the plain DEM at the border, where the distant mesh takes over.
    h[k] = lerp(v, y, smoothstep(1840, 2030, Math.max(Math.abs(px), Math.abs(pz))));
  }

  // --- Farm terraces around the villages ------------------------------------------------
  const villages = osm.filter((e) => e.type === 'node' && e.tags.place).map((e) => ({ name: e.tags['name:en'] ?? e.tags.name, xz: toXZ(e.lat, e.lon) }))
    .filter((v) => Math.max(...v.xz.map(Math.abs)) < 1980);
  const farm = new Float32Array(N * N);
  for (const { xz: [vx, vz] } of villages) {
    const R = 430;
    for (let z = Math.max(0, Math.floor((vz - R - MIN) / CELL)); z < Math.min(N, (vz + R - MIN) / CELL); z++) for (let x = Math.max(0, Math.floor((vx - R - MIN) / CELL)); x < Math.min(N, (vx + R - MIN) / CELL); x++) {
      const k = z * N + x, px = MIN + x * CELL, pz = MIN + z * CELL, d = Math.hypot(px - vx, pz - vz);
      const e = 6, slope = Math.hypot(base[z * N + Math.min(N - 1, x + e)] - base[z * N + Math.max(0, x - e)], base[Math.min(N - 1, z + e) * N + x] - base[Math.max(0, z - e) * N + x]) / (2 * e * CELL);
      const w = smoothstep(R, R * 0.7, d + (fbm(px * 0.01, pz * 0.01, 3, 5) - 0.5) * 220) * smoothstep(0.27, 0.17, slope) * (1 - smoothstep(0.02, 0.3, riverbed[k]));
      if (w <= 0) continue;
      const step = 1.3, q = h[k] / step, f = q - Math.floor(q);
      h[k] = lerp(h[k], (Math.floor(q) + smoothstep(0.78, 1, f)) * step, w);
      // Fields end at walls and paths, so leave gaps between plots.
      const plot = hash2(Math.floor((px + pz * 0.3) / 34), Math.floor((pz - px * 0.3) / 26), 7);
      farm[k] = w * (plot > 0.28 ? 1 : 0.15);
    }
  }

  // --- Road: smooth profile, cut into the slopes -----------------------------------------
  let profile = road.map(([x, z]) => {
    let s = 0;
    for (const [dx, dz] of [[0, 0], [8, 0], [-8, 0], [0, 8], [0, -8]]) s += sample(base, x + dx, z + dz) / 5;
    return s;
  });
  // Where the road meets the riverbed it runs on a low bank above the water.
  profile = profile.map((y, i) => { const k = Math.round((road[i][1] - MIN) / CELL) * N + Math.round((road[i][0] - MIN) / CELL); return riverbed[k] > 0.3 ? Math.max(y, h[k] + 0.7) : y; });
  profile = smooth1(profile, 7);
  profile = limitGrade(profile, STEP, 0.13); // steeper pieces are DEM noise, not the real road
  profile = smooth1(profile, 3);
  const roadField = distanceField(road, grid, 60);
  for (let k = 0; k < N * N; k++) {
    const d = roadField.dist[k];
    if (d >= 60) continue;
    const i = roadField.along[k], i0 = Math.floor(i);
    const y = lerp(profile[i0], profile[Math.min(i0 + 1, profile.length - 1)], i - i0);
    const px = MIN + (k % N) * CELL, pz = MIN + Math.floor(k / N) * CELL;
    const rough = (fbm(px * 0.11, pz * 0.11, 2, 101) - 0.5) * 0.22; // gentle bumps
    const width = Math.min(50, 5 + Math.max(7, Math.abs(h[k] - y) * 1.15));
    h[k] = lerp(y + rough, h[k], smoothstep(4.6, 4.6 + width, d));
    if (d < 6) { water[k] *= 0; farm[k] = 0; riverbed[k] *= smoothstep(3, 6, d); }
  }

  const round = (v) => Math.round(v * 100) / 100;
  return {
    h,
    masks: [(k) => (roadField.dist[k] / 16) * 255, (k) => riverbed[k] * 255, (k) => water[k] * 255, (k) => farm[k] * 255],
    info: { pathStep: STEP, path: road.map((p) => p.map(round)), villages: villages.map((v) => ({ name: v.name, x: round(v.xz[0]), z: round(v.xz[1]) })) },
    color: (k) => (roadField.dist[k] < 5 ? [255, 60, 30] : water[k] > 0.3 ? [60, 100, 150] : farm[k] > 0.5 ? [130, 140, 70] : riverbed[k] > 0.5 ? [170, 170, 165] : [205, 175, 140]),
  };
}
