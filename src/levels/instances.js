import * as THREE from 'three';

/**
 * Instanced props with distance and view culling.
 *
 * Items live in square cells. Cells are filled on first use through `fill(cx, cz, add)`,
 * so small scatter only exists near the camera. Items close to the camera are drawn
 * even when out of view, because their shadows can still be visible.
 *
 * Each prop has two sets of instances: near ones at full detail that cast shadows, and
 * far ones with the reduced geometry that stay out of the shadow maps.
 */
export class InstancedProps {
  constructor(props, { cell = 64, scale = 1 } = {}) {
    this.group = new THREE.Group();
    this.cell = cell;
    this.scale = scale;
    this.cells = new Map();
    this.fill = null;
    this.kinds = new Map();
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
        this.group.add(mesh);
        return mesh;
      });
      // All meshes of a set share one matrix buffer.
      for (const mesh of meshes.slice(1)) mesh.instanceMatrix = meshes[0].instanceMatrix;
      meshes[0].instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      return { meshes, matrices: meshes[0].instanceMatrix, count: 0, capacity };
    };
    for (const [name, { near, far = near, maxDistance, capacity, detail = 0, radius }] of Object.entries(props)) {
      const sets = detail ? [instanced(near, Math.min(capacity, 90), true), instanced(far, capacity, false)] : [instanced(near, capacity, false)];
      this.kinds.set(name, { name, maxDistance, detail, radius, sets });
    }
    this.reach = Math.max(...[...this.kinds.values()].map((k) => k.maxDistance));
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

  update(camera) {
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const k of this.kinds.values()) for (const set of k.sets) set.count = 0;
    const { x: ex, y: ey, z: ez } = camera.position, { cell, sphere, frustum } = this;
    const n = Math.ceil(this.reach / cell), ccx = Math.floor(ex / cell), ccz = Math.floor(ez / cell);
    for (let dz = -n; dz <= n; dz++) for (let dx = -n; dx <= n; dx++) {
      const near = Math.max(Math.abs(dx), Math.abs(dz)) <= 2;
      const c = this.#cellAt(ccx + dx, ccz + dz, near);
      if (!c) continue;
      if (near && !c.filled) { c.filled = true; this.fill?.(ccx + dx, ccz + dz); }
      for (const it of c.items) {
        const k = it.kind, d = Math.hypot(it.x - ex, it.y - ey, it.z - ez);
        if (d > k.maxDistance * this.scale + it.r) continue;
        let set = k.sets[k.detail && d > k.detail * this.scale + it.r ? 1 : 0];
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
    for (const k of this.kinds.values()) for (const set of k.sets) for (const m of set.meshes) m.dispose();
  }
}
