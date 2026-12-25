// Tools shared by the level builds: map data, elevation, lines, packing.
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fromFile, fromUrl } from 'geotiff';

export { smoothLine } from '../src/levels/line.js';

export const lerp = (a, b, t) => a + (b - a) * t;
const demUrl = (lat, lon) => {
  const id = `Copernicus_DSM_COG_10_N${lat}_00_E${String(lon).padStart(3, '0')}_00_DEM`;
  return `https://copernicus-dem-30m.s3.amazonaws.com/${id}/${id}.tif`;
};

/** Local metres around a centre: x east, z south. */
export function projection({ lat, lon }) {
  const M_LAT = 110852, M_LON = 111320 * Math.cos((lat * Math.PI) / 180);
  return {
    toXZ: (la, lo) => [(lo - lon) * M_LON, -(la - lat) * M_LAT],
    toLatLon: (x, z) => [lat - z / M_LAT, lon + x / M_LON],
  };
}

/** OpenStreetMap data for an Overpass query, cached in `file`. */
export async function overpass(query, file) {
  if (!existsSync(file)) {
    const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: query }), headers: { 'User-Agent': 'terrain-build/1.0' } });
    if (!res.ok) throw new Error(`Overpass: ${res.status}`);
    await fs.writeFile(file, await res.text());
  }
  return JSON.parse(await fs.readFile(file, 'utf8')).elements;
}

const cubic = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

/** Bicubic elevation at (x, z), for a square of `half` metres; tiles are joined where it crosses them. */
export async function elevation({ toLatLon }, half, raw) {
  const [latN, lonW] = toLatLon(-half - 200, -half - 200), [latS, lonE] = toLatLon(half + 200, half + 200);
  const top = Math.floor(latN), left = Math.floor(lonW);
  const tifs = {};
  for (let la = Math.floor(latS); la <= top; la++) for (let lo = left; lo <= Math.floor(lonE); lo++) {
    const file = `${raw}/N${la}E${String(lo).padStart(3, '0')}.tif`;
    if (!existsSync(file)) {
      const res = await fetch(demUrl(la, lo));
      if (!res.ok) throw new Error(`DEM: ${res.status}`);
      await fs.writeFile(file, Buffer.from(await res.arrayBuffer()));
    }
    tifs[`${la},${lo}`] = await (await fromFile(file)).getImage();
  }
  const RES = Object.values(tifs)[0].getWidth();
  const win = [Math.floor((lonW - left) * RES), Math.floor((top + 1 - latN) * RES), Math.ceil((lonE - left) * RES), Math.ceil((top + 1 - latS) * RES)];
  const w = win[2] - win[0], h = win[3] - win[1], dem = new Float32Array(w * h);
  for (const [key, tif] of Object.entries(tifs)) {
    const [la, lo] = key.split(',').map(Number), ox = (lo - left) * RES, oy = (top - la) * RES;
    const part = [Math.max(win[0], ox), Math.max(win[1], oy), Math.min(win[2], ox + RES), Math.min(win[3], oy + RES)];
    if (part[0] >= part[2] || part[1] >= part[3]) continue;
    const data = (await tif.readRasters({ window: [part[0] - ox, part[1] - oy, part[2] - ox, part[3] - oy] }))[0], pw = part[2] - part[0];
    for (let y = part[1]; y < part[3]; y++) dem.set(data.subarray((y - part[1]) * pw, (y - part[1] + 1) * pw), (y - win[1]) * w + part[0] - win[0]);
  }
  return (x, z) => {
    const [lat, lon] = toLatLon(x, z);
    const gx = (lon - left) * RES - win[0] - 0.5, gy = (top + 1 - lat) * RES - win[1] - 0.5;
    const xi = Math.floor(gx), yi = Math.floor(gy);
    const px = (i, j) => dem[Math.min(h - 1, Math.max(0, j)) * w + Math.min(w - 1, Math.max(0, i))];
    const row = (j) => cubic(px(xi - 1, j), px(xi, j), px(xi + 1, j), px(xi + 2, j), gx - xi);
    return cubic(row(yi - 1), row(yi), row(yi + 1), row(yi + 2), gy - yi);
  };
}

