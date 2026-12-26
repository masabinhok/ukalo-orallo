// Central Kathmandu: streets, rivers and every building outline from OpenStreetMap.
import { distanceField, fbm, hash2, resample, smoothstep } from '../../src/levels/fields.js';
import { blur, lerp } from '../terrain-lib.mjs';
import { ringQueries } from './kathmandu-ring.mjs';

const BOX = '(27.674,85.298,27.716,85.343)';
const LIMIT = 3054, HALF = 3072, OLD_TOWN = [27.7050, 85.3085];
// Durbar Square: brick paving from house to house, latitude and longitude left out because it was drawn on the map in metres.
const SQUARE = [[-1411, -820], [-1382, -825], [-1350, -838], [-1342, -862], [-1309, -881], [-1268, -912], [-1258, -902], [-1265, -858], [-1285, -834], [-1321, -829], [-1351, -835], [-1371, -805], [-1367, -802], [-1374, -769], [-1329, -759], [-1273, -756], [-1275, -732], [-1320, -724], [-1375, -732], [-1395, -742], [-1393, -764], [-1429, -768], [-1462, -746], [-1468, -780], [-1430, -792], [-1428, -806]];
// Half width in metres and how the street is paved: 2 = main road with a line, 1 = asphalt, 0 = brick or stone lane.
const STREETS = {
  trunk: [8, 2], primary: [7, 2], secondary: [5.5, 2], tertiary: [4.2, 1], unclassified: [3.2, 1], residential: [2.8, 1], living_street: [2.4, 0],
  trunk_link: [4, 1], primary_link: [4, 1], secondary_link: [4, 1], tertiary_link: [3.5, 1], service: [2.2, 1], pedestrian: [3, 0], footway: [1.3, 0], path: [1.1, 0], steps: [1.2, 0], track: [1.8, 0],
};
const RIVERS = { river: 15, stream: 3, canal: 3 };

export default {
  center: { lat: 27.697, lon: 85.3205 },
  query: {
    streets: `[out:json][timeout:80];(way[highway]${BOX};way[waterway]${BOX};way[natural=water]${BOX};way[landuse]${BOX};way[leisure]${BOX};relation[natural=water]${BOX};);out geom;`,
    places: `[out:json][timeout:80];(nwr[historic]${BOX};nwr[amenity=place_of_worship]${BOX};nwr[amenity~"^(hospital|police|marketplace|fuel)$"]${BOX};node[place]${BOX};);out tags center;`,
    buildings: `[out:json][timeout:80];way[building]${BOX};out geom;`,
  },
  heightScale: 0.005, farCell: 256, farSink: 30, ring: 1, shape,
  /** Adds the ring to the data of the centre; what both hold counts once. */
  async gather(osm, fetch) {
    for (const [name, query] of Object.entries(ringQueries())) {
      const list = osm[name.split('-')[0]], known = new Set(list.map((e) => e.type + e.id));
      for (const e of await fetch(name, query)) if (!known.has(e.type + e.id)) list.push(e);
    }
  },
  /** Houses of one tile, see `records` in shape(). */
  tileData: (tx, tz) => Buffer.from(tiles.get(`${tx},${tz}`) ?? []),
};
const tiles = new Map();

const inside = ([x, z], m = LIMIT) => Math.abs(x) < m && Math.abs(z) < m;
const area = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
const toSegment = (x, z, a, b) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1e-9)));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
};
const contains = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };

/** Names and widths as JSON, then every line as a start point and steps, in decimetres. StreetNetwork.unpack() reads it. */
function packStreets(streets) {
  const starts = [], steps = [], meta = streets.map((s) => {
    const q = s.p.map((p) => p.map((v) => Math.round(v * 10)));
    starts.push(...q[0]);
    for (let i = 1; i < q.length; i++) for (const c of [0, 1]) { const d = q[i][c] - q[i - 1][c]; if (Math.abs(d) > 127) throw new Error('Two street points are too far apart.'); steps.push(d); }
    return [s.kind, Math.round(s.half * 10) / 10, s.paving, q.length, s.name ?? 0, s.oneway ? 1 : 0];
  });
  const json = Buffer.from(JSON.stringify(meta)), pad = Buffer.alloc((4 - (json.length % 4)) % 4, 32), head = Buffer.alloc(4);
  head.writeUInt32LE(json.length + pad.length);
  return Buffer.concat([head, json, pad, Buffer.from(Int16Array.from(starts).buffer), Buffer.from(Int8Array.from(steps).buffer)]);
}

