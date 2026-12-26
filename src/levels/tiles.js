import { gunzip, interleave, unpackHeights } from './landscape.js';
import { decode } from './cityBuildings.js';

const AHEAD = 1300; // metres: further than houses are drawn, so a part is there before it can be seen
const RETRY = 4; // seconds before a failed download is tried again
const SHARE = 2.5; // milliseconds of a frame that a new part may take

/** The outer parts of the city. Each is fetched when the player comes near and built a little per frame; it then stays. */
export class CityTiles {
  constructor(id, renderer, { data, terrain, buildings, streets, trees }) {
    Object.assign(this, { id, renderer, data, terrain, buildings, streets, trees, jobs: [], loading: 0, wait: 0 });
    const { n, inner, tile, cell } = data, first = (n - inner) / 2, side = (n - 1) / tile, size = tile * cell;
    this.tiles = [];
    for (let tz = 0; tz < side; tz++) for (let tx = 0; tx < side; tx++) {
      const x0 = tx * tile, z0 = tz * tile;
      if (x0 < first || z0 < first || x0 + 1 >= first + inner || z0 + 1 >= first + inner) this.tiles.push({ tx, tz, x0, z0, x: terrain.min + x0 * cell, z: terrain.min + z0 * cell, size, state: 'far' });
    }
  }

  static distance(t, p) { return Math.hypot(Math.max(t.x - p.x, 0, p.x - t.x - t.size), Math.max(t.z - p.z, 0, p.z - t.z - t.size)); }

  /** Is everything within `r` metres of a point in place? */
  ready(p, r = 0) { return this.tiles.every((t) => t.state === 'ready' || CityTiles.distance(t, p) > r); }

  update(dt, p) {
    this.wait -= dt;
    if (!this.loading && this.wait <= 0) {
      let next = null, least = AHEAD;
      for (const t of this.tiles) if (t.state === 'far') { const d = CityTiles.distance(t, p); if (d < least) { least = d; next = t; } }
      if (next) this.#fetch(next);
    }
    const end = performance.now() + SHARE;
    while (this.jobs.length && performance.now() < end) if (this.jobs[0].next().done) this.jobs.shift();
  }

  async #fetch(t) {
    t.state = 'loading';
    this.loading++;
    try {
      const bytes = await gunzip(this.id, `tiles/${t.tx}-${t.tz}`);
      if (!this.gone) this.jobs.push(this.#build(t, bytes));
    } catch (e) {
      console.warn(e.message);
      t.state = 'far';
      this.wait = RETRY;
      this.loading--;
    }
  }

  * #build(t, bytes) {
    const { data, terrain } = this, n = data.tile + 1, size = n * n;
    const heights = unpackHeights(bytes, n, data.heightScale);
    yield;
    const masks = interleave(bytes.subarray(size * 2), n, 4);
    yield;
    const light = interleave(bytes.subarray(size * 6), n, 2);
    yield;
    yield* terrain.patch(this.renderer, t.x0, t.z0, n, { heights, masks, light });
    const houses = [];
    for (const some of decode(bytes.subarray(size * 8), terrain, 150)) { houses.push(...some); yield; }
    for (const block of this.buildings.add(houses, `${t.tx}-${t.tz}:`)) { this.streets.avoid(block.list); yield; }
    this.trees.clear(t.x, t.z, t.x + t.size, t.z + t.size);
    t.state = 'ready';
    this.loading--;
  }

  dispose() { this.gone = true; this.jobs.length = 0; }
}
