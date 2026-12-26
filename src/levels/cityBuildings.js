import * as THREE from 'three';
import { RAPIER } from '../core/physics.js';
import { loadLayers } from './terrain.js';
import { hash2 } from './fields.js';
import { drawSigns, SIGN_COLUMNS, SIGN_ROWS, SIGN_TALL } from './signs.js';

const BLOCK = 200;
export const FLOOR = 2.9;
// What a surface is; the shader draws it. Houses use the first three, see scripts/levels/kathmandu.mjs.
const BRICK = 0, PLASTER = 1, CONCRETE = 2, TEMPLE = 3, ROOF = 4, TANK = 5, TILE = 6, GOLD = 7, STONE = 8, SLAB = 9, CLOTH = 10;
const OLD = [-1190, -560, 620]; // the old town keeps its brick and carved windows

/** Collects flat faces: position, normal, wall coordinates (metres along, up, length, height) and kind, seed, front. */
class Faces {
  constructor() { this.pos = []; this.nor = []; this.wall = []; this.info = []; this.index = []; }
  quad(a, b, c, d, n, wall, info) {
    const i = this.pos.length / 3, [w, h, v0 = 0] = wall;
    this.pos.push(...a, ...b, ...c, ...d);
    for (const [u, v] of [[0, v0], [w, v0], [w, v0 + h], [0, v0 + h]]) { this.nor.push(...n); this.wall.push(u, v, w, v0 + h); this.info.push(...info); }
    this.index.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** A box standing on y, turned by `yaw`. */
  box(x, y, z, w, h, d, yaw, info) {
    const c = Math.cos(yaw), s = Math.sin(yaw), p = [[-w, -d], [-w, d], [w, d], [w, -d]].map(([a, b]) => [x + (a * c + b * s) / 2, z + (-a * s + b * c) / 2]);
    this.prism(p, y, h, info);
    this.quad([p[0][0], y + h, p[0][1]], [p[1][0], y + h, p[1][1]], [p[2][0], y + h, p[2][1]], [p[3][0], y + h, p[3][1]], [0, 1, 0], [w, d], info);
  }
  /** Side walls over an outline whose outside is to the right of each edge, seen from above. */
  prism(p, y, h, info, v0 = 0) {
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      this.quad([a[0], y, a[1]], [b[0], y, b[1]], [b[0], y + h, b[1]], [a[0], y + h, a[1]], [-(b[1] - a[1]) / len, 0, (b[0] - a[0]) / len], [len, h, v0], info);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry(), count = this.pos.length / 3;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(this.nor, (v) => Math.round(v * 127)), 3, true));
    g.setAttribute('aWall', new THREE.BufferAttribute(new Float32Array(this.wall), 4));
    g.setAttribute('aInfo', new THREE.BufferAttribute(Uint8Array.from(this.info), 3));
    g.setIndex(new THREE.BufferAttribute(count > 65535 ? new Uint32Array(this.index) : new Uint16Array(this.index), 1));
    g.computeBoundingSphere();
    return g;
  }
}

/** Reads the records written by scripts/levels/kathmandu.mjs, in lists of `many` houses. */
export function* decode(bytes, terrain, many = Infinity) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let out = [];
  for (let o = 0; o < v.byteLength;) {
    const n = v.getUint8(o), floors = v.getUint8(o + 1), style = v.getUint8(o + 2), seed = v.getUint8(o + 3), x = v.getInt16(o + 4, true) / 10, z = v.getInt16(o + 6, true) / 10, p = [];
    o += 8;
    // Reversed, so that the outside is to the right of each edge as Faces expects.
    for (let i = 0; i < n; i++, o += 4) p.unshift([x + v.getInt16(o, true) / 20, z + v.getInt16(o + 2, true) / 20]);
    let y = Infinity, r = 0;
    for (const q of p) { y = Math.min(y, terrain.heightAt(...q)); r = Math.max(r, Math.hypot(q[0] - x, q[1] - z)); }
    // Away from the old town most houses are cement: painted in front, or still bare.
    const old = Math.hypot(x - OLD[0], z - OLD[1]) < OLD[2], pick = hash2(seed, Math.round(x * 7), 19);
    out.push({ p, floors, style: style !== BRICK || (old ? floors < 5 && pick < 0.72 : pick < 0.16) ? style : pick < 0.9 ? PLASTER : CONCRETE, seed, x, z, y, r, top: y + floors * FLOOR });
    if (out.length >= many) { yield out; out = []; }
  }
  yield out;
}

const roofOf = (f, p, y, info) => {
  const at = f.pos.length / 3;
  for (const q of p) { f.pos.push(q[0], y, q[1]); f.nor.push(0, 1, 0); f.wall.push(q[0], q[1], 1, 1); f.info.push(...info); }
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(p.map((q) => new THREE.Vector2(...q)), [])) {
    const [A, B, C] = [p[a], p[b], p[c]], up = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) < 0;
    f.index.push(at + a, at + (up ? b : c), at + (up ? c : b));
  }
};

/** Tiled eaves round an old house: a slope that starts outside the wall and ends on the roof. */
function tiled(f, b) {
  const n = b.p.length, out = b.p.map((q, i) => {
    const a = b.p[(i + n - 1) % n], c = b.p[(i + 1) % n], la = Math.hypot(q[0] - a[0], q[1] - a[1]), lc = Math.hypot(c[0] - q[0], c[1] - q[1]);
    const na = [-(q[1] - a[1]) / la, (q[0] - a[0]) / la], nc = [-(c[1] - q[1]) / lc, (c[0] - q[0]) / lc], x = na[0] + nc[0], z = na[1] + nc[1], k = 2 / Math.max(0.7, x * x + z * z);
    return [x * k, z * k]; // one metre outwards on both walls
  });
  const top = b.y + b.floors * FLOOR + (b.floors > 1 ? 0.9 : 0.2), ring = (d, y) => b.p.map((q, i) => [q[0] + out[i][0] * d, y, q[1] + out[i][1] * d]), low = ring(0.95, top - 0.55), high = ring(-1.1, top + 0.65), wall = ring(0, top - 0.95);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = b.p[i], c = b.p[j], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, nx = -(c[1] - a[1]) / l, nz = (c[0] - a[0]) / l;
    f.quad(low[i], low[j], high[j], high[i], [nx * 0.5, 0.86, nz * 0.5], [l, 2.4], [TILE, b.seed, 0]);
    f.quad(low[j], low[i], wall[i], wall[j], [nx * 0.4, -0.9, nz * 0.4], [l, 1], [TEMPLE, b.seed, 1]);
  }
  roofOf(f, high.map((q) => [q[0], q[2]]), top + 0.62, [TILE, b.seed, 0]);
}

