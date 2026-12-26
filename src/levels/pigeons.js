import * as THREE from 'three';

const AWAY = 6, SEEN = 170; // metres: how close somebody may come, and from where the flock is drawn
const wing = (s) => [[0.02 * s, 0.13, 0.09], [0.02 * s, 0.13, -0.09], [0.3 * s, 0.13, -0.08], [0.24 * s, 0.13, 0.05]];

/** Body, tail, head and two wings: 26 triangles. `aWing` is how far a corner lies out on the wing. */
function bird() {
  const pos = [], out = [], col = [], index = [], body = [0.075, 0.082, 0.1], neck = [0.02, 0.055, 0.05];
  const add = (p, w, c) => { pos.push(...p); out.push(w); col.push(...c); return pos.length / 3 - 1; };
  const spindle = (z0, y0, z1, y1, r, c) => {
    const a = add([0, y0, z0], 0, c), b = add([0, y1, z1], 0, c), m = [0, 1, 2, 3].map((i) => { const t = (i * Math.PI) / 2; return add([Math.cos(t) * r, (y0 + y1) / 2 + Math.sin(t) * r, (z0 + z1) / 2 + 0.02], 0, c); });
    m.forEach((v, i) => { const n = m[(i + 1) % 4]; index.push(a, n, v, b, v, n); });
  };
  spindle(-0.2, 0.1, 0.13, 0.13, 0.062, body);
  spindle(0.08, 0.14, 0.19, 0.22, 0.036, neck);
  for (const s of [-1, 1]) {
    const q = wing(s).map((p) => add(p, Math.abs(p[0]), body));
    index.push(q[0], q[1], q[2], q[0], q[2], q[3], q[0], q[2], q[1], q[0], q[3], q[2]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aWing', new THREE.Float32BufferAttribute(out, 1));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Pigeons that peck on the square, fly up in front of people and settle again a little further on. */
export class Pigeons {
  constructor(terrain, spots, count) {
    this.terrain = terrain;
    this.spots = spots;
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float aWing; attribute float aFlap;')
        // On the ground the wings lie folded along the body.
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float open = step( 0.001, abs( aFlap ) );
          transformed.x *= aWing > 0.0 ? mix( 0.24, 1.0, open ) : 1.0;
          transformed.y += aWing * aFlap;`);
    };
    const g = bird();
    this.flap = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
    g.setAttribute('aFlap', this.flap);
    this.mesh = new THREE.InstancedMesh(g, material, count);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.birds = Array.from({ length: count }, (_, i) => { const b = { spot: i % spots.length, seed: Math.random() * 9, air: 0, y: 0, yaw: Math.random() * 6.28 }; Object.assign(b, this.#place(b.spot)); return b; });
    this.time = 0;
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(1.15, 1.15, 1.15);
  }

  #place(spot) {
    const [x, z, r] = this.spots[spot], a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * r;
    return { x: x + Math.cos(a) * d, z: z + Math.sin(a) * d };
  }

  update(dt, camera, near) {
    const c = camera.position;
    this.mesh.visible = this.spots.some(([x, z]) => Math.hypot(x - c.x, z - c.z) < SEEN);
    if (!this.mesh.visible) return;
    this.time += dt;
    const t = this.time;
    this.birds.forEach((b, i) => {
      if (!b.to && near && Math.hypot(near.x - b.x, near.z - b.z) < AWAY + Math.sin(b.seed * 7) * 1.5) {
        // To the calmest of the feeding places.
        const far = this.spots.map(([x, z], k) => [Math.hypot(near.x - x, near.z - z) + Math.random() * 14, k]).sort((m, n) => n[0] - m[0])[0][1];
        b.to = this.#place(far); b.from = { x: b.x, z: b.z }; b.air = 0;
        b.long = 2.4 + Math.hypot(b.to.x - b.x, b.to.z - b.z) / 11 + Math.random();
      }
      let pitch, flap = 0, y;
      if (b.to) {
        b.air = Math.min(1, b.air + dt / b.long);
        const k = b.air * b.air * (3 - 2 * b.air), side = Math.sin(b.air * Math.PI) * 5 * Math.sin(b.seed * 5), dx = b.to.x - b.from.x, dz = b.to.z - b.from.z, l = Math.hypot(dx, dz) || 1, ox = b.x, oz = b.z;
        b.x = b.from.x + dx * k - (dz / l) * side; b.z = b.from.z + dz * k + (dx / l) * side;
        if (Math.hypot(b.x - ox, b.z - oz) > 1e-3) b.yaw = Math.atan2(b.x - ox, b.z - oz);
        y = Math.sin(b.air * Math.PI) ** 0.7 * (5 + 2.5 * Math.sin(b.seed * 3));
        flap = Math.sin(t * 44 + b.seed * 9) * 0.95 + 0.12;
        pitch = b.air < 0.35 ? -0.5 : 0.1;
        if (b.air >= 1) b.to = null;
      } else {
        // Two steps, a few pecks, a turn.
        const beat = (t * 0.7 + b.seed * 3) % 4;
        if (beat < 0.5) { b.x += Math.sin(b.yaw) * 0.22 * dt; b.z += Math.cos(b.yaw) * 0.22 * dt; } else if (beat > 3.8) b.yaw += Math.sin(b.seed * 40 + t) * 3 * dt;
        y = 0; pitch = beat > 1 && beat < 2.8 ? 0.35 + 0.35 * Math.sin(t * 9 + b.seed * 5) : 0;
      }
      this.m.compose(this.p.set(b.x, this.terrain.heightAt(b.x, b.z) + y, b.z), this.q.setFromEuler(this.e.set(pitch, b.yaw, 0, 'YXZ')), this.s);
      this.mesh.setMatrixAt(i, this.m);
      this.flap.array[i] = flap;
    });
    this.mesh.instanceMatrix.needsUpdate = this.flap.needsUpdate = true;
  }
}
