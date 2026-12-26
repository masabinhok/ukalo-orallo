import * as THREE from 'three';
import { hash2 } from './fields.js';

const REACH = 135, STEP = 26, SHARE = 1.2; // metres that are furnished around the player, how far they go before it is done again, and milliseconds of a frame it may take
const DECALS = 1400, STONES = 3200, CELLS = 4;
const [DASH, ZEBRA, COVER, HOLE, PATCH, SEAL, OIL, LEAVES, DUST, PAPER, GRATE, PETALS, SKID, CRACK, SPIT] = Array.from({ length: 15 }, (_, i) => i);

/** Pictures of everything that lies on a street, 4 x 4 in one texture. */
function drawMarks() {
  const size = 256, canvas = document.createElement('canvas'), c = canvas.getContext('2d');
  canvas.width = canvas.height = size * CELLS;
  let seed = 7;
  const r = (a = 1, b = 0) => { seed = (seed * 16807) % 2147483647; return b + ((a - b) * seed) / 2147483647; };
  const cell = (i, draw) => { c.save(); c.translate((i % CELLS) * size, Math.floor(i / CELLS) * size); c.beginPath(); c.rect(3, 3, size - 6, size - 6); c.clip(); draw(); c.restore(); };
  const blob = (x, y, rad, rough, points = 26) => { c.beginPath(); for (let i = 0; i < points; i++) { const a = (i / points) * 6.283, q = rad * (1 + r(rough, -rough)); c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.closePath(); };
  const wear = (n, big = 5) => { c.globalCompositeOperation = 'destination-out'; for (let i = 0; i < n; i++) { c.globalAlpha = r(0.9, 0.2); blob(r(size), r(size), r(big, 0.8), 0.5, 7); c.fill(); } c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; };
  const speckle = (n, x, y, spread, colors, big) => { for (let i = 0; i < n; i++) { const a = r(6.283), d = spread * Math.sqrt(r()) * r(1, 0.6); c.fillStyle = colors[Math.floor(r(colors.length))]; c.globalAlpha = r(0.95, 0.5); blob(x + Math.cos(a) * d, y + Math.sin(a) * d, r(big, big * 0.3), 0.4, 6); c.fill(); } c.globalAlpha = 1; };

  cell(DASH, () => { c.fillStyle = '#cfccc0'; c.fillRect(20, 6, size - 40, size - 12); wear(420, 7); });
  cell(ZEBRA, () => { c.fillStyle = '#cbc8bc'; for (let i = 0; i < 7; i++) c.fillRect(8 + i * 35, 8, 21, size - 16); wear(700, 6); });
  cell(COVER, () => {
    const g = c.createRadialGradient(128, 128, 90, 128, 128, 124); g.addColorStop(0, '#5a554c'); g.addColorStop(1, 'rgba(90,85,76,0)'); c.fillStyle = g; c.fillRect(0, 0, size, size);
    c.fillStyle = '#2b2825'; c.beginPath(); c.arc(128, 128, 98, 0, 7); c.fill(); c.strokeStyle = '#6d665b'; c.lineWidth = 6; c.beginPath(); c.arc(128, 128, 90, 0, 7); c.stroke();
    c.fillStyle = '#5b554b'; for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (Math.hypot(x, y) < 4.3) c.fillRect(128 + x * 18 - 6, 128 + y * 18 - 6 + (x % 2) * 5, 12, 9);
  });
  cell(HOLE, () => {
    c.fillStyle = '#6b5f4e'; c.globalAlpha = 0.75; blob(128, 128, 108, 0.13); c.fill(); c.globalAlpha = 1;
    c.fillStyle = '#3f372d'; blob(130, 130, 88, 0.14); c.fill(); c.fillStyle = '#5c4f3d'; blob(136, 142, 68, 0.16); c.fill();
    c.strokeStyle = '#1c1915'; c.lineWidth = 9; blob(124, 122, 90, 0.1); c.save(); c.setLineDash([230, 400]); c.stroke(); c.restore();
    speckle(240, 128, 134, 104, ['#8a7d68', '#4b4236', '#a29680', '#2e2822'], 6);
  });
  cell(PATCH, () => { c.fillStyle = '#26262a'; c.globalAlpha = 0.82; c.beginPath(); c.moveTo(14, 20); c.lineTo(238, 12); c.lineTo(244, 236); c.lineTo(10, 244); c.fill(); c.globalAlpha = 1; c.strokeStyle = '#111113'; c.lineWidth = 7; c.stroke(); speckle(500, 128, 128, 170, ['#4a4a4e', '#19191b', '#3a3a3c'], 2.6); wear(60, 4); });
  cell(SEAL, () => { c.strokeStyle = '#151517'; c.lineCap = 'round'; for (let k = 0; k < 3; k++) { c.lineWidth = r(9, 5); c.beginPath(); let x = 40 + k * 80, y = 6; c.moveTo(x, y); while (y < 250) { x += r(22, -22); y += r(26, 10); c.lineTo(x, y); } c.stroke(); } });
  cell(OIL, () => { for (let i = 0; i < 9; i++) { const x = 128 + r(50, -50), y = 128 + r(50, -50), rad = r(66, 22), g = c.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, 'rgba(14,13,13,0.45)'); g.addColorStop(1, 'rgba(14,13,13,0)'); c.fillStyle = g; c.fillRect(0, 0, size, size); } });
  cell(LEAVES, () => { for (let i = 0; i < 70; i++) { c.save(); c.translate(128 + r(112, -112) * r(1, 0.4), 128 + r(112, -112) * r(1, 0.4)); c.rotate(r(6.28)); c.fillStyle = ['#6b4a1e', '#8a6a24', '#4d3a1a', '#5d5a24', '#94702f'][Math.floor(r(5))]; c.beginPath(); c.ellipse(0, 0, r(9, 5), r(4.4, 2.2), 0, 0, 7); c.fill(); c.restore(); } });
  cell(DUST, () => { for (let i = 0; i < 14; i++) { const x = r(196, 60), y = r(196, 60), rad = r(60, 30), g = c.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, 'rgba(150,126,92,0.34)'); g.addColorStop(1, 'rgba(150,126,92,0)'); c.fillStyle = g; c.fillRect(0, 0, size, size); } speckle(260, 128, 128, 110, ['#8f7f66', '#a89a82', '#5d5242'], 3); });
  cell(PAPER, () => { for (let i = 0; i < 9; i++) { c.save(); c.translate(r(214, 42), r(214, 42)); c.rotate(r(6.28)); c.fillStyle = ['#d8d4c6', '#b9b4a4', '#2f62a8', '#c43a2c', '#d9a92e', '#cfd8dc'][Math.floor(r(6))]; const w = r(22, 8), h = r(15, 6); c.beginPath(); c.moveTo(-w / 2, -h / 2); c.lineTo(w / 2, -h / 2 + r(4)); c.lineTo(w / 2 - r(4), h / 2); c.lineTo(-w / 2 + r(4), h / 2); c.fill(); c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(-w / 2, 0, w, 1.6); c.restore(); } speckle(50, 128, 128, 110, ['#6f6656', '#b0a893'], 3); });
  cell(GRATE, () => { c.fillStyle = '#4c463d'; c.fillRect(30, 40, 196, 176); c.fillStyle = '#6f675a'; c.fillRect(38, 48, 180, 160); c.fillStyle = '#0c0b0a'; for (let i = 0; i < 8; i++) c.fillRect(48 + i * 21, 58, 11, 140); });
  cell(PETALS, () => { speckle(170, 128, 128, 100, ['#e08a12', '#f0a81e', '#c4571a', '#a3211c'], 5); });
  cell(SKID, () => { for (const x of [70, 186]) { const g = c.createLinearGradient(0, 6, 0, 250); g.addColorStop(0, 'rgba(12,12,13,0)'); g.addColorStop(0.35, 'rgba(12,12,13,0.5)'); g.addColorStop(1, 'rgba(12,12,13,0)'); c.fillStyle = g; c.fillRect(x - 13, 0, 26, size); } wear(160, 4); });
  cell(CRACK, () => { c.strokeStyle = 'rgba(16,15,14,0.8)'; const branch = (x, y, a, n) => { c.lineWidth = Math.max(1, n * 0.32); c.beginPath(); c.moveTo(x, y); for (let i = 0; i < n; i++) { a += r(0.7, -0.7); x += Math.cos(a) * 13; y += Math.sin(a) * 13; c.lineTo(x, y); if (n > 4 && r() < 0.24) { const at = [x, y]; c.stroke(); branch(...at, a + r(1.3, -1.3), n - 4); c.beginPath(); c.moveTo(...at); } } c.stroke(); }; branch(20, 128, 0, 15); branch(128, 128, 1.6, 9); branch(140, 120, -1.7, 9); });
  cell(SPIT, () => { speckle(26, 128, 128, 60, ['#5a1712', '#6e211a'], 9); speckle(60, 128, 128, 105, ['#5a1712'], 3); });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; map.flipY = false;
  return map;
}