/** Tiered temple on a stepped plinth, fitted to the outline. */
function temple(f, b) {
  let long = 0, yaw = 0;
  b.p.forEach((a, i) => { const c = b.p[(i + 1) % b.p.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (l > long) { long = l; yaw = -Math.atan2(c[1] - a[1], c[0] - a[0]); } });
  const s = Math.min(b.r * 1.25, 15), seed = b.seed;
  let y = b.y - 0.6;
  for (let i = 0; i < 3; i++) { const h = i ? 0.45 : 1.05; f.box(b.x, y, b.z, s * (1 - i * 0.09), h, s * (1 - i * 0.09), yaw, [STONE, seed, 0]); y += h; }
  let w = s * 0.62;
  const c = Math.cos(yaw), sn = Math.sin(yaw), corner = (r, h) => [[-r, -r], [-r, r], [r, r], [r, -r]].map(([u, v]) => [b.x + u * c + v * sn, h, b.z - u * sn + v * c]);
  for (let t = 0; t < b.floors; t++) {
    const h = t ? w * 0.5 : Math.max(2.6, w * 0.62), eave = w * (t === b.floors - 1 && t ? 0.98 : 0.86), next = w * 0.66, rise = eave * 0.62;
    f.box(b.x, y, b.z, w, h + rise * 0.5, w, yaw, [TEMPLE, seed, 0]);
    y += h;
    const last = t === b.floors - 1, low = corner(eave, y - 0.15), high = corner(last ? 0.12 : next * 0.5, y + rise);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, m = [(low[i][0] + low[j][0]) / 2 - b.x, (low[i][2] + low[j][2]) / 2 - b.z], l = Math.hypot(...m), k = Math.hypot(rise, l);
      f.quad(low[i], low[j], high[j], high[i], [(m[0] / l) * (rise / k), l / k, (m[1] / l) * (rise / k)], [eave * 2, k], [TILE, seed, 0]);
      const inner = corner(w * 0.5, y - 0.75);
      f.quad(low[j], low[i], inner[i], inner[j], [(m[0] / l) * 0.5, -0.86, (m[1] / l) * 0.5], [eave * 2, eave * 0.6], [TEMPLE, seed, 1]); // carved struts below the roof
    }
    y += rise * 0.92;
    w = next;
  }
  f.box(b.x, y - 0.1, b.z, 0.34, 0.5, 0.34, yaw, [GOLD, seed, 0]);
  f.box(b.x, y + 0.4, b.z, 0.14, 0.7, 0.14, yaw, [GOLD, seed, 0]);
}

/**
 * All houses of the city in square blocks. The plain blocks always exist; ledges, signs, roof
 * tanks and stair heads are only built around the camera, and collision shapes around the player.
 */
export class CityBuildings {
  static async create(env, look, bytes, terrain, streets, plain, old) {
    const [all] = decode(bytes, terrain);
    return new CityBuildings(env, { ...(await loadLayers(look.layers)), signs: await drawSigns() }, old ? old(all) : all, terrain, streets, plain);
  }

  /** `plain` leaves out the mirrored sky in the windows. */
  constructor(env, layers, buildings, terrain, streets, plain) {
    Object.assign(this, { terrain, streets, signs: layers.signs });
    this.material = env.patch(new THREE.MeshStandardMaterial(), { key: 'facade', matt: plain, extend: (shader) => facade(shader, layers) });
    this.group = new THREE.Group();
    this.blocks = new Map();
    for (const _ of this.add(buildings, '')) { /* the middle is built at once */ }
  }

  /** Builds the houses of one part of the city, one block at each step; blocks of different parts may overlap. */
  * add(buildings, part) {
    const blocks = new Map();
    for (const b of buildings) {
      const key = part + this.#key(b.x, b.z);
      if (!blocks.has(key)) blocks.set(key, { list: [], cx: (Math.floor(b.x / BLOCK) + 0.5) * BLOCK, cz: (Math.floor(b.z / BLOCK) + 0.5) * BLOCK });
      blocks.get(key).list.push(b);
    }
    const { terrain } = this;
    for (const [key, block] of blocks) {
      const f = new Faces();
      for (const b of block.list) {
        if (b.style === TEMPLE) { temple(f, b); continue; }
        b.fronts = b.p.map((a, i) => {
          if (b.bare) return false; // a palace has no shops
          const c = b.p[(i + 1) % b.p.length], len = Math.hypot(c[0] - a[0], c[1] - a[1]), nx = -(c[1] - a[1]) / len, nz = (c[0] - a[0]) / len;
          return len > 2 && terrain.maskAt((a[0] + c[0]) / 2 + nx * 2.2, (a[1] + c[1]) / 2 + nz * 2.2).road < 9.2;
        });
        const h = b.floors * FLOOR + (b.floors > 1 ? 0.9 : 0.2);
        b.p.forEach((a, i) => {
          const c = b.p[(i + 1) % b.p.length], len = Math.hypot(c[0] - a[0], c[1] - a[1]);
          f.quad([a[0], b.y - 1, a[1]], [c[0], b.y - 1, c[1]], [c[0], b.y + h, c[1]], [a[0], b.y + h, a[1]], [-(c[1] - a[1]) / len, 0, (c[0] - a[0]) / len], [len, h + 1, -1], [b.style === PLASTER && !b.fronts[i] && !b.bare && !b.white && hash2(b.seed, i, 41) < 0.34 ? CONCRETE : b.style, b.seed, b.white ? 3 : b.fronts[i] ? 1 : 0]);
        });
        if (b.eaves) tiled(f, b); else roofOf(f, b.p, b.top, [ROOF, b.seed, 0]);
      }
      block.mesh = this.#mesh(f);
      this.blocks.set(key, block);
      yield block;
    }
  }

