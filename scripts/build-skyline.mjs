// Draws the snow mountains north of the Kathmandu valley, as seen from the city, into one picture.
// Every pixel is a ray through the Copernicus elevation data; alpha is what the haze leaves over.
// Usage: node scripts/build-skyline.mjs
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fromFile, fromUrl } from 'geotiff';
import sharp from 'sharp';
import { projection } from './terrain-lib.mjs';

const CENTRE = { lat: 27.7045, lon: 85.3145 }, EYE = 1420, RAW = 'data/skyline';
const FROM = -105, TO = 105, WIDTH = 4096, HEIGHT = 320, LOW = 0, HIGH = 8.2; // degrees from north, degrees above the horizon
const { toLatLon } = projection(CENTRE), rad = Math.PI / 180;
await fs.mkdir(RAW, { recursive: true });

// Overview pictures with one point every 60 m are enough at this distance.
const tiles = new Map();
await Promise.all([27, 28].flatMap((la) => [84, 85, 86, 87].map(async (lo) => {
  const id = `Copernicus_DSM_COG_10_N${la}_00_E0${lo}_00_DEM`, file = `${RAW}/N${la}E0${lo}.f32`;
  if (!existsSync(file)) {
    const tif = await fromUrl(`https://copernicus-dem-30m.s3.amazonaws.com/${id}/${id}.tif`), image = await tif.getImage(1), [data] = await image.readRasters();
    await fs.writeFile(file, Buffer.from(Float32Array.from(data).buffer));
  }
  const b = await fs.readFile(file), data = new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
  tiles.set(la * 1000 + lo, { data, n: Math.round(Math.sqrt(data.length)) });
})));
const height = (x, z) => {
  const [lat, lon] = toLatLon(x, z), la = Math.floor(lat), lo = Math.floor(lon), t = tiles.get(la * 1000 + lo);
  if (!t) return 0;
  const u = Math.min(t.n - 1.001, (lon - lo) * t.n), v = Math.min(t.n - 1.001, (la + 1 - lat) * t.n), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * t.n + i, d = t.data;
  return (d[k] * (1 - a) + d[k + 1] * a) * (1 - b) + (d[k + t.n] * (1 - a) + d[k + t.n + 1] * a) * b;
};
const SUN = [0.72, 0.42, 0.55], norm = Math.hypot(...SUN), noise = (x, z) => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };
const out = Buffer.alloc(WIDTH * HEIGHT * 4), step = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
for (let px = 0; px < WIDTH; px++) {
  const az = (FROM + ((px + 0.5) / WIDTH) * (TO - FROM)) * rad, sx = Math.sin(az), sz = -Math.cos(az);
  let row = HEIGHT - 1; // from the bottom upwards, nearest ground first
  for (let d = 34000; d < 150000 && row >= 0; d += 45 + d * 0.0011) {
    const h = height(sx * d, sz * d), angle = Math.atan((h - EYE - (d * d) / (2 * 6371000 * 1.15)) / d) / rad;
    while (row >= 0 && LOW + ((HEIGHT - 1 - row) / HEIGHT) * (HIGH - LOW) < angle) {
      const x = sx * d, z = sz * d, e = 70, gx = height(x - e, z) - height(x + e, z), gz = height(x, z - e) - height(x, z + e), l = Math.hypot(gx, 2 * e, gz), n = [gx / l, (2 * e) / l, gz / l];
      const light = Math.max(0, (n[0] * SUN[0] + n[1] * SUN[1] + n[2] * SUN[2]) / norm), snow = step(4500, 5400, h + n[2] * -350 + noise(Math.round(x / 90), Math.round(z / 90)) * 250) * step(0.32, 0.52, n[1]);
      const rock = h > 3900 ? [0.27, 0.25, 0.25] : [0.13, 0.15, 0.10], c = rock.map((r, i) => r + ([0.95, 0.96, 0.99][i] - r) * snow), sky = [0.30, 0.38, 0.54], sun = [1.0, 0.90, 0.75];
      const k = (row * WIDTH + px) * 4;
      for (let i = 0; i < 3; i++) out[k + i] = 255 * Math.min(1, c[i] * (sky[i] * (0.6 + 0.4 * n[1]) + sun[i] * light * 0.95)) ** (1 / 2.2);
      out[k + 3] = 255 * Math.min(1, Math.exp(-d / 95000) * 0.62 + 0.52 * snow + 0.05);
      row--;
    }
  }
}
await fs.mkdir('public/assets/kathmandu', { recursive: true });
// One softening step hides the pixel stairs along the ridges.
await sharp(out, { raw: { width: WIDTH, height: HEIGHT, channels: 4 } }).webp({ quality: 86, alphaQuality: 90 }).toFile('public/assets/kathmandu/skyline.webp');
console.log('skyline.webp', Math.round((await fs.stat('public/assets/kathmandu/skyline.webp')).size / 1024), 'KB');
