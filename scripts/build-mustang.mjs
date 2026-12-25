// Builds the Upper Mustang level data from open data.
//   Copernicus GLO-30 DEM  -> terrain heights and the distant mountains
//   OpenStreetMap          -> road, river and village positions
// Usage: node scripts/build-mustang.mjs     (downloads are cached in data/mustang)
// Output: public/assets/mustang/{height,masks,light,far}.bin and level.json
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fromFile, fromUrl } from 'geotiff';
import sharp from 'sharp';
import { bakeLight, distanceField, fbm, hash2, resample, smoothstep } from '../src/levels/fields.js';
import { SUN } from '../src/levels/sun.js';

const CENTER = { lat: 28.9125, lon: 83.816 }; // Chhusang, between Tangbe and Chele
const N = 2049, CELL = 2, MIN = -((N - 1) * CELL) / 2;
const FAR_N = 513, FAR_CELL = 128, FAR_MIN = -((FAR_N - 1) * FAR_CELL) / 2;
const M_LAT = 110852, M_LON = 111320 * Math.cos((CENTER.lat * Math.PI) / 180);
const RAW = 'data/mustang', OUT = 'public/assets/mustang';
const lerp = (a, b, t) => a + (b - a) * t;
const toXZ = (lat, lon) => [(lon - CENTER.lon) * M_LON, -(lat - CENTER.lat) * M_LAT]; // x east, z south
const toLatLon = (x, z) => [CENTER.lat - z / M_LAT, CENTER.lon + x / M_LON];
const demUrl = (lat, lon) => {
  const id = `Copernicus_DSM_COG_10_N${lat}_00_E0${lon}_00_DEM`;
  return `https://copernicus-dem-30m.s3.amazonaws.com/${id}/${id}.tif`;
};
await fs.mkdir(RAW, { recursive: true });
await fs.mkdir(OUT, { recursive: true });

// --- Sources ------------------------------------------------------------------
if (!existsSync(`${RAW}/N28.tif`)) {
  const res = await fetch(demUrl(28, 83));
  if (!res.ok) throw new Error(`DEM: ${res.status}`);
  await fs.writeFile(`${RAW}/N28.tif`, Buffer.from(await res.arrayBuffer()));
}
if (!existsSync(`${RAW}/osm.json`)) {
  const box = '(28.885,83.78,28.945,83.85)';
  const data = `[out:json][timeout:60];(way["highway"]${box};way["waterway"]${box};node["place"]${box};);out geom;`;
  const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ data }), headers: { 'User-Agent': 'ukalo-orallo-build/1.0' } });
  if (!res.ok) throw new Error(`Overpass: ${res.status}`);
  await fs.writeFile(`${RAW}/osm.json`, await res.text());
}
const osm = JSON.parse(await fs.readFile(`${RAW}/osm.json`, 'utf8')).elements;

// --- Base heights: DEM window, bicubic ------------------------------------------
const tif = await (await fromFile(`${RAW}/N28.tif`)).getImage();
const RES = tif.getWidth();
const [latN, lonW] = toLatLon(MIN - 200, MIN - 200), [latS, lonE] = toLatLon(-MIN + 200, -MIN + 200);
const win = [Math.floor((lonW - 83) * RES), Math.floor((29 - latN) * RES), Math.ceil((lonE - 83) * RES), Math.ceil((29 - latS) * RES)];
const dem = (await tif.readRasters({ window: win }))[0], demW = win[2] - win[0], demH = win[3] - win[1];
const cubic = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
const demAt = (x, z) => {
  const [lat, lon] = toLatLon(x, z);
  const gx = (lon - 83) * RES - win[0] - 0.5, gy = (29 - lat) * RES - win[1] - 0.5;
  const xi = Math.floor(gx), yi = Math.floor(gy);
  const px = (i, j) => dem[Math.min(demH - 1, Math.max(0, j)) * demW + Math.min(demW - 1, Math.max(0, i))];
  const row = (j) => cubic(px(xi - 1, j), px(xi, j), px(xi + 1, j), px(xi + 2, j), gx - xi);
  return cubic(row(yi - 1), row(yi), row(yi + 1), row(yi + 2), gy - yi);
};
const base = new Float32Array(N * N);
for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) base[z * N + x] = demAt(MIN + x * CELL, MIN + z * CELL);
const grid = { n: N, cell: CELL, minX: MIN, minZ: MIN };
const sample = (a, x, z) => {
  const gx = Math.min(N - 1.001, Math.max(0, (x - MIN) / CELL)), gz = Math.min(N - 1.001, Math.max(0, (z - MIN) / CELL));
  const xi = gx | 0, zi = gz | 0, fx = gx - xi, fz = gz - zi, k = zi * N + xi;
  return lerp(lerp(a[k], a[k + 1], fx), lerp(a[k + N], a[k + N + 1], fx), fz);
};

