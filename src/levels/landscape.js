import * as THREE from 'three';
import { Environment } from '../core/environment.js';
import { RAPIER } from '../core/physics.js';
import { Terrain } from './terrain.js';
import { createBackdrop } from './backdrop.js';
import { InstancedProps } from './instances.js';
import { loadProps, propMaterials } from './props.js';
import { SUNS } from './sun.js';

const BASE = `${import.meta.env.BASE_URL}assets/`;

export async function gunzip(level, name) {
  const res = await fetch(`${BASE}${level}/${name}.bin`);
  if (!res.ok) throw new Error(`Could not load ${name} (${res.status})`);
  return new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

/** Undoes packHeights() from scripts/terrain-lib.mjs. */
export function unpackHeights(bytes, n, scale, offset = 0) {
  const out = new Float32Array(n * n), size = n * n;
  let rowStart = 0, q = 0;
  for (let k = 0; k < size; k++) {
    const raw = bytes[k] | (bytes[size + k] << 8), d = k ? (raw << 16) >> 16 : raw; // signed: only the steps between cells are limited to 16 bits
    q = (k % n ? q : k ? rowStart : 0) + d;
    if (k % n === 0) rowStart = q;
    out[k] = q * scale + offset;
  }
  return out;
}

export const interleave = (planes, n, channels) => {
  const out = new Uint8Array(n * n * 4), size = n * n;
  for (let c = 0; c < channels; c++) for (let k = 0; k < size; k++) out[k * 4 + c] = planes[c * size + k];
  return out;
};

/** Sets the middle square into the rough ground of the whole map; Terrain.patch() brings the details later. */
function widen(middle, outer, { n, inner, heightScale }) {
  const m = (n - 1) / 8 + 1, rough = unpackHeights(outer, m, heightScale), size = m * m, first = (n - inner) / 2;
  const heights = new Float32Array(n * n), masks = new Uint8Array(n * n * 4), light = new Uint8Array(n * n * 4).fill(255);
  for (let z = 0; z < n; z++) {
    const row = z >= first && z < first + inner, zi = Math.min(m - 2, z >> 3), fz = z / 8 - zi;
    for (let x = 0; x < n; x++) {
      if (row && x === first) { x += inner - 1; continue; }
      const xi = Math.min(m - 2, x >> 3), fx = x / 8 - xi, a = zi * m + xi, k = z * n + x, mix = (from, o) => (from[o + a] * (1 - fx) + from[o + a + 1] * fx) * (1 - fz) + (from[o + a + m] * (1 - fx) + from[o + a + m + 1] * fx) * fz;
      heights[k] = mix(rough, 0);
      masks[k * 4] = 255; masks[k * 4 + 1] = mix(outer, size * 2); masks[k * 4 + 2] = mix(outer, size * 3);
    }
    if (row) {
      const from = (z - first) * inner, to = z * n + first;
      heights.set(middle.heights.subarray(from, from + inner), to);
      masks.set(middle.masks.subarray(from * 4, (from + inner) * 4), to * 4);
      light.set(middle.light.subarray(from * 4, (from + inner) * 4), to * 4);
    }
  }
  return { heights, masks, light };
}

/**
 * Loads what every real place shares: sky, terrain, distant mountains and the prop materials.
 * `props` names the model file; `sky` is passed on to Environment.load().
 */
export async function loadLandscape(engine, id, { hdri, look, sky, props: file, only }) {
  const res = await fetch(`${BASE}${id}/level.json`);
  if (!res.ok) throw new Error(`Could not load ${id} (${res.status})`);
  const data = await res.json(), { n, cell, inner = n } = data;
  const [env, heightBytes, maskBytes, lightBytes, farBytes, outer, geometries] = await Promise.all([
    Environment.load(engine, { hdri: `${BASE}hdri/${hdri}.hdr`, sunAzimuth: SUNS[id].azimuth, ...sky }),
    ...['height', 'masks', 'light', 'far'].map((name) => gunzip(id, name)), inner < n ? gunzip(id, 'outer') : null, loadProps(file, only && new Set(only)),
  ]);
  env.baseAltitude = data.baseAltitude;

  // Normals are derived here instead of being shipped.
  let heights = unpackHeights(heightBytes, inner, data.heightScale, data.heightOffset), masks = interleave(maskBytes, inner, 4), light = interleave(lightBytes, inner, 2);
  if (outer) ({ heights, masks, light } = widen({ heights, masks, light }, outer, data));
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const k = z * n + x;
    const nx = heights[x ? k - 1 : k] - heights[x < n - 1 ? k + 1 : k], nz = heights[z ? k - n : k] - heights[z < n - 1 ? k + n : k];
    const l = 127.5 / Math.hypot(nx, 2 * cell, nz);
    light[k * 4 + 2] = nx * l + 127.5;
    light[k * 4 + 3] = nz * l + 127.5;
  }
  const terrain = await Terrain.create(env, { n, cell, heights, masks, light }, look);
  terrain.lods.forEach((l) => { l.renderOrder = 1; }); // after the props, which hide much of it
  engine.scene.add(terrain.group);

  const f = data.far;
  const backdrop = await createBackdrop(env, { n: f.n, cell: f.cell, heights: unpackHeights(farBytes, f.n, f.heightScale, f.offset), light: farBytes.subarray(f.n * f.n * 2), inner: ((n - 1) * cell) / 2 - f.cell }, look);
  const farSun = new THREE.DirectionalLight(sky.sunColor ?? 0xfff0dc, 4.4);
  farSun.position.copy(env.sunDirection);
  engine.backdrop.add(backdrop, farSun);

  const materials = await propMaterials(env, look), extras = [], props = [];
  return {
    data, env, terrain, materials, geometries, farSun,

    /**
     * kinds: { name: [max distance, full-detail distance (0 = never casts shadows), capacity, radius, distance of the simplest version] }
     * scatter(cx, cz, cell, density) returns the items of one cell when the camera comes within `reach`.
     */
    addProps(kinds, items, scatter, reach) {
      const parts = (g) => ['solid', 'soft'].filter((k) => g[k]).map((k) => ({ geometry: g[k], material: materials[k] }));
      const set = new InstancedProps(Object.fromEntries(Object.entries(kinds).map(([name, [maxDistance, detail, capacity, radius, lowFrom]]) => [name, {
        maxDistance, detail, capacity, radius, ...(lowFrom && { lowFrom, low: parts(geometries[name].low).map((p) => (p.material === materials.soft ? { ...p, material: materials.distant } : p)) }), near: parts(geometries[name].near), far: parts(geometries[name].far),
      }])), { scale: engine.quality.viewScale, reach });
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
      const place = (i) => {
        m.compose(p.set(i.x, i.y, i.z), q.setFromEuler(e.set(i.tiltX ?? 0, i.yaw ?? 0, i.tiltZ ?? 0)), s.setScalar(i.scale ?? 1));
        set.add(i.prop, m, i.scale ?? 1);
      };
      items.forEach(place);
      if (scatter) set.fill = (cx, cz) => scatter(cx, cz, set.cell, engine.quality.scatter).forEach(place);
      engine.scene.add(set.group);
      props.push(set);
      return set;
    },
    /** Extra meshes of the level, removed and freed together with it. */
    add(...objects) { extras.push(...objects); engine.scene.add(...objects); },
    addColliders(world, colliders) {
      terrain.addCollider(world, data);
      for (const { shape, x, y, z, yaw = 0 } of colliders) {
        const d = shape.length === 3 ? RAPIER.ColliderDesc.cuboid(...shape) : shape.length === 2 ? RAPIER.ColliderDesc.cylinder(...shape) : RAPIER.ColliderDesc.ball(shape[0]);
        world.createCollider(d.setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }).setFriction(0.2));
      }
    },
    update(camera) {
      terrain.update(camera, engine.quality.viewScale);
      for (const p of props) p.update(camera);
    },
    dispose() {
      engine.scene.remove(terrain.group, ...extras);
      engine.backdrop.remove(backdrop, farSun);
      for (const o of [...backdrop.children, ...extras]) { o.geometry?.dispose(); o.material?.dispose(); }
      for (const g of Object.values(geometries)) for (const l of Object.values(g)) for (const x of Object.values(l)) x.dispose();
      materials.solid.dispose();
      materials.soft.dispose();
      materials.distant.dispose();
      for (const p of props) { engine.scene.remove(p.group); p.dispose(); }
      terrain.dispose();
      env.dispose();
    },
  };
}