  #key(x, z) { return Math.floor(x / BLOCK) * 4096 + Math.floor(z / BLOCK); }

  #mesh(f) {
    const mesh = new THREE.Mesh(f.geometry(), this.material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
    return mesh;
  }

  /** Concrete poles along the streets, with the bundles of cable that hang between them. */
  #poles(f, block) {
    const half = BLOCK / 2;
    for (const { points, half: w, paving, box } of this.streets.streets) {
      if (w < 1.7 || paving === 0 && w < 2 || box[0] > block.cx + half + 12 || box[2] < block.cx - half - 12 || box[1] > block.cz + half + 12 || box[3] < block.cz - half - 12) continue;
      let last = null;
      for (let i = 2; i < points.length; i += 5) {
        const a = points[i - 1], n = points[i], l = Math.hypot(n.x - a.x, n.z - a.z) || 1, x = n.x - ((n.z - a.z) / l) * (w + 0.35), z = n.z + ((n.x - a.x) / l) * (w + 0.35);
        const here = Math.abs(x - block.cx) <= half && Math.abs(z - block.cz) <= half, clear = this.terrain.maskAt(x, z).road > 7.6;
        if (!clear) { last = null; continue; }
        const y = this.terrain.heightAt(x, z), pole = { x, y, z };
        if (here) {
          f.box(x, y - 0.3, z, 0.24, 8, 0.24, 0, [SLAB, 90, 0]);
          f.box(x, y + 6.9, z, 0.1, 0.1, 1.5, -Math.atan2(n.z - a.z, n.x - a.x), [TANK, 9, 0]);
          if (last) for (let k = 0; k < 6; k++) {
            const r = hash2(Math.round(x * 5), k, 8), sag = 0.35 + r * 1.3, top = 7.1 - k * 0.24, off = (r - 0.5) * 0.9, at = (t) => [last.x + (x - last.x) * t + off * 0.4, last.y + (y - last.y) * t + top - sag * 4 * t * (1 - t), last.z + (z - last.z) * t + off * 0.4];
            for (let q = 0; q < 6; q++) this.#cable(f, at(q / 6), at((q + 1) / 6), k > 3 ? 0.045 : 0.022);
          }
        }
        last = pole;
      }
    }
  }

  /** A sheet that is seen from both sides. */
  #sheet(f, a, b, c, d, n, wall, info) { f.quad(a, b, c, d, n, wall, info); f.quad(b, a, d, c, n.map((v) => -v), wall, info); }

  /** Strings of prayer flags across the street and from pole to pole: blue, white, red, green, yellow. */
  #flags(f, block) {
    const half = BLOCK / 2;
    for (const { points, half: w, box } of this.streets.streets) {
      if (w < 1.5 || w > 6 || box[0] > block.cx + half || box[2] < block.cx - half || box[1] > block.cz + half || box[3] < block.cz - half) continue;
      for (let i = 3; i < points.length - 1; i += 4) {
        const n = points[i], a = points[i - 1], r = hash2(Math.round(n.x * 3), Math.round(n.z * 3), 23);
        if (r > 0.4 || Math.abs(n.x - block.cx) > half || Math.abs(n.z - block.cz) > half) continue;
        const l = Math.hypot(n.x - a.x, n.z - a.z) || 1, sx = -(n.z - a.z) / l, sz = (n.x - a.x) / l, reach = w + 2.2, skew = (r - 0.2) * 22, y = this.terrain.heightAt(n.x, n.z), high = 6.4 + r * 5;
        const at = (t) => { const u = (t - 0.5) * 2; return [n.x + sx * reach * u + (sz * -skew * u) / 2, y + high - 1.1 * (1 - u * u), n.z + sz * reach * u + (sx * skew * u) / 2]; };
        const long = Math.hypot(reach * 2, skew), many = Math.min(40, Math.round(long / 0.42));
        for (let q = 0; q < 6; q++) this.#cable(f, at(q / 6), at((q + 1) / 6), 0.008);
        for (let k = 0; k < many; k++) {
          const p = at((k + 0.08) / many), q = at((k + 0.9) / many), d = 0.36, blow = (hash2(k, Math.round(n.x), 3) - 0.35) * 0.3, dx = (q[0] - p[0]) / 0.36, dz = (q[2] - p[2]) / 0.36;
          this.#sheet(f, [p[0] - dz * blow, p[1] - d, p[2] + dx * blow], [q[0] - dz * blow, q[1] - d, q[2] + dx * blow], q, p, [-dz * 0.9, 0.3, dx * 0.9], [0.36, d], [CLOTH, k % 5, 1]);
        }
      }
    }
  }

  /** Two crossed strips: a cable is seen from every side. */
  #cable(f, a, b, r) {
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, sx = (-(b[2] - a[2]) / l) * r, sz = ((b[0] - a[0]) / l) * r, info = [TANK, 0, 0], w = [l, r];
    for (const [dx, dy, dz, n] of [[0, r, 0, [sx / r, 0, sz / r]], [sx, 0, sz, [0, 1, 0]]]) {
      const p = [[a[0] - dx, a[1] - dy, a[2] - dz], [b[0] - dx, b[1] - dy, b[2] - dz], [b[0] + dx, b[1] + dy, b[2] + dz], [a[0] + dx, a[1] + dy, a[2] + dz]];
      f.quad(...p, n, w, info);
      f.quad(p[1], p[0], p[3], p[2], n.map((v) => -v), w, info);
    }
  }

  /** Built in small portions, so that a new block never holds up a frame. */
  * #details(block) {
    const f = new Faces();
    let count = 0;
    this.#poles(f, block);
    yield;
    this.#flags(f, block);
    yield;
    for (const b of block.list) {
      if (++count % 8 === 0) yield;
      if (b.style === TEMPLE) continue;
      const r = (i) => hash2(b.seed + i * 31, Math.round(b.x * 3), i);
      b.p.forEach((a, i) => {
        if (!b.fronts[i]) return;
        const c = b.p[(i + 1) % b.p.length], len = Math.hypot(c[0] - a[0], c[1] - a[1]), dx = (c[0] - a[0]) / len, dz = (c[1] - a[1]) / len, nx = -dz, nz = dx, yaw = -Math.atan2(dz, dx);
        const at = (u, out, y, w, h, d, info) => f.box(a[0] + dx * u + nx * out, y, a[1] + dz * u + nz * out, w, h, d, yaw, info);
        const deep = b.style === BRICK ? 0.35 : 0.55 + 0.3 * r(1), info = b.style === BRICK ? [TEMPLE, b.seed, 1] : [SLAB, b.seed, 0];
        for (let k = b.style === BRICK ? b.floors : 1; k <= b.floors; k += Math.max(1, b.floors - 1)) at(len / 2, deep / 2, b.y + k * FLOOR - 0.16, len, 0.16, deep, info);
        // Balconies with a solid rail.
        if (b.style !== BRICK && len > 5 && r(2) > 0.55) for (let k = 1; k < b.floors; k++) { at(len * 0.5, 0.5, b.y + k * FLOOR, len * 0.5, 0.12, 1, [SLAB, b.seed, 0]); at(len * 0.5, 0.96, b.y + k * FLOOR + 0.1, len * 0.5, 0.8, 0.08, [SLAB, b.seed, 1]); }
        // A concrete shade over every window of the street front, and a rail of flower pots here and there.
        if (b.style !== BRICK && len > 2.4) {
          const bays = Math.max(1, Math.floor(len / 2.7)), bw = len / bays;
          for (let k = 1; k < Math.min(b.floors, 6); k++) for (let q = 0; q < bays; q++) at((q + 0.5) * bw, 0.21, b.y + k * FLOOR + 2.36, Math.min(1.9, bw * 0.86), 0.07, 0.42, [SLAB, b.seed, r(8) > 0.5 ? 1 : 0]);
        }
        // Tin or canvas awnings over the shops.
        for (let u = 1.7; u < len - 1.2; u += 3.1) {
          const s = hash2(b.seed + i * 3, Math.round(u * 9 + b.x), 6), W = 1.42;
          if (s > 0.46) continue;
          const y0 = b.y + 2.42, out = 1.05 + s, p = (q, o, y) => [a[0] + dx * (u + q) + nx * o, y, a[1] + dz * (u + q) + nz * o];
          this.#sheet(f, p(-W, out, y0 - 0.42), p(W, out, y0 - 0.42), p(W, 0.02, y0), p(-W, 0.02, y0), [nx * 0.4, 0.9, nz * 0.4], [W * 2, 1.2], [CLOTH, Math.floor(s * 550), 0]);
          this.#sheet(f, p(-W, out, y0 - 0.62), p(W, out, y0 - 0.62), p(W, out, y0 - 0.42), p(-W, out, y0 - 0.42), [nx, 0, nz], [W * 2, 0.2], [CLOTH, Math.floor(s * 550), 0]);
        }
        // Washing on the upper floors.
        if (len > 5 && b.floors > 2 && r(9 + i) > 0.6) {
          const k = 1 + Math.floor(r(10) * (b.floors - 1)), y0 = b.y + k * FLOOR + 1.9;
          for (let q = 0; q < 6; q++) { const u = len * 0.25 + q * 0.46, h = 0.45 + hash2(b.seed, q, 9) * 0.5, p = (e, y) => [a[0] + dx * (u + e) + nx * 0.75, y, a[1] + dz * (u + e) + nz * 0.75]; this.#sheet(f, p(0, y0 - h), p(0.38, y0 - h), p(0.38, y0), p(0, y0), [nx, 0.1, nz], [0.38, h], [CLOTH, Math.floor(hash2(b.seed, q, 4) * 255), 0]); }
        }
        // Shop signs, flat above the shutters or sticking out.
        for (let u = 1.6; u < len - 1; u += 3.1) {
          const s = hash2(b.seed + i, Math.round(u * 7 + b.z), 5);
          if (s > 0.3) at(u, 0.12, b.y + 2.45, 2.7, 0.68, 0.1, [SLAB, Math.floor(s * 255), 2]);
          if (s < 0.24 && b.floors > 1) at(u, 0.62, b.y + 3.3 + s * 6, 0.09, 1.5, 0.95, [SLAB, Math.floor(s * 990), 3]);
        }
      });
      // Posts with bent steel wait on the roof for the next floor.
      if (b.style !== BRICK && !b.eaves && !b.bare && r(11) > 0.42) for (const q of b.p) {
        const k = 0.35 / (Math.hypot(b.x - q[0], b.z - q[1]) || 1), x = q[0] + (b.x - q[0]) * k, z = q[1] + (b.z - q[1]) * k, y = b.top + (b.floors > 1 ? 0.7 : 0);
        f.box(x, y, z, 0.28, 1.0, 0.28, 0, [SLAB, b.seed, 0]);
        for (const [e, g] of [[-0.08, -0.08], [0.08, 0.08]]) f.box(x + e, y + 1.0, z + g, 0.025, 0.75, 0.025, 0, [TANK, 1, 0]);
      }
      // A bamboo pole with flags.
      if (b.floors > 2 && !b.bare && r(12) > 0.8) {
        const x = b.p[0][0] + (b.x - b.p[0][0]) * 0.25, z = b.p[0][1] + (b.z - b.p[0][1]) * 0.25; f.box(x, b.top, z, 0.06, 4.4, 0.06, 0, [TANK, 1, 0]);
        for (let q = 0; q < 5; q++) this.#sheet(f, [x, b.top + 2.0 + q * 0.45, z], [x + 0.42, b.top + 1.94 + q * 0.45, z + 0.12], [x + 0.42, b.top + 2.34 + q * 0.45, z + 0.12], [x, b.top + 2.4 + q * 0.45, z], [0.2, 0, 1], [0.42, 0.4], [CLOTH, 4 - q, 1]);
      }
      if (b.r > 3.4 && !b.eaves && !b.bare) {
        const yaw = r(3) * 3, ox = b.x + (r(4) - 0.5) * b.r * 0.5, oz = b.z + (r(5) - 0.5) * b.r * 0.5;
        if (r(6) > 0.35) f.box(ox, b.top, oz, 2.6, 2.3, 3.2, yaw, [b.style === BRICK ? BRICK : CONCRETE, b.seed, 0]);
        if (r(7) > 0.3) {
          const tx = b.x - (ox - b.x), tz = b.z - (oz - b.z), n = 8, ring = Array.from({ length: n }, (_, i) => [tx + Math.cos((-i / n) * 6.283) * 0.62, tz + Math.sin((-i / n) * 6.283) * 0.62]);
          f.box(tx, b.top, tz, 1.3, 1.1, 1.3, yaw, [SLAB, b.seed, 0]);
          f.prism(ring, b.top + 1.1, 1.45, [TANK, b.seed, 0]);
          roofOf(f, ring, b.top + 2.55, [TANK, b.seed, 0]);
        }
      }
    }
    return f.pos.length ? this.#mesh(f) : null;
  }

  update(camera, viewScale) {
    const { x, z } = camera.position, near = 230 * viewScale, far = 1200 * viewScale;
    const first = !this.started;
    this.started = true;
    if (this.job) this.#work(2);
    // Nearest first, so that near houses hide far ones before those are shaded.
    for (const b of this.blocks.values()) {
      b.mesh.renderOrder = Math.min(0, Math.hypot(b.cx - x, b.cz - z) / 1e4 - 1);
      const d = Math.max(Math.abs(b.cx - x), Math.abs(b.cz - z)) - BLOCK / 2;
      b.mesh.visible = d < far;
      b.mesh.castShadow = d < 110;
      if (d < near && b.detail === undefined && (first || !this.job)) { this.job = { block: b, parts: this.#details(b) }; if (first) this.#work(Infinity); }
      else if (d > near + 120 && b.detail !== undefined) { this.#drop(b.detail); b.detail = undefined; }
      if (b.detail) { b.detail.visible = d < near + 60; b.detail.castShadow = d <= 0; }
    }
  }

  /** Goes on with the block in hand for about `ms` milliseconds. */
  #work(ms) {
    const { block, parts } = this.job, end = performance.now() + ms;
    for (;;) {
      const { done, value } = parts.next();
      if (done) { block.detail = value; this.job = null; return; }
      if (performance.now() > end) return;
    }
  }

  #drop(mesh) { if (mesh) { this.group.remove(mesh); mesh.geometry.dispose(); } }

  /** Solid walls and roofs in the blocks around a point. */
  collide(world, { x, z }) {
    for (const b of this.blocks.values()) {
      const d = Math.max(Math.abs(b.cx - x), Math.abs(b.cz - z)) - BLOCK / 2;
      if (d < 90 && !b.collider) {
        const g = b.mesh.geometry;
        b.collider = world.createCollider(RAPIER.ColliderDesc.trimesh(g.attributes.position.array, Uint32Array.from(g.index.array)).setFriction(0.2));
      } else if (d > 150 && b.collider) { world.removeCollider(b.collider, false); b.collider = null; }
    }
  }

  dispose() {
    for (const b of this.blocks.values()) { b.mesh.geometry.dispose(); b.detail?.geometry.dispose(); }
    this.material.dispose(); this.signs.dispose();
  }
}

function facade(shader, layers) {
  Object.assign(shader.uniforms, { uLayers: { value: layers.color }, uLayersNR: { value: layers.nr }, uNoise: { value: layers.noise }, uSigns: { value: layers.signs } });
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
      attribute vec4 aWall; attribute vec3 aInfo; varying vec4 vWall; flat varying vec3 vInfo; varying vec3 vFaceN;`)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = aWall; vInfo = aInfo; vFaceN = normal;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\n${FACADE_PARS}`)
    .replace('#include <map_fragment>', FACADE)
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += faceGlow * uNight;')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = faceRough;')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = faceMetal;')
    .replace('#include <normal_fragment_maps>', 'normal = normalize( normal + ( viewMatrix * vec4( faceBump, 0.0 ) ).xyz );');
}