// --- Lines from OSM ---------------------------------------------------------------
/** Joins ways that share end points into the longest chain, south to north. */
function chain(ways) {
  const segs = ways.map((w) => w.geometry.map((p) => toXZ(p.lat, p.lon)));
  const same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1;
  let best = [];
  while (segs.length) {
    let line = segs.pop(), grew = true;
    while (grew) {
      grew = false;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (same(line.at(-1), s[0])) line = line.concat(s.slice(1));
        else if (same(line.at(-1), s.at(-1))) line = line.concat(s.slice(0, -1).reverse());
        else if (same(line[0], s.at(-1))) line = s.slice(0, -1).concat(line);
        else if (same(line[0], s[0])) line = s.slice(1).reverse().concat(line);
        else continue;
        segs.splice(i, 1); grew = true; break;
      }
    }
    if (line.length > best.length) best = line;
  }
  return best[0][1] < best.at(-1)[1] ? best.reverse() : best;
}
const clip = (line, limit) => { // longest run inside the square
  let best = [], run = [];
  for (const p of [...line, [Infinity, 0]]) {
    if (Math.abs(p[0]) < limit && Math.abs(p[1]) < limit) run.push(p);
    else { if (run.length > best.length) best = run; run = []; }
  }
  return best;
};
const smoothLine = (line, passes) => {
  for (let k = 0; k < passes; k++) line = line.map((p, i) => (i === 0 || i === line.length - 1 ? p : [0, 1].map((c) => (line[i - 1][c] + 2 * p[c] + line[i + 1][c]) / 4)));
  return line;
};
const smooth1 = (a, sigma) => {
  const r = Math.ceil(sigma * 3);
  return a.map((_, i) => {
    let s = 0, w = 0;
    for (let j = Math.max(0, i - r); j <= Math.min(a.length - 1, i + r); j++) { const g = Math.exp(-((j - i) ** 2) / (2 * sigma * sigma)); s += a[j] * g; w += g; }
    return s / w;
  });
};
const STEP = 4;
const osmRoad = chain(osm.filter((e) => e.type === 'way' && e.tags.highway === 'primary' && e.geometry.some((p) => p.lat > 28.888 && p.lat < 28.935 && p.lon > 83.79)));
const road = smoothLine(resample(clip(osmRoad, 2010), STEP), 10);
const river = smoothLine(resample(clip(chain(osm.filter((e) => e.type === 'way' && e.tags.waterway === 'river')), 2300), 8), 6);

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
const MAX_GRADE = 0.13; // steeper pieces are DEM noise, not the real road
for (let pass = 0; pass < 200; pass++) {
  let moved = 0;
  for (let i = 1; i < profile.length; i++) {
    const over = Math.abs(profile[i] - profile[i - 1]) - MAX_GRADE * STEP;
    if (over > 0.001) { const s = Math.sign(profile[i] - profile[i - 1]) * over * 0.5; profile[i] -= s; profile[i - 1] += s; moved += over; }
  }
  if (moved < 0.05) break;
}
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

// --- Bake and write ------------------------------------------------------------------------
let lo = Infinity, hi = -Infinity;
for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
for (let k = 0; k < h.length; k++) h[k] -= lo;
console.log(`heights ${lo.toFixed(0)}..${hi.toFixed(0)} m, road ${((road.length * STEP) / 1000).toFixed(2)} km, villages ${villages.map((v) => v.name)}`);
console.time('light');
const light = bakeLight(h, N, CELL, SUN, { rays: 10, reach: 900 });
console.timeEnd('light');

const pack = async (name, data) => {
  const z = gzipSync(data, { level: 9 });
  await fs.writeFile(`${OUT}/${name}.bin`, z);
  console.log(name, `${(z.length / 1048576).toFixed(2)} MB`);
};
/** 16-bit heights as row deltas with split bytes, which gzip packs much better. */
const packHeights = (a, n, scale) => {
  const out = Buffer.alloc(n * n * 2);
  let prev = 0;
  for (let k = 0; k < n * n; k++) {
    const q = Math.round(a[k] / scale), left = k % n ? prev : k ? Math.round(a[k - n] / scale) : 0;
    const d = (q - left) & 0xffff;
    out[k] = d & 255; out[n * n + k] = d >> 8;
    prev = q;
  }
  return out;
};
const planes = (n, ...fns) => { const b = Buffer.alloc(n * n * fns.length); fns.forEach((f, c) => { for (let k = 0; k < n * n; k++) b[c * n * n + k] = Math.min(255, Math.max(0, Math.round(f(k)))); }); return b; };
const HEIGHT_SCALE = 0.0125;
await pack('height', packHeights(h, N, HEIGHT_SCALE));
await pack('masks', planes(N, (k) => (roadField.dist[k] / 16) * 255, (k) => riverbed[k] * 255, (k) => water[k] * 255, (k) => farm[k] * 255));
await pack('light', planes(N, (k) => light[k * 4] & 0xfc, (k) => light[k * 4 + 1] & 0xfc));

