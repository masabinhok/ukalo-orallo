const HASH = 12;
const keyOf = (x, z) => Math.floor(x / HASH) * 4096 + Math.floor(z / HASH);

/** The streets of a city as a network of points about 6 m apart. */
export class StreetNetwork {
  /** Reads what packStreets() in scripts/levels/kathmandu.mjs writes. */
  static unpack(bytes) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), size = v.getUint32(0, true), meta = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + size)));
    let a = 4 + size, b = a + meta.length * 4;
    return new StreetNetwork(meta.map(([k, w, paving, n, name, o]) => {
      let x = v.getInt16(a, true), z = v.getInt16(a + 2, true);
      const p = [x / 10, z / 10];
      a += 4;
      for (let i = 1; i < n; i++, b += 2) { x += v.getInt8(b); z += v.getInt8(b + 1); p.push(x / 10, z / 10); }
      return { p, w, v: paving, k, n: name || undefined, o };
    }));
  }

  constructor(streets) {
    this.nodes = [];
    this.cells = new Map();
    this.streets = streets.map(({ p, w, v, k, n, o }) => {
      const street = { half: w, paving: v, kind: k, name: n, oneway: !!o, points: [], box: [Infinity, Infinity, -Infinity, -Infinity] };
      for (let i = 0; i < p.length; i += 2) {
        const node = { id: this.nodes.length, x: p[i], z: p[i + 1], street, links: [] }, b = street.box;
        if (i) this.#link(this.nodes[node.id - 1], node);
        this.nodes.push(node);
        street.points.push(node);
        b[0] = Math.min(b[0], node.x); b[1] = Math.min(b[1], node.z); b[2] = Math.max(b[2], node.x); b[3] = Math.max(b[3], node.z);
        const key = keyOf(node.x, node.z);
        if (!this.cells.has(key)) this.cells.set(key, []);
        this.cells.get(key).push(node);
      }
      return street;
    });
    // Streets meet where they come close; an end reaches a little further than a crossing.
    for (const a of this.nodes) {
      const end = a === a.street.points[0] || a === a.street.points.at(-1), best = new Map();
      for (const b of this.around(a.x, a.z, 8)) {
        if (b.street === a.street) continue;
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        if (d < (end ? 7.5 : 3.2) && !(best.get(b.street)?.d < d)) best.set(b.street, { b, d });
      }
      for (const { b } of best.values()) this.#link(a, b);
    }
  }

  #link(a, b) {
    if (a.links.some((l) => l.to === b)) return;
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    a.links.push({ to: b, d });
    b.links.push({ to: a, d });
  }

  /** Takes out the few stretches that the map data leads through a house; a point keeps at least one way out. */
  avoid(buildings) {
    const side = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    let gone = 0;
    for (const { x, z, r, p } of buildings) for (const n of this.around(x, z, r + 4)) for (const { to } of [...n.links]) {
      if (to.id < n.id || n.links.length < 2 || to.links.length < 2) continue;
      const a = [n.x, n.z], b = [to.x, to.z];
      if (!p.some((c, i) => { const d = p[(i + 1) % p.length]; return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0; })) continue;
      n.links = n.links.filter((l) => l.to !== to); to.links = to.links.filter((l) => l.to !== n);
      gone++;
    }
    return gone;
  }

  /** All points within `r` metres. */
  around(x, z, r) {
    const out = [];
    for (let cx = Math.floor((x - r) / HASH); cx <= Math.floor((x + r) / HASH); cx++) for (let cz = Math.floor((z - r) / HASH); cz <= Math.floor((z + r) / HASH); cz++) {
      for (const n of this.cells.get(cx * 4096 + cz) ?? []) if ((n.x - x) ** 2 + (n.z - z) ** 2 <= r * r) out.push(n);
    }
    return out;
  }

  nearest(x, z, accept = () => true) {
    for (let r = 12; r < 800; r *= 2) {
      let best = null, d = Infinity;
      for (const n of this.around(x, z, r)) { const q = (n.x - x) ** 2 + (n.z - z) ** 2; if (q < d && accept(n)) { d = q; best = n; } }
      if (best) return best;
    }
    return null;
  }

  /** Quickest way between two points as a list of points; `cost(node)` weighs a street, Infinity closes it. */
  route(from, to, cost = () => 1) {
    const dist = new Map([[from, 0]]), prev = new Map(), heap = [[0, from]], done = new Set();
    const up = (i) => { while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const down = () => { for (let i = 0; ;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } };
    while (heap.length) {
      const [, n] = heap[0], last = heap.pop();
      if (heap.length) { heap[0] = last; down(); }
      if (done.has(n)) continue;
      done.add(n);
      if (n === to) { const path = [n]; while (prev.has(path[0])) path.unshift(prev.get(path[0])); return path; }
      for (const { to: m, d } of n.links) {
        const g = dist.get(n) + d * cost(m);
        if (g < (dist.get(m) ?? Infinity)) { dist.set(m, g); prev.set(m, n); heap.push([g + Math.hypot(m.x - to.x, m.z - to.z), m]); up(heap.length - 1); }
      }
    }
    return null;
  }
}
