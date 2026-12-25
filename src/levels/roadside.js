import * as THREE from 'three';

// [r, g, b, texture layer, texture scale, contrast, kind, roughness, metalness, bump], as in props.js
const MATERIAL = {
  stone: [0.31, 0.285, 0.235, 4, 0.4, 1.15, 0, 0.94, 0, 1.6],
  soil: [0.20, 0.185, 0.09, 5, 0.33, 0.9, 0, 0.96, 0, 1],
  concrete: [0.33, 0.32, 0.285, 1, 0.4, 0.8, 0, 0.93, 0, 0.8],
  dark: [0.13, 0.12, 0.10, 1, 0.4, 0.8, 0, 0.7, 0, 0.6],
  paint: [0.66, 0.65, 0.60, 1, 0.5, 0.5, 0, 0.85, 0, 0.5],
};

/**
 * Masonry that follows the road. A strip is { from, to, material, at(i) } where at(i) returns
 * the two edges of the strip at path point i and its normal: [ax, ay, az, bx, by, bz, nx, ny, nz].
 * Strips are cut into pieces, so that the ones out of view cost nothing.
 */
export function roadsideMeshes(strips, material, piece = 50) {
  const buckets = new Map();
  for (const s of strips) for (let from = s.from; from < s.to;) {
    const key = Math.floor(from / piece), to = Math.min(s.to, (key + 1) * piece);
    if (!buckets.has(key)) buckets.set(key, { pos: [], nor: [], col: [], surf: [], pbr: [], index: [] });
    const o = buckets.get(key), m = MATERIAL[s.material];
    for (let i = from; i <= to; i++) {
      const p = s.at(i), n = p.slice(6), k = o.pos.length / 3;
      o.pos.push(...p.slice(0, 6));
      for (let e = 0; e < 2; e++) { o.nor.push(...n); o.col.push(...m.slice(0, 3)); o.surf.push(...m.slice(3, 7)); o.pbr.push(...m.slice(7)); }
      if (i === from) continue;
      const q = [k - 2, k - 1, k, k + 1].map((v) => o.pos.slice(v * 3, v * 3 + 3));
      const u = q[2].map((v, c) => v - q[0][c]), w = q[1].map((v, c) => v - q[0][c]);
      const facing = (u[1] * w[2] - u[2] * w[1]) * n[0] + (u[2] * w[0] - u[0] * w[2]) * n[1] + (u[0] * w[1] - u[1] * w[0]) * n[2];
      if (facing > 0) o.index.push(k - 2, k, k - 1, k - 1, k, k + 1); else o.index.push(k - 2, k - 1, k, k - 1, k + 1, k);
    }
    from = to;
  }
  return [...buckets.values()].map((o) => {
    const g = new THREE.BufferGeometry();
    for (const [name, data, size] of [['position', o.pos, 3], ['normal', o.nor, 3], ['color', o.col, 3], ['aSurface', o.surf, 4], ['aPbr', o.pbr, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
    g.setIndex(o.index);
    const mesh = new THREE.Mesh(g, material);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  });
}
