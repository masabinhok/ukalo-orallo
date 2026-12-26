import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** One geometry that shows `shown` on screen and draws the simpler `cast` into the shadow maps. */
function withShadowShape(shown, cast) {
  const g = mergeGeometries([shown, cast]), split = shown.index.count;
  g.setDrawRange(0, split);
  g.userData.shadowRange = [split, cast.index.count];
  return g;
}

/**
 * Instanced props with distance and view culling.
 *
 * Items live in square cells. Cells are filled on first use through `fill(cx, cz, add)`,
 * so small scatter only exists near the camera. Items close to the camera are drawn
 * even when out of view, because their shadows can still be visible.
 *
 * Each prop has up to three sets of instances: near ones at full detail that cast shadows,
 * far ones with the reduced geometry that stay out of the shadow maps, and (for forests)
 * a few triangles from `lowFrom` metres on. `reach` is how far ahead cells are filled.
 */
export class InstancedProps {
  constructor(props, { cell = 64, scale = 1, reach = 2 * cell } = {}) {
    this.group = new THREE.Group();
    this.cell = cell;
    this.scale = scale;
    this.cells = new Map();
    this.fill = null;
    this.fillCells = Math.ceil((reach * scale) / cell);
    this.started = false;
    this.kinds = new Map();
    this.merged = [];
    this.frustum = new THREE.Frustum();
    this.sphere = new THREE.Sphere();
    this.m = new THREE.Matrix4();
    const instanced = (parts, capacity, shadow) => {
      const meshes = parts.map(({ geometry, material }) => {
        const mesh = new THREE.InstancedMesh(geometry, material, capacity);
        mesh.frustumCulled = false;
        mesh.castShadow = shadow;
        mesh.receiveShadow = true;
        mesh.count = 0;
        const range = geometry.userData.shadowRange;
        if (range) {
          mesh.onBeforeShadow = () => geometry.setDrawRange(...range);
          mesh.onAfterShadow = () => geometry.setDrawRange(0, range[0]);
        }
        this.group.add(mesh);
        return mesh;
      });
      // All meshes of a set share one matrix buffer.
      for (const mesh of meshes.slice(1)) mesh.instanceMatrix = meshes[0].instanceMatrix;
      meshes[0].instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      return { meshes, matrices: meshes[0].instanceMatrix, count: 0, capacity };
    };
    for (const [name, { near, far = near, low, lowFrom = Infinity, maxDistance, capacity, detail = 0, radius }] of Object.entries(props)) {
      // Forests cast shadows with their middle version: in a shadow nobody sees the difference.
      const full = low ? near.map((p, i) => ({ ...p, geometry: withShadowShape(p.geometry, far[i].geometry) })) : near;
      this.merged.push(...(low ? full.map((p) => p.geometry) : []));
      const sets = detail ? [instanced(full, Math.min(capacity, 90), true), instanced(far, capacity, false)] : [instanced(near, capacity, false)];
      if (low) {
        sets.push(instanced(low, capacity, false));
        for (const m of sets.at(-1).meshes) m.receiveShadow = false;
      }
      this.kinds.set(name, { name, maxDistance, detail, lowFrom, radius, sets });
    }
    this.reach = Math.max(...[...this.kinds.values()].map((k) => k.maxDistance));
    // Cells around the camera, nearest first: near things then hide far ones before those are shaded.
    const n = Math.ceil((this.reach * scale) / cell);
    this.rings = [];
    for (let dz = -n; dz <= n; dz++) for (let dx = -n; dx <= n; dx++) this.rings.push([dx, dz]);
    this.rings.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2);
  }

  #cellAt(cx, cz, create) {
    const key = cx * 65536 + cz;
    let c = this.cells.get(key);
    if (!c && create) this.cells.set(key, (c = { items: [], filled: false }));
    return c;
  }

  add(name, matrix, scale = 1) {
    const e = matrix.elements, x = e[12], z = e[14];
    const kind = this.kinds.get(name);
    this.#cellAt(Math.floor(x / this.cell), Math.floor(z / this.cell), true)
      .items.push({ kind, e: Float32Array.from(e), x, y: e[13], z, r: kind.radius * scale });
  }

  /** Forgets the cells that touch a rectangle; they are filled again when the camera is near. */
  clear(x0, z0, x1, z1) {
    const { cell } = this;
    for (let cx = Math.floor(x0 / cell); cx <= Math.floor(x1 / cell); cx++) for (let cz = Math.floor(z0 / cell); cz <= Math.floor(z1 / cell); cz++) this.cells.delete(cx * 65536 + cz);
  }

  update(camera) {
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const k of this.kinds.values()) for (const set of k.sets) set.count = 0;
    const { x: ex, y: ey, z: ez } = camera.position, { cell, sphere, frustum } = this;
    const ccx = Math.floor(ex / cell), ccz = Math.floor(ez / cell);
    let budget = this.started ? 2 : Infinity; // new cells per frame: filling many at once would stutter
    this.started = true;
    for (const [dx, dz] of this.rings) {
      const ring = Math.max(Math.abs(dx), Math.abs(dz)), near = ring <= this.fillCells;
      const c = this.#cellAt(ccx + dx, ccz + dz, near);
      if (!c) continue;
      if (near && !c.filled && (budget > 0 || ring < 2)) { c.filled = true; budget--; this.fill?.(ccx + dx, ccz + dz); }
      if (!c.items.length) continue;
      if (ring > 1) {
        sphere.center.set((ccx + dx + 0.5) * cell, c.items[0].y, (ccz + dz + 0.5) * cell);
        sphere.radius = cell * 1.5;
        if (!frustum.intersectsSphere(sphere)) continue;
      }
      for (const it of c.items) {
        const k = it.kind, d = Math.hypot(it.x - ex, it.y - ey, it.z - ez);
        if (d > k.maxDistance * this.scale + it.r) continue;
        let set = k.sets[d > k.lowFrom * this.scale ? 2 : k.detail && d > k.detail * this.scale + it.r ? 1 : 0];
        if (set.count >= set.capacity) set = k.sets.at(-1);
        if (set.count >= set.capacity) continue;
        sphere.center.set(it.x, it.y + it.r * 0.5, it.z);
        sphere.radius = it.r;
        if (d > 45 + it.r && !frustum.intersectsSphere(sphere)) continue;
        set.matrices.array.set(it.e, set.count++ * 16);
      }
    }
    for (const k of this.kinds.values()) for (const { meshes, matrices, count } of k.sets) {
      for (const m of meshes) m.count = count;
      matrices.clearUpdateRanges();
      matrices.addUpdateRange(0, count * 16);
      matrices.needsUpdate = true;
    }
  }

  dispose() {
    for (const g of this.merged) g.dispose();
    for (const k of this.kinds.values()) for (const set of k.sets) for (const m of set.meshes) m.dispose();
  }
}
