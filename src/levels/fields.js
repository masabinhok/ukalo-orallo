// Grid helpers shared by the browser and the Node build scripts. No three.js here.

/** Smooth, tileable-free value noise in 0..1. */
export function valueNoise(x, y, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed), c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function hash2(x, y, seed = 0) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function fbm(x, y, octaves, seed = 0) {
  let sum = 0, amp = 0.5, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x, y, seed + i * 17) * amp;
    norm += amp;
    amp *= 0.5; x *= 2.03; y *= 2.03;
  }
  return sum / norm;
}

export const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Catmull-Rom resampling of [x, z] points at an even spacing. */
export function resample(points, spacing, closed = false) {
  const n = points.length;
  const at = (i) => (closed ? points[(i + n) % n] : points[Math.min(n - 1, Math.max(0, i))]);
  const dense = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const steps = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / (spacing * 0.25)));
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      dense.push([0, 1].map((c) => 0.5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t3)));
    }
  }
  dense.push(closed ? dense[0] : points[n - 1]);
  const out = [dense[0]];
  let carry = 0;
  for (let i = 1; i < dense.length; i++) {
    const [ax, az] = dense[i - 1], [bx, bz] = dense[i];
    const len = Math.hypot(bx - ax, bz - az);
    let d = spacing - carry;
    while (d <= len) { out.push([ax + ((bx - ax) * d) / len, az + ((bz - az) * d) / len]); d += spacing; }
    carry = len - (d - spacing);
  }
  return out;
}

/**
 * Distance from every grid cell to a polyline, up to `max` metres.
 * Also returns the index (with fraction) of the closest place on the line.
 */
export function distanceField(line, { n, cell, minX, minZ }, max) {
  const dist = new Float32Array(n * n).fill(max);
  const along = new Float32Array(n * n).fill(-1);
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1];
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-9;
    const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - max - minX) / cell)), x1 = Math.min(n - 1, Math.ceil((Math.max(ax, bx) + max - minX) / cell));
    const z0 = Math.max(0, Math.floor((Math.min(az, bz) - max - minZ) / cell)), z1 = Math.min(n - 1, Math.ceil((Math.max(az, bz) + max - minZ) / cell));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const px = minX + x * cell, pz = minZ + z * cell;
      const t = Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / l2));
      const d = Math.hypot(px - ax - dx * t, pz - az - dz * t);
      const k = z * n + x;
      if (d < dist[k]) { dist[k] = d; along[k] = i + t; }
    }
  }
  return { dist, along };
}

/**
 * Bakes R = sun visibility, G = sky visibility, B/A = surface normal x/z, 8 bits each.
 * `sun` is the unit vector towards the sun.
 */
export function bakeLight(h, n, cell, sun, { rays = 8, reach = 600 } = {}) {
  const out = new Uint8Array(n * n * 4);
  const at = (x, z) => {
    x = Math.min(n - 1.001, Math.max(0, x)); z = Math.min(n - 1.001, Math.max(0, z));
    const xi = x | 0, zi = z | 0, fx = x - xi, fz = z - zi, k = zi * n + xi;
    return (h[k] * (1 - fx) + h[k + 1] * fx) * (1 - fz) + (h[k + n] * (1 - fx) + h[k + n + 1] * fx) * fz;
  };
  const flat = Math.hypot(sun[0], sun[2]), dx = sun[0] / flat, dz = sun[2] / flat, tan = sun[1] / flat;
  let hMax = -Infinity;
  for (const v of h) if (v > hMax) hMax = v;
  const dirs = Array.from({ length: rays }, (_, i) => [Math.cos((i / rays) * 2 * Math.PI), Math.sin((i / rays) * 2 * Math.PI)]);
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const k = z * n + x, y = h[k] + 0.15;
    let light = 1;
    for (let s = 1.5; light > 0; s *= 1.07) {
      const d = s * cell, ray = y + d * tan;
      if (ray > hMax || x + dx * s < 0 || x + dx * s > n - 1 || z + dz * s < 0 || z + dz * s > n - 1) break;
      // Penumbra: the sun disc widens with distance (a bit more than in reality, to look soft).
      light = Math.min(light, 0.5 + (ray - at(x + dx * s, z + dz * s)) / (d * 0.03 + 0.8));
    }
    let sky = 0;
    for (const [ux, uz] of dirs) {
      let slope = 0;
      for (let d = cell * 2; d < reach; d *= 1.8) slope = Math.max(slope, (at(x + (ux * d) / cell, z + (uz * d) / cell) - y) / d);
      sky += 1 - slope / Math.hypot(1, slope);
    }
    const l = h[z * n + Math.max(0, x - 1)], r = h[z * n + Math.min(n - 1, x + 1)];
    const t = h[Math.max(0, z - 1) * n + x], b = h[Math.min(n - 1, z + 1) * n + x];
    const nx = (l - r) / (2 * cell), nz = (t - b) / (2 * cell), len = Math.hypot(nx, 1, nz);
    out[k * 4] = Math.round(Math.min(1, Math.max(0, light)) * 255);
    out[k * 4 + 1] = Math.round((0.15 + 0.85 * (sky / rays)) * 255);
    out[k * 4 + 2] = Math.round((nx / len * 0.5 + 0.5) * 255);
    out[k * 4 + 3] = Math.round((nz / len * 0.5 + 0.5) * 255);
  }
  return out;
}