// --- Distant mountains: 64 km of the same DEM, read from the small overviews ------------------
const tiles = {};
for (const lat of [28, 29]) for (const lon of [83, 84]) {
  const t = await fromUrl(demUrl(lat, lon));
  const img = await t.getImage(Math.min(2, (await t.getImageCount()) - 1));
  tiles[`${lat},${lon}`] = { w: img.getWidth(), h: img.getHeight(), data: (await img.readRasters())[0] };
}
const farAt = (x, z) => {
  const [lat, lon] = toLatLon(x, z), a = Math.floor(lat), b = Math.floor(lon), t = tiles[`${a},${b}`];
  if (!t) return 3500;
  const gx = Math.min(t.w - 1.001, Math.max(0, (lon - b) * t.w - 0.5)), gy = Math.min(t.h - 1.001, Math.max(0, (a + 1 - lat) * t.h - 0.5));
  const xi = gx | 0, yi = gy | 0, fx = gx - xi, fy = gy - yi, k = yi * t.w + xi;
  return lerp(lerp(t.data[k], t.data[k + 1], fx), lerp(t.data[k + t.w], t.data[k + t.w + 1], fx), fy);
};
const far = new Float32Array(FAR_N * FAR_N);
for (let z = 0; z < FAR_N; z++) for (let x = 0; x < FAR_N; x++) far[z * FAR_N + x] = farAt(FAR_MIN + x * FAR_CELL, FAR_MIN + z * FAR_CELL);
const farLight = bakeLight(far, FAR_N, FAR_CELL, SUN, { rays: 8, reach: 9000 });
for (let k = 0; k < far.length; k++) {
  const x = FAR_MIN + (k % FAR_N) * FAR_CELL, z = FAR_MIN + Math.floor(k / FAR_N) * FAR_CELL, d = Math.hypot(x, z);
  const inside = Math.max(Math.abs(x), Math.abs(z)) < -MIN + 40;
  // Earth's curve (with refraction); slightly lower under the playable square, so it never shows above it.
  far[k] = Math.max(0, far[k] - (d * d * 0.87) / 12742000 - (inside ? 14 : 0) - lo + 1500);
}
await pack('far', Buffer.concat([packHeights(far, FAR_N, 0.2), planes(FAR_N, (k) => farLight[k * 4], (k) => farLight[k * 4 + 1])]));

const round = (v) => Math.round(v * 100) / 100;
await fs.writeFile(`${OUT}/level.json`, JSON.stringify({
  n: N, cell: CELL, heightScale: HEIGHT_SCALE, baseAltitude: Math.round(lo), pathStep: STEP,
  far: { n: FAR_N, cell: FAR_CELL, heightScale: 0.2, offset: -1500 },
  path: road.map((p) => p.map(round)), villages: villages.map((v) => ({ name: v.name, x: round(v.xz[0]), z: round(v.xz[1]) })),
}));

// Preview for a quick look
const rgb = Buffer.alloc(N * N * 3);
for (let k = 0; k < N * N; k++) {
  const l = (light[k * 4] * 0.7 + light[k * 4 + 1] * 0.4) / 280 * Math.max(0.25, (light[k * 4 + 2] / 127.5 - 1) * SUN[0] + (light[k * 4 + 3] / 127.5 - 1) * SUN[2] + SUN[1]);
  let c = [205, 175, 140];
  if (riverbed[k] > 0.5) c = [170, 170, 165];
  if (farm[k] > 0.5) c = [130, 140, 70];
  if (water[k] > 0.3) c = [60, 100, 150];
  if (roadField.dist[k] < 5) c = [255, 60, 30];
  for (let i = 0; i < 3; i++) rgb[k * 3 + i] = Math.min(255, c[i] * l);
}
await sharp(rgb, { raw: { width: N, height: N, channels: 3 } }).resize(1200).jpeg({ quality: 85 }).toFile(`${RAW}/preview.jpg`);