/** Lines, patches, litter and kerb stones on the streets near the player: two draw calls, moved along with them. */
export class StreetDetail {
  constructor(env, terrain, streets, amount = 1) {
    Object.assign(this, { terrain, streets, amount, reach: REACH * (0.55 + 0.45 * amount), laid: 0, set: 0, group: new THREE.Group(), last: null });
    this.map = drawMarks();
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.cells = new THREE.InstancedBufferAttribute(new Float32Array(DECALS * 2), 2);
    flat.setAttribute('aCell', this.cells);
    const paint = env.patch(new THREE.MeshStandardMaterial({ map: this.map, transparent: true, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), {
      key: 'street-marks', matt: true,
      extend: (shader) => {
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aCell; varying float vFade;')
          .replace('#include <uv_vertex>', `vMapUv = ( vec2( mod( aCell.x, ${CELLS}.0 ), floor( aCell.x / ${CELLS}.0 ) ) + uv ) / ${CELLS}.0; vFade = aCell.y;`);
        shader.fragmentShader = shader.fragmentShader.replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\nvarying float vFade;')
          .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vFade * smoothstep( 135.0, 95.0, length( vViewPosition ) );');
      },
    });
    this.marks = Object.assign(new THREE.InstancedMesh(flat, paint, DECALS), { receiveShadow: true });
    const stone = new THREE.BoxGeometry(0.17, 0.3, 0.97), plain = env.patch(new THREE.MeshStandardMaterial({ roughness: 0.95 }), {
      key: 'kerb-stones', matt: true,
      extend: (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
          // Rubbed paint, dust and tyre marks.
          vec3 q = vWorld * vec3( 9.0, 13.0, 9.0 ); float k = sin( q.x + 1.7 * sin( q.z * 1.3 + q.y ) ) + sin( q.z * 1.6 + 1.9 * sin( q.x * 0.7 ) ) + 0.6 * sin( q.y * 2.1 + q.x * 2.7 + 2.0 * sin( q.z * 3.1 ) );
          float worn = smoothstep( 0.55, 1.5, k ) * smoothstep( 60.0, 15.0, length( vViewPosition ) );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.30, 0.275, 0.235 ), 0.22 + 0.5 * worn );`);
      },
    });
    this.stones = Object.assign(new THREE.InstancedMesh(stone, plain, STONES), { receiveShadow: true });
    this.stones.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(STONES * 3), 3);
    for (const m of [this.marks, this.stones]) { Object.assign(m, { count: 0, frustumCulled: false }); this.group.add(m); }
    this.marks.renderOrder = 1;
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.turn = new THREE.Quaternion(); this.n = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0); this.at = new THREE.Vector3(); this.size = new THREE.Vector3();
  }

  #put(kind, x, z, yaw, w, l, fade = 1) {
    if (this.laid >= DECALS) return;
    const i = this.laid++;
    this.terrain.normalAt(x, z, this.n);
    this.q.setFromUnitVectors(this.up, this.n).multiply(this.turn.setFromAxisAngle(this.up, yaw));
    this.marks.setMatrixAt(i, this.m.compose(this.at.set(x, this.terrain.heightAt(x, z) + 0.012, z), this.q, this.size.set(w, 1, l)));
    this.cells.setXY(i, kind, fade);
  }

  #stone(x, z, yaw, color, street) {
    if (this.set >= STONES) return;
    // Where the map has two streets side by side, only the first one gets a kerb.
    const cx = Math.round(x), cz = Math.round(z);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if ((this.kerbs.get((cx + a) * 8192 + cz + b) ?? street) !== street) return;
    this.kerbs.set(cx * 8192 + cz, street);
    const i = this.set++;
    this.terrain.normalAt(x, z, this.n);
    this.q.setFromUnitVectors(this.up, this.n).multiply(this.turn.setFromAxisAngle(this.up, yaw));
    this.stones.setMatrixAt(i, this.m.compose(this.at.set(x, this.terrain.heightAt(x, z) - 0.055, z), this.q, this.size.set(1, 1, 1)));
    this.stones.instanceColor.setXYZ(i, ...color);
  }

  update(p) {
    if (!p) return;
    const gone = this.last ? Math.hypot(p.x - this.last.x, p.z - this.last.z) : Infinity;
    if (gone > this.reach) this.job = null; // somewhere else altogether
    if (!this.job && gone >= STEP) { this.last = { x: p.x, z: p.z }; this.job = this.#furnish(this.last); }
    if (!this.job) return;
    // The old arrangement stays on the graphics chip until the new one is complete.
    const end = performance.now() + (gone > this.reach ? Infinity : SHARE);
    do if (this.job.next().done) { this.job = null; return; } while (performance.now() < end);
  }

  * #furnish(p) {
    this.laid = this.set = 0;
    this.kerbs = new Map();
    const near = this.streets.around(p.x, p.z, this.reach).sort((a, b) => (a.x - p.x) ** 2 + (a.z - p.z) ** 2 - (b.x - p.x) ** 2 - (b.z - p.z) ** 2);
    yield;
    for (const n of near) { this.#stretch(n); yield; }
    this.marks.count = this.laid; this.stones.count = this.set;
    for (const a of [this.marks.instanceMatrix, this.stones.instanceMatrix, this.cells, this.stones.instanceColor]) a.needsUpdate = true;
  }

  /** From one point of a street to the next. */
  #stretch(n) {
    const { street } = n, { points, half, paving } = street, i = n.id - points[0].id, next = points[i + 1];
    if (!next || paving <= 0 || half < 1.3) return;
    street.along ??= points.reduce((out, q, k) => { out.push(k ? out[k - 1] + Math.hypot(q.x - points[k - 1].x, q.z - points[k - 1].z) : 0); return out; }, []);
    const len = Math.hypot(next.x - n.x, next.z - n.z) || 1, dx = (next.x - n.x) / len, dz = (next.z - n.z) / len, yaw = Math.atan2(dx, dz), from = street.along[i];
    const meets = (q) => !!q && q.links.some((l) => l.to.street !== street), wide = half > 2.9;
    const spot = (along, side) => [n.x + dx * along + dz * side, n.z + dz * along - dx * side];
    const h = (k) => hash2(n.id, k, 41);
    const crossing = [points[i - 1], n, next, points[i + 2]].some(meets);

    if (wide && !crossing) for (let s = Math.ceil(from / 7) * 7; s < from + len; s += 7) this.#put(DASH, ...spot(s - from, 0), yaw, 0.15, 2.6, 0.55 + 0.4 * hash2(Math.round(s), street.points[0].id, 3));
    // A zebra crossing before some junctions.
    if (wide && !meets(n) && next.links.some((l) => l.to.street !== street && l.to.street.half > 2.2) && h(1) < 0.6) this.#put(ZEBRA, n.x, n.z, yaw, half * 2 - 0.5, 2.8, 0.85);

    if (h(2) < 0.1) this.#put(COVER, ...spot(len * h(3), half * (h(4) - 0.5)), h(5) * 6, 0.78, 0.78);
    if (h(6) < 0.2) this.#put(PATCH, ...spot(len * h(7), half * (h(8) - 0.5) * 1.1), yaw + (h(9) - 0.5) * 0.12, 0.9 + h(10) * 1.6, 1.2 + h(11) * 3.4, 0.75);
    if (h(12) < (wide ? 0.07 : 0.16)) { const s = 0.5 + h(13) * 0.8; this.#put(HOLE, ...spot(len * h(14), half * (h(15) - 0.5) * 1.3), h(16) * 6, s, s * 1.25, 0.95); }
    if (h(17) < 0.14) this.#put(SEAL, ...spot(len * h(18), half * (h(19) - 0.5) * 1.2), yaw + (h(20) - 0.5) * 2.2, 1.6, 3.2, 0.8);
    if (h(21) < 0.26) this.#put(OIL, ...spot(len * h(22), half * (h(23) - 0.5) * 1.4), h(24) * 6, 1.3 + h(25) * 1.6, 1.3 + h(25) * 1.6, 0.9);
    if (h(26) < 0.2) this.#put(CRACK, ...spot(len * h(27), half * (h(28) - 0.5) * 1.2), h(29) * 6, 2.6, 2.6, 0.7);
    if (wide && h(30) < 0.07) this.#put(SKID, ...spot(len * 0.5, half * (h(31) > 0.5 ? 0.48 : -0.48)), yaw, 1.5, 6, 0.8);
    for (const side of [1, -1]) {
      const k = side > 0 ? 40 : 60, edge = half - 0.55;
      if (h(k) < 0.3 * this.amount) this.#put(LEAVES, ...spot(len * h(k + 1), side * (edge + h(k + 2) * 1.2)), h(k + 3) * 6, 1.5, 1.5);
      if (h(k + 4) < 0.42) this.#put(DUST, ...spot(len * h(k + 5), side * edge), yaw, 1.6, 2.4 + h(k + 6) * 2);
      if (h(k + 7) < 0.3 * this.amount) this.#put(PAPER, ...spot(len * h(k + 8), side * (edge + 0.2 + h(k + 9))), h(k + 10) * 6, 1.4, 1.4);
      if (h(k + 11) < 0.05) this.#put(PETALS, ...spot(len * h(k + 12), side * (half + 0.5)), h(k + 13) * 6, 1.1, 1.1);
      if (h(k + 14) < 0.07) this.#put(SPIT, ...spot(len * h(k + 15), side * (half + 0.3)), h(k + 16) * 6, 0.45, 0.45, 0.8);
      if (wide && h(k + 17) < 0.08) this.#put(GRATE, ...spot(len * 0.5, side * (half - 0.3)), yaw, 0.42, 0.62);
      if (!wide || paving < 1 || hash2(Math.floor((from + len / 2) / 40), street.points[0].id * 2 + (side > 0 ? 1 : 0), 9) < 0.18) continue;
      // Kerb stones a metre long, painted in turn on the main streets; none across the mouth of another street.
      for (let s = Math.ceil(from); s < from + len; s++) {
        const [x, z] = spot(s - from, side * (half + 0.07));
        const room = this.terrain.maskAt(x, z).road - 8;
        if (crossing ? Math.abs(room) > 0.5 : room < -0.9 || room > 1.8) continue;
        const worn = 0.7 + 0.3 * hash2(s, n.id, 5);
        this.#stone(x, z, yaw, half < 3.8 ? [0.27, 0.262, 0.24] : s % 2 ? [0.55 * worn, 0.36 * worn, 0.035] : [0.035, 0.034, 0.034], street);
      }
    }
  }

  dispose() { this.map.dispose(); for (const m of [this.marks, this.stones]) { m.geometry.dispose(); m.material.dispose(); m.dispose(); } }
}