function shape({ N, CELL, MIN, base, osm, toXZ, sample, grid }) {
  const line = (e) => e.geometry.filter(Boolean).map((p) => toXZ(p.lat, p.lon));
  // The DEM measures rooftops, so only the large shapes are kept.
  const ground = blur(base, N, 28), old = toXZ(...OLD_TOWN);

  // --- Buildings: counter-clockwise outlines without needless corners ------------------------------
  let buildings = [];
  for (const e of osm.buildings) {
    let p = line(e).slice(0, -1).filter((q, i, a) => Math.hypot(q[0] - a[(i + 1) % a.length][0], q[1] - a[(i + 1) % a.length][1]) > 0.35);
    p = p.filter((q, i) => toSegment(...q, p[(i + p.length - 1) % p.length], p[(i + 1) % p.length]) > 0.12);
    if (p.length < 3 || p.length > 60 || !p.every((q) => inside(q))) continue;
    if (area(p) < 0) p.reverse();
    const size = area(p);
    if (size < 7) continue;
    buildings.push({ p, size, tags: e.tags, x: p.reduce((s, q) => s + q[0], 0) / p.length, z: p.reduce((s, q) => s + q[1], 0) / p.length });
  }
  const HASH = 24, cells = new Map(), key = (x, z) => Math.floor(x / HASH) * 4096 + Math.floor(z / HASH);
  for (const b of buildings) {
    const xs = b.p.map((q) => q[0]), zs = b.p.map((q) => q[1]);
    for (let x = Math.floor(Math.min(...xs) / HASH); x <= Math.floor(Math.max(...xs) / HASH); x++) for (let z = Math.floor(Math.min(...zs) / HASH); z <= Math.floor(Math.max(...zs) / HASH); z++) {
      const k = x * 4096 + z; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(b);
    }
  }
  const nearby = (x, z) => { const s = new Set(); for (const dx of [-HASH, 0, HASH]) for (const dz of [-HASH, 0, HASH]) for (const b of cells.get(key(x + dx, z + dz)) ?? []) s.add(b); return s; };

  // --- Streets: as wide as their class, but never wider than the gap between the houses ----------------
  const streets = [];
  for (const e of osm.streets) {
    const kind = STREETS[e.tags?.highway];
    if (!kind || e.tags.tunnel === 'yes' || e.tags.area === 'yes') continue;
    let run = [];
    for (const q of [...resample(line(e), 6), [1e9, 0]]) {
      if (inside(q)) run.push(q);
      else { if (run.length > 1) streets.push({ p: run, half: kind[0], paving: kind[1], kind: e.tags.highway, name: e.tags['name:en'] ?? e.tags.name, oneway: e.tags.oneway === 'yes' }); run = []; }
    }
  }
  for (const s of streets) {
    const gaps = [];
    for (const [x, z] of s.p) {
      let gap = s.half + 0.4;
      for (const b of nearby(x, z)) {
        if (b.gone) continue;
        if (contains(b.p, x, z)) { if (s.half > 2 || b.size < 60) b.gone = true; continue; }
        const d = b.p.reduce((m, q, i) => Math.min(m, toSegment(x, z, q, b.p[(i + 1) % b.p.length])), Infinity);
        // A sliver that stands in a main road is a mapping error; the road wins.
        if (d < s.half * 0.45 && s.half > 4) b.gone = true; else gap = Math.min(gap, d);
      }
      gaps.push(gap);
    }
    gaps.sort((a, b) => a - b);
    s.half = Math.max(1, Math.min(s.half, gaps[Math.floor(gaps.length * 0.2)] - 0.3));
  }
  buildings = buildings.filter((b) => !b.gone);

  // --- Distance to the kerb and the paving of the nearest street --------------------------------------
  const kerb = new Float32Array(N * N).fill(16), paving = new Uint8Array(N * N);
  const cellRange = (v, r) => [Math.max(0, Math.ceil((v - r - MIN) / CELL)), Math.min(N - 1, Math.floor((v + r - MIN) / CELL))];
  for (const s of streets) for (let i = 0; i < s.p.length - 1; i++) {
    const a = s.p[i], b = s.p[i + 1], mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, r = s.half + 12, [x0, x1] = cellRange(mx, r), [z0, z1] = cellRange(mz, r);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const d = toSegment(MIN + x * CELL, MIN + z * CELL, a, b) - s.half, k = z * N + x;
      if (d < kerb[k]) { kerb[k] = d; paving[k] = s.paving; }
    }
  }

  for (let z = cellRange(-820, 100)[0]; z <= cellRange(-820, 100)[1]; z++) for (let x = cellRange(-1365, 110)[0]; x <= cellRange(-1365, 110)[1]; x++) {
    const k = z * N + x;
    if (contains(SQUARE, MIN + x * CELL, MIN + z * CELL)) { kerb[k] = Math.min(kerb[k], -2.5); paving[k] = 0; }
  }

  // --- Rivers ----------------------------------------------------------------------------------------------
  const h = Float32Array.from(ground), water = new Float32Array(N * N);
  for (const e of osm.streets.filter((w) => RIVERS[w.tags?.waterway] && w.tags.tunnel !== 'yes')) {
    const half = RIVERS[e.tags.waterway], deep = half > 5 ? 3.6 : 1.2, reach = half * 2.4 + 8;
    const { dist } = distanceField(resample(line(e), 8), grid, reach);
    for (let k = 0; k < dist.length; k++) if (dist[k] < reach) {
      water[k] = Math.max(water[k], smoothstep(half + 1.5, half - 1.5, dist[k]));
      h[k] = Math.min(h[k], ground[k] - deep * smoothstep(reach, half * 0.9, dist[k]));
    }
  }
  // Streets cross on level causeways.
  for (let k = 0; k < h.length; k++) if (h[k] < ground[k]) { const s = smoothstep(4, 0.5, kerb[k]) * (paving[k] > 0 ? 1 : 0); h[k] = lerp(h[k], ground[k], s); water[k] *= 1 - s; }
  buildings = buildings.filter((b) => sample(water, b.x, b.z) < 0.1);

  // --- Parks and open grass -----------------------------------------------------------------------------------
  const green = new Float32Array(N * N);
  const GREEN = /^(park|garden|pitch|stadium|golf_course|grass|forest|farmland|recreation_ground|meadow|village_green|military|cemetery)$/;
  for (const e of osm.streets) if (e.geometry && (GREEN.test(e.tags?.leisure ?? '') || GREEN.test(e.tags?.landuse ?? ''))) {
    const p = line(e), xs = p.map((q) => q[0]), zs = p.map((q) => q[1]);
    const [x0, x1] = [cellRange(Math.min(...xs), 0)[0], cellRange(Math.max(...xs), 0)[1]], [z0, z1] = [cellRange(Math.min(...zs), 0)[0], cellRange(Math.max(...zs), 0)[1]];
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (contains(p, MIN + x * CELL, MIN + z * CELL)) green[z * N + x] = 1;
  }
  const built = new Uint8Array(N * N);
  for (const b of buildings) { const [x0, x1] = cellRange(b.x, 14), [z0, z1] = cellRange(b.z, 14); for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) built[z * N + x] = 1; }
  for (let k = 0; k < green.length; k++) if (!built[k] && kerb[k] > 5) green[k] = Math.max(green[k], 0.75); // open plots far from any house
  const soft = blur(green, N, 1);
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const k = z * N + x; h[k] += (fbm((MIN + x * CELL) * 0.05, (MIN + z * CELL) * 0.05, 3, 4) - 0.5) * 0.7 * soft[k] * smoothstep(1, 7, kerb[k]); }

  // --- Building records: style 0 brick, 1 plaster, 2 concrete, 3 temple -----------------------------------------
  const places = osm.places.map((e) => ({ tags: e.tags, xz: toXZ(e.lat ?? e.center.lat, e.lon ?? e.center.lon) })).filter((p) => inside(p.xz, 3000));
  const holy = places.filter((p) => p.tags.amenity === 'place_of_worship' || /temple|monastery|stupa|shrine/.test(p.tags.historic ?? ''));
  let bytes;
  const middle = [], u8 = (v) => bytes.push(v & 255), i16 = (v) => { const q = Math.round(v); u8(q); u8(q >> 8); };
  let temples = 0;
  for (const b of buildings) {
    const r = hash2(Math.round(b.x * 7), Math.round(b.z * 7), 3), r2 = hash2(Math.round(b.x * 7), Math.round(b.z * 7), 9), town = smoothstep(900, 350, Math.hypot(b.x - old[0], b.z - old[1]));
    const temple = b.size < 420 && (/^(temple|shrine|pagoda|stupa)$/.test(b.tags.building) || b.tags.amenity === 'place_of_worship' || holy.some((q) => contains(b.p, ...q.xz)));
    const style = temple ? (temples++, 3) : r < 0.14 + 0.6 * town ? 0 : r2 < 0.62 ? 1 : 2;
    const guess = b.size < 22 ? 1 + (r2 > 0.6) : b.size > 900 ? 3 + (r2 > 0.5) : Math.round(2.4 + 2.6 * r2 + 0.8 * town);
    b.floors = temple ? 1 + (b.size > 30) + (b.size > 110) : Math.min(14, Math.max(1, parseInt(b.tags['building:levels'], 10) || guess));
    b.y = Math.min(...b.p.map((q) => sample(h, ...q)));
    // records: the middle square is one file, every tile around it has its own.
    const tx = Math.floor((b.x + HALF) / 1024), tz = Math.floor((b.z + HALF) / 1024), id = `${tx},${tz}`;
    if (tx > 0 && tx < 5 && tz > 0 && tz < 5) bytes = middle; else { if (!tiles.has(id)) tiles.set(id, []); bytes = tiles.get(id); }
    u8(b.p.length); u8(b.floors); u8(style); u8(r * 255);
    i16(b.x * 10); i16(b.z * 10);
    for (const q of b.p) { i16((q[0] - b.x) * 20); i16((q[1] - b.z) * 20); }
  }

  const r1 = (v) => Math.round(v * 10) / 10, named = (re, k) => places.filter((p) => re.test(p.tags[k] ?? '')).map((p) => ({ name: p.tags['name:en'] ?? p.tags.name, x: r1(p.xz[0]), z: r1(p.xz[1]) }));
  console.log(`buildings ${buildings.length} (${temples} temples), streets ${streets.length}, ${(streets.reduce((s, q) => s + q.p.length * 6, 0) / 1000).toFixed(0)} km; mean half width ${(streets.reduce((s, q) => s + q.half, 0) / streets.length).toFixed(1)} m; hospitals ${named(/hospital/, 'amenity').length}, police ${named(/police/, 'amenity').length}, holy ${holy.length}`);
  return {
    h,
    // R: distance to the kerb, 0..255 for -8..8 m. G: water. B: green. A: paving.
    masks: [(k) => ((kerb[k] + 8) / 16) * 255, (k) => water[k] * 255, (k) => soft[k] * smoothstep(0, 2, kerb[k]) * 255, (k) => paving[k] * 127],
    files: { buildings: Buffer.from(middle), streets: packStreets(streets) },
    info: {
      buildings: buildings.length,
      holy: holy.map((p) => ({ x: r1(p.xz[0]), z: r1(p.xz[1]) })), hospitals: named(/hospital/, 'amenity'), police: named(/police/, 'amenity'), markets: named(/marketplace/, 'amenity'), fuel: named(/fuel/, 'amenity'),
      districts: named(/./, 'place').filter((d) => d.name),
    },
    color: (k) => (water[k] > 0.4 ? [70, 110, 130] : kerb[k] < 0 ? (paving[k] === 2 ? [255, 210, 80] : paving[k] ? [225, 225, 225] : [200, 130, 90]) : built[k] ? [120, 95, 85] : green[k] > 0.5 ? [90, 140, 60] : [150, 135, 110]),
  };
}