const FACADE_PARS = /* glsl */`
  uniform sampler2D uSigns; uniform highp sampler2DArray uLayers; uniform highp sampler2DArray uLayersNR; uniform sampler2D uNoise;
  varying vec4 vWall; flat varying vec3 vInfo; varying vec3 vFaceN;
  float hash1( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
  float lum( vec3 c ) { return dot( c, vec3( 0.3, 0.59, 0.11 ) ); }
  vec3 housePaint( float s ) {
    // Washed-out pinks, creams, greens and blues, as painted all over the city.
    if ( s < 0.16 ) return vec3( 0.70, 0.56, 0.36 );
    if ( s < 0.29 ) return vec3( 0.68, 0.34, 0.25 );
    if ( s < 0.40 ) return vec3( 0.70, 0.66, 0.57 );
    if ( s < 0.51 ) return vec3( 0.30, 0.52, 0.42 );
    if ( s < 0.61 ) return vec3( 0.30, 0.48, 0.64 );
    if ( s < 0.76 ) return vec3( 0.74, 0.50, 0.14 );
    if ( s < 0.84 ) return vec3( 0.62, 0.42, 0.50 );
    if ( s < 0.91 ) return vec3( 0.50, 0.17, 0.11 );
    return vec3( 0.52, 0.47, 0.42 );
  }
  vec3 vivid( float s ) {
    if ( s < 0.2 ) return vec3( 0.42, 0.045, 0.04 );
    if ( s < 0.4 ) return vec3( 0.03, 0.11, 0.33 );
    if ( s < 0.55 ) return vec3( 0.02, 0.22, 0.12 );
    if ( s < 0.72 ) return vec3( 0.62, 0.36, 0.03 );
    return vec3( 0.55, 0.54, 0.50 );
  }
`;

