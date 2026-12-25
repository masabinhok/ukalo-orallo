import * as THREE from 'three';
import { RAPIER } from '../core/physics.js';
import { valueNoise } from './fields.js';
import { TERRAIN_FRAGMENT_PARS, TERRAIN_ALBEDO } from './terrainShader.js';

const CHUNK = 64; // cells per chunk side
const LOD_STEP = [1, 2, 4, 8];
const LOD_RANGE = [260, 750, 1700, Infinity];
export const ROAD_RANGE = 16; // metres covered by the 8-bit road distance

const LAYERS = ['rocky_trail', 'gravelly_sand', 'ganges_river_pebbles', 'cliff_side', 'rustic_stone_wall'];
let layerCache;

/** Loads the ground layers as two array textures: colour, and normal XY + roughness. */
export function loadLayers() {
  return (layerCache ??= (async () => {
    const base = `${import.meta.env.BASE_URL}assets/textures/`;
    const stack = async (suffix, colorSpace) => {
      const size = 1024;
      const data = new Uint8Array(size * size * 4 * LAYERS.length);
      const ctx = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true });
      await Promise.all(LAYERS.map(async (name, i) => {
        const blob = await (await fetch(`${base}${name}${suffix}`)).blob();
        const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
        ctx.drawImage(bmp, 0, 0);
        data.set(ctx.getImageData(0, 0, size, size).data, i * size * size * 4);
      }));
      const t = new THREE.DataArrayTexture(data, size, size, LAYERS.length);
      t.colorSpace = colorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = 8;
      t.needsUpdate = true;
      return t;
    };
    const [color, nr] = await Promise.all([stack('_color.webp', THREE.SRGBColorSpace), stack('_nr.jpg', THREE.NoColorSpace)]);
    return { color, nr, noise: noiseTexture() };
  })());
}

/** 256² tileable noise with four independent channels. */
function noiseTexture() {
  const n = 256, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let c = 0; c < 4; c++) {
    let v = 0, amp = 0.5;
    for (let o = 0; o < 4; o++) {
      const p = 8 << o; // period in lattice cells, so the edges match
      const fx = (x / n) * p, fy = (y / n) * p;
      const wrap = (i, j) => valueNoise(((i % p) + p) % p, ((j % p) + p) % p, c * 31 + o);
      const xi = Math.floor(fx), yi = Math.floor(fy), tx = fx - xi, ty = fy - yi;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      v += amp * ((wrap(xi, yi) * (1 - sx) + wrap(xi + 1, yi) * sx) * (1 - sy) + (wrap(xi, yi + 1) * (1 - sx) + wrap(xi + 1, yi + 1) * sx) * sy);
      amp *= 0.5;
    }
    data[(y * n + x) * 4 + c] = Math.round((v / 0.9375) * 255);
  }
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

