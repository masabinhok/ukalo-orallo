// Builds the data of one level from open data.
//   Copernicus GLO-30 DEM  -> terrain heights and the distant mountains
//   OpenStreetMap          -> roads, rivers and places
// Usage: node scripts/build-level.mjs <mustang|bp-highway|kathmandu>     (downloads are cached in data/<level>)
// Output: public/assets/<level>/{height,masks,light,far}.bin and level.json
// What a place looks like is decided in scripts/levels/<level>.mjs.
import fs from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';
import { bakeLight } from '../src/levels/fields.js';
import { sunVector } from '../src/levels/sun.js';
import { elevation, farElevation, gridSampler, overpass, packHeights, planes, projection } from './terrain-lib.mjs';

const id = process.argv[2];
const { default: level } = await import(`./levels/${id}.mjs`);
const N = 2049, CELL = 2, MIN = -((N - 1) * CELL) / 2;
const FAR_N = 513, FAR_CELL = level.farCell ?? 128, FAR_MIN = -((FAR_N - 1) * FAR_CELL) / 2;
const HEIGHT_SCALE = level.heightScale ?? 0.0125; // metres per step
const RAW = `data/${id}`, OUT = `public/assets/${id}`, SUN = sunVector(id);
await fs.mkdir(RAW, { recursive: true });
await fs.mkdir(OUT, { recursive: true });

const geo = projection(level.center);
// One query, or several by name.
const osm = typeof level.query === 'string' ? await overpass(level.query, `${RAW}/osm.json`) : {};
if (!Array.isArray(osm)) for (const [name, query] of Object.entries(level.query)) osm[name] = await overpass(query, `${RAW}/${name}.json`);
const demAt = await elevation(geo, -MIN, RAW);
const base = new Float32Array(N * N);
for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) base[z * N + x] = demAt(MIN + x * CELL, MIN + z * CELL);

/** `masks` are four functions of the cell index, 0..255. `h` is changed in place below. */
const { h, masks, info, color, files = {} } = level.shape({ N, CELL, MIN, base, osm, toXZ: geo.toXZ, sample: gridSampler(N, CELL, MIN), grid: { n: N, cell: CELL, minX: MIN, minZ: MIN } });

let lo = Infinity, hi = -Infinity;
for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
if (!Number.isFinite(lo + hi)) throw new Error('The terrain has cells without a height.');
for (let k = 0; k < h.length; k++) h[k] -= lo;
console.log(`heights ${lo.toFixed(0)}..${hi.toFixed(0)} m`);
const light = bakeLight(h, N, CELL, SUN, { rays: 10, reach: 900 });

const pack = async (name, data) => {
  const z = gzipSync(data, { level: 9 });
  await fs.writeFile(`${OUT}/${name}.bin`, z);
  console.log(name, `${(z.length / 1048576).toFixed(2)} MB`);
};
await pack('height', packHeights(h, N, HEIGHT_SCALE));
await pack('masks', planes(N, ...masks));
for (const [name, data] of Object.entries(files)) await pack(name, data);
await pack('light', planes(N, (k) => light[k * 4] & 0xfc, (k) => light[k * 4 + 1] & 0xfc));

// --- Distant mountains ---------------------------------------------------------------
const farAt = await farElevation(geo, -FAR_MIN, level.farFallback ?? 0);
const far = new Float32Array(FAR_N * FAR_N);
for (let z = 0; z < FAR_N; z++) for (let x = 0; x < FAR_N; x++) far[z * FAR_N + x] = farAt(FAR_MIN + x * FAR_CELL, FAR_MIN + z * FAR_CELL);
const farLight = bakeLight(far, FAR_N, FAR_CELL, SUN, { rays: 8, reach: 9000 });
for (let k = 0; k < far.length; k++) {
  const x = FAR_MIN + (k % FAR_N) * FAR_CELL, z = FAR_MIN + Math.floor(k / FAR_N) * FAR_CELL, d = Math.hypot(x, z);
  const inside = Math.max(Math.abs(x), Math.abs(z)) < -MIN + 40;
  // Earth's curve (with refraction); lower under the playable square, so it never shows above it.
  far[k] = Math.max(0, far[k] - (d * d * 0.87) / 12742000 - (inside ? level.farSink ?? 14 : 0) - lo + 1500);
}
await pack('far', Buffer.concat([packHeights(far, FAR_N, 0.2), planes(FAR_N, (k) => farLight[k * 4], (k) => farLight[k * 4 + 1])]));

await fs.writeFile(`${OUT}/level.json`, JSON.stringify({
  n: N, cell: CELL, heightScale: HEIGHT_SCALE, heightOffset: Math.floor(Math.round(h[0] / HEIGHT_SCALE) / 65536) * 65536 * HEIGHT_SCALE || undefined, baseAltitude: Math.round(lo), pathStep: info.pathStep,
  far: { n: FAR_N, cell: FAR_CELL, heightScale: 0.2, offset: -1500 }, ...info,
}));

// Preview for a quick look
const rgb = Buffer.alloc(N * N * 3);
for (let k = 0; k < N * N; k++) {
  const l = (light[k * 4] * 0.7 + light[k * 4 + 1] * 0.4) / 280 * Math.max(0.25, (light[k * 4 + 2] / 127.5 - 1) * SUN[0] + (light[k * 4 + 3] / 127.5 - 1) * SUN[2] + SUN[1]);
  const c = color(k);
  for (let i = 0; i < 3; i++) rgb[k * 3 + i] = Math.min(255, c[i] * l);
}
await sharp(rgb, { raw: { width: N, height: N, channels: 3 } }).resize(1200).jpeg({ quality: 85 }).toFile(`${RAW}/preview.jpg`);