const FACADE = /* glsl */`
  float faceRough = 0.93, faceMetal = 0.0; vec3 faceGlow = vec3( 0.0 );
  vec3 faceBump = vec3( 0.0 );
  {
    float kind = vInfo.x, seed = vInfo.y / 255.0, special = vInfo.z;
    float dist = length( vViewPosition ), soft = smoothstep( 40.0, 160.0, dist );
    // Faces that look straight up or down, such as the undersides of cables, have no direction along the wall.
    vec3 along = abs( vFaceN.y ) > 0.5 ? vec3( 1.0, 0.0, 0.0 ) : normalize( cross( vec3( 0.0, 1.0, 0.0 ), vFaceN ) );
    vec2 uv = vWall.xy;
    vec4 dirt = texture2D( uNoise, vec2( uv.x * 0.035 + seed * 5.0, uv.y * 0.05 + seed ) );
    // Each surface reads only what it shows; far away the average colour is enough.
    vec2 dx = dFdx( uv ), dy = dFdy( uv );
    vec3 brickC = vec3( 0.29, 0.155, 0.11 ), brickN = vec3( 0.5 ), plasterC = vec3( 0.55 ), plasterN = vec3( 0.5 );
    if ( soft < 0.99 ) {
      if ( kind < 0.5 || ( kind > 1.5 && kind < 3.5 ) ) {
        brickC = mix( textureGrad( uLayers, vec3( uv * 0.95, 6.0 ), dx * 0.95, dy * 0.95 ).rgb, brickC, soft );
        if ( dist < 70.0 ) brickN = textureGrad( uLayersNR, vec3( uv * 0.95, 6.0 ), dx * 0.95, dy * 0.95 ).rgb;
      } 
      if ( ( kind > 0.5 && kind < 2.5 ) || ( kind > 8.5 && kind < 9.5 ) ) {
        plasterC = mix( textureGrad( uLayers, vec3( uv * 0.31 + seed, 7.0 ), dx * 0.31, dy * 0.31 ).rgb, plasterC, soft );
        if ( dist < 70.0 ) plasterN = textureGrad( uLayersNR, vec3( uv * 0.31 + seed, 7.0 ), dx * 0.31, dy * 0.31 ).rgb;
      }
    }
    vec3 brick = mix( brickC * vec3( 1.05, 0.86, 0.76 ), vec3( 0.30, 0.135, 0.085 ), soft * 0.6 ) * ( 0.75 + 0.5 * seed );
    float rough = 0.6 + 0.8 * lum( plasterC ) / 0.55;
    vec3 grey = vec3( 0.36, 0.345, 0.32 ) * rough, c = grey;
    vec2 bump = mix( plasterN.rg * 2.0 - 1.0, vec2( 0.0 ), soft );

    if ( kind < 2.5 ) {
      bool isBrick = kind < 0.5, bare = kind > 1.5;
      vec3 paint = ( special > 2.5 ? vec3( 0.70, 0.68, 0.62 ) : housePaint( hash1( vec2( seed, 2.0 ) ) ) ) * rough;
      c = isBrick ? brick : paint;
      if ( isBrick ) bump = mix( brickN.rg * 2.0 - 1.0, vec2( 0.0 ), soft );
      float level = floor( uv.y / 2.9 ), fy = uv.y - level * 2.9, len = vWall.z;
      float bays = max( 1.0, floor( len / ( isBrick ? 1.9 : 2.7 ) ) ), bw = len / bays, bay = floor( uv.x / bw ), fx = uv.x - ( bay + 0.5 ) * bw;
      float plain = 1.0; // 0 in doors, windows and shops
      bool parapet = uv.y > vWall.w - ( vWall.w > 4.0 ? 0.95 : 0.25 );
      if ( bare ) {
        // Unfinished frame: concrete posts and slabs, filled in with brick.
        float post = min( abs( abs( fx ) - bw * 0.5 ), 9.0 );
        c = post < 0.16 || fy < 0.24 ? grey : brick;
        bump *= post < 0.16 ? 1.0 : 0.5;
      }
      if ( ! parapet && uv.y > -0.2 && len > 1.7 ) {
        // Look through the wall into the opening: the reveal gives real depth.
        vec3 ray = normalize( vWorld - cameraPosition );
        float into = max( - dot( ray, vFaceN ), 0.08 );
        vec2 slide = vec2( dot( ray, along ), ray.y ) / into;
        float pick = hash1( vec2( bay + seed * 91.0, level + 3.0 ) );
        bool shop = level < 0.5 && special > 0.5 && special < 1.5;
        if ( shop ) {
          float w = bw * 0.5 - 0.17;
          if ( abs( fx ) < w && fy < 2.35 ) {
            plain = 0.0;
            bool open = pick > 0.36;
            float depth = open ? 1.6 : 0.14;
            vec2 q = vec2( fx, fy ) + slide * depth;
            bool back = abs( q.x ) < w && q.y < 2.35 && q.y > 0.0;
            if ( back && ! open ) {
              float rib = 0.5 + 0.5 * sin( q.y * 72.0 );
              c = mix( vivid( hash1( vec2( pick, seed ) ) ), vec3( 0.26 ), 0.35 ) * ( 0.62 + 0.55 * mix( rib, 0.5, soft ) ) * ( 0.7 + 0.5 * dirt.r );
              faceRough = 0.55; faceMetal = 0.25; bump = vec2( 0.0 );
            } else if ( back ) {
              // Shelves full of goods in the half-dark.
              vec2 cell = floor( q * vec2( 5.0, 3.2 ) );
              float shelf = step( 0.14, fract( q.y * 3.2 ) );
              c = mix( vec3( 0.03, 0.025, 0.02 ), vivid( hash1( cell + seed * 17.0 ) ) * 0.42 + 0.03, shelf * step( 0.25, hash1( cell * 1.7 + pick ) ) );
              bump = vec2( 0.0 );
              faceGlow = ( c * 2.2 + 0.05 ) * vec3( 1.0, 0.72, 0.42 );
            } else { c *= open ? 0.28 : 0.55; }
          }
        } else {
          vec2 size = isBrick ? vec2( 0.44, 0.62 ) : vec2( 0.42 + 0.38 * step( 0.5, seed ), 0.64 );
          size.x = min( size.x, bw * 0.38 );
          vec2 at = vec2( fx, fy - 1.62 );
          bool door = level < 0.5 && pick > 0.7;
          if ( door ) { size = vec2( 0.48, 1.05 ); at.y = fy - 1.05; }
          vec2 edge = abs( at ) - size;
          float frame = max( edge.x, edge.y );
          vec3 timber = isBrick ? vec3( 0.085, 0.045, 0.026 ) : mix( vec3( 0.13, 0.075, 0.04 ), vec3( 0.42, 0.41, 0.38 ), step( 0.6, seed ) );
          if ( frame < ( isBrick ? 0.17 : 0.07 ) && pick > 0.06 ) {
            plain = 0.0;
            if ( frame > 0.0 ) {
              c = timber * ( 0.7 + 0.6 * hash1( floor( uv * 14.0 ) ) );
              bump = vec2( 0.0 );
            } else {
              vec2 q = at + slide * 0.16;
              vec2 e2 = abs( q ) - size;
              if ( max( e2.x, e2.y ) > 0.0 ) c *= 0.5;
              else if ( door ) c = mix( timber, vivid( pick * 3.0 - 2.1 ), 0.4 ) * ( 0.7 + 0.5 * step( 0.06, abs( q.x ) ) );
              else if ( isBrick ) {
                // Carved lattice.
                vec2 g = abs( fract( vec2( q.x + q.y, q.x - q.y ) * 7.0 ) - 0.5 );
                c = mix( timber * 1.5, vec3( 0.012 ), mix( smoothstep( 0.14, 0.2, min( g.x, g.y ) ), 0.6, soft ) );
              } else {
                float bar = min( abs( q.x ), abs( q.y - size.y * 0.35 ) );
                bool curtain = pick > 0.55 && abs( q.x ) > size.x * ( pick - 0.3 );
                c = bar < 0.035 ? timber : curtain ? vivid( fract( pick * 7.0 ) ) * 0.35 + 0.05 : vec3( 0.018, 0.022, 0.026 );
                faceRough = bar < 0.035 ? 0.7 : 0.12;
                float lit = hash1( vec2( pick * 57.0, seed * 13.0 + level ) );
                if ( lit > 0.62 && bar >= 0.035 ) faceGlow = ( curtain ? c * 2.4 + 0.04 : vec3( 0.42 ) ) * mix( vec3( 1.0, 0.6, 0.28 ), vec3( 0.75, 0.88, 1.0 ), step( 0.93, lit ) );
              }
              bump = vec2( 0.0 );
            }
          } else if ( ! isBrick && at.y < 0.0 && abs( at.x ) < size.x + 0.05 ) c *= 0.86; // streaks below the sill
        }
      }
      if ( ! isBrick && ! bare && dist < 75.0 ) {
        // Old paint: cement shows where it has come off, the edge of every floor slab, damp that rises from the street.
        vec4 flake = texture2D( uNoise, uv * 0.33 + seed * 3.0 );
        float off = smoothstep( 0.645, 0.70, flake.r * 0.6 + dirt.b * 0.25 + flake.a * 0.15 + 0.09 * smoothstep( 2.2, 0.0, uv.y ) ) * smoothstep( 75.0, 50.0, dist );
        if ( plain > 0.5 ) {
          c = mix( c, grey * 1.05, off * 0.7 );
          float slab = smoothstep( 0.0, 0.03, fy ) * smoothstep( 0.20, 0.17, fy ) * step( 0.5, level );
          c = mix( c, c * 1.12 + 0.02, slab * 0.7 ) * ( 1.0 - 0.38 * smoothstep( 0.09, 0.0, abs( fy - 2.86 ) ) * ( 1.0 - soft ) );
          c = mix( c, c * vec3( 0.60, 0.62, 0.55 ), smoothstep( 1.5, 0.2, uv.y + flake.g * 1.6 ) * 0.6 );
        }
      }
      // Dust and splashed mud below, rain streaks above.
      c *= 0.72 + 0.5 * dirt.r;
      c = mix( c, vec3( 0.25, 0.2, 0.145 ), smoothstep( 1.0, 0.0, uv.y + dirt.g * 0.8 ) * 0.55 );
      c *= 1.0 - 0.35 * smoothstep( 0.5, 0.7, texture2D( uNoise, vec2( uv.x * 0.6, uv.y * 0.03 ) + seed ).g ) * smoothstep( vWall.w - 5.0, vWall.w, uv.y );
    } else if ( kind < 3.5 ) {
      // Temple: deep red brick below carved, painted timber.
      if ( special > 0.5 ) {
        float strut = smoothstep( 0.1, 0.16, abs( fract( uv.x * 1.3 ) - 0.5 ) );
        c = mix( vec3( 0.115, 0.045, 0.026 ) * ( 0.7 + 0.6 * hash1( floor( uv * 9.0 ) ) ), vec3( 0.03, 0.016, 0.011 ), strut );
      } else {
        float mid = abs( uv.x - vWall.z * 0.5 );
        c = brick * vec3( 0.95, 0.72, 0.66 );
        bump = brickN.rg * 2.0 - 1.0;
        if ( mid < vWall.z * 0.19 && uv.y < 2.3 ) { c = mid < vWall.z * 0.11 && uv.y < 2.0 ? vec3( 0.03, 0.02, 0.014 ) : vec3( 0.34, 0.19, 0.05 ) * ( 0.5 + 0.8 * hash1( floor( uv * 11.0 ) ) ); bump = vec2( 0.0 ); }
      }
    } else if ( kind < 4.5 ) {
      c = mix( grey * 0.85, vec3( 0.29, 0.20, 0.15 ), step( 0.6, seed ) * 0.6 ) * ( 0.6 + 0.8 * dirt.b );
    } else if ( kind < 5.5 ) {
      c = vec3( 0.022 ) * ( 1.0 + step( 0.85, fract( uv.y * 4.0 ) ) ); faceRough = 0.5; bump = vec2( 0.0 );
    } else if ( kind < 6.5 ) {
      float row = fract( uv.y * 4.5 ), tile = fract( uv.x * 4.0 + 0.5 * mod( floor( uv.y * 4.5 ), 2.0 ) );
      c = vec3( 0.27, 0.115, 0.07 ) * ( 0.55 + 0.6 * mix( row, 0.5, soft ) ) * ( 0.75 + 0.5 * hash1( floor( vec2( uv.x * 4.0, uv.y * 4.5 ) ) ) ) * ( 0.8 + 0.4 * smoothstep( 0.0, 0.12, tile ) );
      c = mix( c, vec3( 0.12, 0.13, 0.06 ), smoothstep( 0.55, 0.75, dirt.g ) * 0.5 );
      bump = vec2( 0.0 );
    } else if ( kind > 9.5 ) {
      // Cloth and painted tin: prayer flags, awnings, washing.
      float n = floor( vInfo.y + 0.5 );
      if ( special > 0.5 ) c = n < 0.5 ? vec3( 0.03, 0.13, 0.52 ) : n < 1.5 ? vec3( 0.78 ) : n < 2.5 ? vec3( 0.62, 0.03, 0.03 ) : n < 3.5 ? vec3( 0.03, 0.34, 0.10 ) : vec3( 0.85, 0.52, 0.03 );
      else c = mix( vivid( fract( seed * 7.0 ) ), vec3( 0.5 ), 0.12 ) * ( 0.75 + 0.3 * mix( step( 0.5, fract( uv.x * 5.0 ) ), 0.5, soft ) );
      c *= 0.75 + 0.4 * dirt.r; bump = vec2( 0.0 ); faceRough = 0.85;
    } else if ( kind < 7.5 ) { c = vec3( 0.83, 0.55, 0.17 ); faceRough = 0.3; faceMetal = 0.9; bump = vec2( 0.0 ); }
    else if ( kind < 8.5 ) { c = texture( uLayers, vec3( uv * 0.4, 8.0 ) ).rgb * vec3( 0.85, 0.72, 0.64 ); }
    else {
      vec3 paint = housePaint( hash1( vec2( seed, 2.0 ) ) );
      c = special > 0.5 ? paint * rough * ( 0.7 + 0.5 * dirt.r ) : grey * ( 0.75 + 0.5 * dirt.r );
      if ( special > 1.5 ) {
        // Painted sign: a plain field, a border and marks that only suggest writing.
        vec2 s = clamp( uv / max( vWall.zw, vec2( 0.01 ) ), 0.004, 0.996 ); s.y = 1.0 - s.y;
        bool tall = special > 2.5, face = vWall.z > 0.5;
        float n = floor( vInfo.y + 0.5 );
        vec2 cell = tall ? vec2( mod( n, ${SIGN_TALL}.0 ), 0.0 ) : vec2( mod( n, ${SIGN_COLUMNS}.0 ), mod( floor( n / ${SIGN_COLUMNS}.0 ), ${SIGN_ROWS}.0 ) );
        if ( ! face ) s = vec2( 0.01 );
        vec2 at = tall ? vec2( ( cell.x + s.x ) / ${SIGN_TALL}.0, 0.75 + s.y * 0.25 ) : vec2( ( cell.x + s.x ) / ${SIGN_COLUMNS}.0, ( cell.y + s.y ) / ${SIGN_ROWS}.0 * 0.75 );
        vec2 scale = tall ? vec2( 1.0 / ${SIGN_TALL}.0, 0.25 ) : vec2( 1.0 / ${SIGN_COLUMNS}.0, 0.75 / ${SIGN_ROWS}.0 );
        c = textureGrad( uSigns, at, dx / max( vWall.zw, vec2( 0.01 ) ) * scale * vec2( 1.0, -1.0 ), dy / max( vWall.zw, vec2( 0.01 ) ) * scale * vec2( 1.0, -1.0 ) ).rgb * ( 0.62 + 0.45 * dirt.r );
        faceRough = 0.6; bump = vec2( 0.0 );
        if ( hash1( vec2( seed, 7.0 ) ) > 0.45 ) faceGlow = c * 1.1;
      }
    }
    faceBump = along * bump.x * 0.55;
    faceBump.y += ( vFaceN.y > 0.5 ? 0.0 : bump.y * 0.55 );
    diffuseColor.rgb = c;
  }
`;