function gridGeometry(step) {
  const n = CHUNK / step, pos = [], idx = [];
  const row = n + 1;
  for (let z = 0; z <= n; z++) for (let x = 0; x <= n; x++) pos.push(x * step, 0, z * step);
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const a = z * row + x;
    idx.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
  }
  // Skirts hang down from each edge and hide the cracks between detail levels.
  const edge = (cells, flip) => {
    const first = pos.length / 3;
    for (const [x, z] of cells) pos.push(x * step, 1.5 * step + 1, z * step);
    for (let i = 0; i < cells.length - 1; i++) {
      const a = cells[i][1] * row + cells[i][0], b = cells[i + 1][1] * row + cells[i + 1][0];
      const c = first + i, d = first + i + 1;
      if (flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
  };
  const r = Array.from({ length: n + 1 }, (_, i) => i);
  edge(r.map((i) => [i, 0]), false);
  edge(r.map((i) => [i, n]), true);
  edge(r.map((i) => [0, i]), true);
  edge(r.map((i) => [n, i]), false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx);
  return g;
}

/**
 * Heightfield terrain. Chunks are instanced flat grids that the vertex shader
 * lifts from a height texture, so the whole terrain is four draw calls.
 *
 * Masks (RGBA8 per cell): R road distance (0..16 m), G riverbed weight,
 * B water depth, A farmland weight. Light: see bakeLight().
 */
export class Terrain {
  static async create(env, data) {
    return new Terrain(env, data, await loadLayers());
  }

  constructor(env, { n, cell, heights, masks, light, palette = 0 }, layers) {
    Object.assign(this, { n, cell, heights, masks });
    this.size = (n - 1) * cell;
    this.min = -this.size / 2;
    const tex = (data, format, type, filter) => {
      const t = new THREE.DataTexture(data, n, n, format, type);
      t.minFilter = t.magFilter = filter;
      t.needsUpdate = true;
      return t;
    };
    this.textures = [
      tex(heights, THREE.RedFormat, THREE.FloatType, THREE.NearestFilter),
      tex(masks, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.LinearFilter),
      tex(light, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.LinearFilter),
    ];
    // Shift by half a texel, so that texel centres sit on the grid vertices.
    const pad = cell / 2, full = n * cell;
    env.setTerrainLight(this.textures[2], this.min - pad, this.min - pad, full, full);

    this.material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    env.patch(this.material, {
      key: 'terrain',
      extend: (shader) => {
        Object.assign(shader.uniforms, {
          uHeight: { value: this.textures[0] }, uMasks: { value: this.textures[1] },
          uLayers: { value: layers.color }, uLayersNR: { value: layers.nr }, uNoise: { value: layers.noise },
          uGrid: { value: new THREE.Vector3(this.min, cell, n) }, uPalette: { value: palette },
        });
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nuniform highp sampler2D uHeight;\nuniform vec3 uGrid;')
          .replace('#include <begin_vertex>', `
            vec3 transformed = position;
            vec2 gridPos = ( instanceMatrix * vec4( position.x, 0.0, position.z, 1.0 ) ).xz;
            ivec2 texel = clamp( ivec2( floor( ( gridPos - uGrid.x ) / uGrid.y + 0.5 ) ), ivec2( 0 ), ivec2( int( uGrid.z ) - 1 ) );
            transformed.y = texelFetch( uHeight, texel, 0 ).r - position.y;`);
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\n${TERRAIN_FRAGMENT_PARS}`)
          .replace('#include <map_fragment>', TERRAIN_ALBEDO)
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = groundRoughness;')
          .replace('#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( groundNormal, 0.0 ) ).xyz );');
      },
    });

    this.group = new THREE.Group();
    this.chunks = this.#chunkBounds();
    this.lods = LOD_STEP.map((step) => {
      const mesh = new THREE.InstancedMesh(gridGeometry(step), this.material, this.chunks.length);
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.count = 0;
      this.group.add(mesh);
      return mesh;
    });
    this.frustum = new THREE.Frustum();
    this.matrix = new THREE.Matrix4();
  }

  #chunkBounds() {
    const { n, cell, heights, min } = this, out = [];
    for (let cz = 0; cz + 1 < n; cz += CHUNK) for (let cx = 0; cx + 1 < n; cx += CHUNK) {
      let lo = Infinity, hi = -Infinity;
      for (let z = cz; z <= Math.min(cz + CHUNK, n - 1); z += 2) for (let x = cx; x <= Math.min(cx + CHUNK, n - 1); x += 2) {
        const h = heights[z * n + x];
        if (h < lo) lo = h;
        if (h > hi) hi = h;
      }
      const x = min + cx * cell, z = min + cz * cell, s = CHUNK * cell;
      out.push({ x, z, box: new THREE.Box3(new THREE.Vector3(x, lo - 4, z), new THREE.Vector3(x + s, hi + 2, z + s)) });
    }
    return out;
  }

  /** Chooses a detail level for every visible chunk. */
  update(camera, viewScale = 1) {
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const l of this.lods) l.count = 0;
    const m = new THREE.Matrix4();
    for (const c of this.chunks) {
      if (!this.frustum.intersectsBox(c.box)) continue;
      const d = c.box.distanceToPoint(camera.position) / viewScale;
      const mesh = this.lods[LOD_RANGE.findIndex((r) => d < r)];
      m.makeScale(this.cell, 1, this.cell).setPosition(c.x, 0, c.z);
      mesh.setMatrixAt(mesh.count++, m);
    }
    for (const l of this.lods) l.instanceMatrix.needsUpdate = true;
  }

  heightAt(x, z) {
    const { n, cell, heights, min } = this;
    const gx = Math.min(n - 1.001, Math.max(0, (x - min) / cell)), gz = Math.min(n - 1.001, Math.max(0, (z - min) / cell));
    const xi = gx | 0, zi = gz | 0, fx = gx - xi, fz = gz - zi, k = zi * n + xi;
    // Same diagonal as the render mesh.
    return fx + fz <= 1
      ? heights[k] + (heights[k + 1] - heights[k]) * fx + (heights[k + n] - heights[k]) * fz
      : heights[k + n + 1] + (heights[k + n] - heights[k + n + 1]) * (1 - fx) + (heights[k + 1] - heights[k + n + 1]) * (1 - fz);
  }

  normalAt(x, z, out = new THREE.Vector3()) {
    const e = this.cell;
    return out.set(this.heightAt(x - e, z) - this.heightAt(x + e, z), 2 * e, this.heightAt(x, z - e) - this.heightAt(x, z + e)).normalize();
  }

  /** Nearest mask texel: { road (m), river 0..1, water 0..1, farm 0..1 }. */
  maskAt(x, z) {
    const { n, cell, masks, min } = this;
    const xi = Math.min(n - 1, Math.max(0, Math.round((x - min) / cell))), zi = Math.min(n - 1, Math.max(0, Math.round((z - min) / cell)));
    const k = (zi * n + xi) * 4;
    return { road: (masks[k] / 255) * ROAD_RANGE, river: masks[k + 1] / 255, water: masks[k + 2] / 255, farm: masks[k + 3] / 255 };
  }

  surfaceAt(x, z) {
    const m = this.maskAt(x, z);
    if (m.road < 3.4) return 'road';
    if (m.water > 0.3) return 'water';
    return m.river > 0.4 ? 'gravel' : 'dirt';
  }

  addCollider(world) {
    const { n, heights, size } = this;
    const h = new Float32Array(n * n); // Rapier wants column-major data
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) h[x * n + z] = heights[z * n + x];
    return world.createCollider(RAPIER.ColliderDesc.heightfield(n - 1, n - 1, h, { x: size, y: 1, z: size }).setFriction(0.4));
  }

  dispose() {
    for (const l of this.lods) { l.geometry.dispose(); l.dispose(); }
    for (const t of this.textures) t.dispose();
    this.material.dispose();
  }
}