/** Elevation far around the level, read from the small overviews of the same tiles. */
export async function farElevation({ toLatLon }, half, fallback) {
  const [latN, lonW] = toLatLon(-half, -half), [latS, lonE] = toLatLon(half, half), tiles = {}, jobs = [];
  for (let lat = Math.floor(latS); lat <= Math.floor(latN); lat++) for (let lon = Math.floor(lonW); lon <= Math.floor(lonE); lon++) jobs.push((async () => {
    const t = await fromUrl(demUrl(lat, lon));
    const img = await t.getImage(Math.min(2, (await t.getImageCount()) - 1));
    tiles[`${lat},${lon}`] = { w: img.getWidth(), h: img.getHeight(), data: (await img.readRasters())[0] };
  })());
  await Promise.all(jobs);
  return (x, z) => {
    const [lat, lon] = toLatLon(x, z), a = Math.floor(lat), b = Math.floor(lon), t = tiles[`${a},${b}`];
    if (!t) return fallback;
    const gx = Math.min(t.w - 1.001, Math.max(0, (lon - b) * t.w - 0.5)), gy = Math.min(t.h - 1.001, Math.max(0, (a + 1 - lat) * t.h - 0.5));
    const xi = gx | 0, yi = gy | 0, fx = gx - xi, fy = gy - yi, k = yi * t.w + xi;
    return lerp(lerp(t.data[k], t.data[k + 1], fx), lerp(t.data[k + t.w], t.data[k + t.w + 1], fx), fy);
  };
}

/** Joins ways that share end points into the longest chain, south to north. */
export function chain(ways, toXZ) {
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
/** The shortest way along mapped roads between the points closest to `from` and `to`, given in local metres. */
export function wayBetween(ways, toXZ, from, to) {
  const nodes = new Map(), at = (p) => { const k = `${p.lat.toFixed(7)},${p.lon.toFixed(7)}`; if (!nodes.has(k)) nodes.set(k, { xz: toXZ(p.lat, p.lon), links: [], cost: Infinity }); return nodes.get(k); };
  for (const w of ways) w.geometry.forEach((p, i, g) => { if (!i) return; const a = at(g[i - 1]), b = at(p), d = Math.hypot(a.xz[0] - b.xz[0], a.xz[1] - b.xz[1]); a.links.push([b, d]); b.links.push([a, d]); });
  const all = [...nodes.values()], near = (q) => all.reduce((m, n) => (Math.hypot(n.xz[0] - q[0], n.xz[1] - q[1]) < Math.hypot(m.xz[0] - q[0], m.xz[1] - q[1]) ? n : m)), start = near(from), goal = near(to), open = new Set([start]);
  start.cost = 0;
  while (open.size) {
    const n = [...open].reduce((a, b) => (b.cost < a.cost ? b : a));
    open.delete(n);
    if (n === goal) break;
    for (const [m, d] of n.links) if (n.cost + d < m.cost) { m.cost = n.cost + d; m.back = n; open.add(m); }
  }
  if (goal.cost === Infinity) throw new Error('The roads do not connect these two points.');
  const line = [];
  for (let n = goal; n; n = n.back) line.unshift(n.xz);
  return line;
}
export const clip = (line, limit) => { // longest run inside the square
  let best = [], run = [];
  for (const p of [...line, [Infinity, 0]]) {
    if (Math.abs(p[0]) < limit && Math.abs(p[1]) < limit) run.push(p);
    else { if (run.length > best.length) best = run; run = []; }
  }
  return best;
};
export const smooth1 = (a, sigma) => {
  const r = Math.ceil(sigma * 3);
  return a.map((_, i) => {
    let s = 0, w = 0;
    for (let j = Math.max(0, i - r); j <= Math.min(a.length - 1, i + r); j++) { const g = Math.exp(-((j - i) ** 2) / (2 * sigma * sigma)); s += a[j] * g; w += g; }
    return s / w;
  });
};

/** Spreads the parts of a height profile that are steeper than `max` over their neighbours. */
export function limitGrade(profile, step, max, passes = 200) {
  for (let pass = 0; pass < passes; pass++) {
    let moved = 0;
    for (let i = 1; i < profile.length; i++) {
      const over = Math.abs(profile[i] - profile[i - 1]) - max * step;
      if (over > 0.001) { const s = Math.sign(profile[i] - profile[i - 1]) * over * 0.5; profile[i] -= s; profile[i - 1] += s; moved += over; }
    }
    if (moved < 0.05) break;
  }
  return profile;
}

/** Bilinear sampler for a square grid. */
export const gridSampler = (N, CELL, MIN) => (a, x, z) => {
  const gx = Math.min(N - 1.001, Math.max(0, (x - MIN) / CELL)), gz = Math.min(N - 1.001, Math.max(0, (z - MIN) / CELL));
  const xi = gx | 0, zi = gz | 0, fx = gx - xi, fz = gz - zi, k = zi * N + xi;
  return lerp(lerp(a[k], a[k + 1], fx), lerp(a[k + N], a[k + N + 1], fx), fz);
};

/** 16-bit heights as row deltas with split bytes, which gzip packs much better. */
export const packHeights = (a, n, scale) => {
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
export const planes = (n, ...fns) => { const b = Buffer.alloc(n * n * fns.length); fns.forEach((f, c) => { for (let k = 0; k < n * n; k++) b[c * n * n + k] = Math.min(255, Math.max(0, Math.round(f(k)))); }); return b; };

/** Gaussian blur by three box passes; `r` in cells. */
export function blur(src, n, r) {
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
