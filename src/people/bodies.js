import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadModel } from '../core/models.js';

export const BONES = ['Hips', 'Chest', 'Head', 'ArmL', 'ForeL', 'ArmR', 'ForeR', 'ThighL', 'ShinL', 'ThighR', 'ShinR'];
const PARENT = [-1, 0, 1, 1, 3, 1, 5, 0, 7, 0, 9];
// Pivots of the standing body; they match scripts/blender/people.py.
const JOINTS = [[0, 0.93, 0], [0, 1.0, 0], [0, 1.46, -0.01], [0.185, 1.41, 0], [0.185, 1.14, 0], [-0.185, 1.41, 0], [-0.185, 1.14, 0], [0.092, 0.9, 0], [0.092, 0.49, 0], [-0.092, 0.9, 0], [-0.092, 0.49, 0]];
const SLOTS = ['Skin', 'Hair', 'Shirt', 'Trousers', 'Shoes', 'Trim'];
export const KINDS = ['man', 'topi', 'woman', 'police', 'jacket'];
export const WEAPON_MODELS = ['pistol', 'shotgun', 'rifle'];
const WIDTH = BONES.length * 3 + SLOTS.length, CAPACITY = 128;
const LOW_FROM = 22, MAX = 260;

const SKIN = /* glsl */`
  attribute float aBone; attribute float aSlot; attribute float aRow;
  uniform highp sampler2D uPeople;
  varying vec4 vCloth; varying vec3 vRest;
  mat4x3 personBone() {
    int b = int( aBone + 0.5 ) * 3, r = int( aRow + 0.5 );
    vec4 x = texelFetch( uPeople, ivec2( b, r ), 0 ), y = texelFetch( uPeople, ivec2( b + 1, r ), 0 ), z = texelFetch( uPeople, ivec2( b + 2, r ), 0 );
    return mat4x3( vec3( x.x, y.x, z.x ), vec3( x.y, y.y, z.y ), vec3( x.z, y.z, z.z ), vec3( x.w, y.w, z.w ) );
  }
`;
const skinned = (shader, texture) => {
  shader.uniforms.uPeople = { value: texture };
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${SKIN}`)
    .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize( mat3( personBone() ) * normal );')
    .replace('#include <begin_vertex>', `vec3 transformed = personBone() * vec4( position, 1.0 );
      vCloth = texelFetch( uPeople, ivec2( ${BONES.length * 3} + int( aSlot + 0.5 ), int( aRow + 0.5 ) ), 0 ); vRest = position;`);
};

/** Model files pack coordinates into small numbers between -1 and 1; this writes them out in metres. */
export function unpacked(g, matrix) {
  const out = new THREE.BufferGeometry(), v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(matrix);
  for (const k of ['position', 'normal']) {
    const a = g.attributes[k], f = new Float32Array(a.count * 3);
    for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i); (k === 'normal' ? v.applyMatrix3(nm).normalize() : v.applyMatrix4(matrix)).toArray(f, i * 3); }
    out.setAttribute(k, new THREE.BufferAttribute(f, 3));
  }
  return out;
}

/** One geometry per body: all bones merged, with the bone and the colour slot at every vertex. */
function bodyGeometry(scene, prefix) {
  const parts = [];
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!o.isMesh) return;
    // Meshes with several materials arrive as children of the named node.
    const bone = BONES.findIndex((b) => [o.name, o.parent.name].includes(`${prefix}_${b}`));
    if (bone < 0) return;
    const g = o.geometry, n = g.attributes.position.count, out = unpacked(g, o.matrixWorld);
    out.setAttribute('aBone', new THREE.BufferAttribute(new Float32Array(n).fill(bone), 1));
    out.setAttribute('aSlot', new THREE.BufferAttribute(new Float32Array(n).fill(Math.max(0, SLOTS.indexOf(o.material.name))), 1));
    out.setIndex([...g.index.array]);
    parts.push(out);
  });
  if (!parts.length) throw new Error(`people.glb has no ${prefix}`);
  return mergeGeometries(parts);
}

/**
 * Draws every person of the scene. Bone matrices and clothes live in one texture, a row per person,
 * so each kind of body is a single instanced draw call.
 */
export class Bodies {
  static async load(env) { return new Bodies(env, await loadModel('people')); }

  constructor(env, model) {
    this.people = new Set();
    this.group = new THREE.Group();
    this.data = new Float32Array(WIDTH * CAPACITY * 4);
    this.texture = new THREE.DataTexture(this.data, WIDTH, CAPACITY, THREE.RGBAFormat, THREE.FloatType);
    this.material = env.patch(new THREE.MeshStandardMaterial({ roughness: 0.88 }), {
      key: 'people', matt: true,
      extend: (shader) => {
        skinned(shader, this.texture);
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\nvarying vec4 vCloth; varying vec3 vRest;')
          .replace('#include <color_fragment>', `
            // The fourth number is the weave: 0 plain, 1 stripes, 2 checks, 3 a woven cap or border.
            float weave = floor( vCloth.a + 0.5 ), shade = 1.0;
            if ( weave > 2.5 ) shade = 0.6 + 0.8 * step( 0.5, fract( ( vRest.x + vRest.y ) * 34.0 ) * step( 0.3, fract( ( vRest.x - vRest.y ) * 34.0 ) ) );
            else if ( weave > 1.5 ) shade = 0.62 + 0.3 * step( 0.5, fract( vRest.x * 13.0 ) ) + 0.3 * step( 0.5, fract( vRest.y * 13.0 ) );
            else if ( weave > 0.5 ) shade = 0.6 + 0.6 * step( 0.5, fract( vRest.y * 15.0 ) );
            diffuseColor.rgb = vCloth.rgb * mix( 1.0, shade, smoothstep( 40.0, 12.0, length( vViewPosition ) ) );`);
      },
    });
    this.depth = new THREE.MeshDepthMaterial();
    this.depth.onBeforeCompile = (shader) => skinned(shader, this.texture);
    this.depth.customProgramCacheKey = () => 'people-depth';

    const make = (prefix, shadow) => {
      const mesh = new THREE.InstancedMesh(bodyGeometry(model, prefix), this.material, CAPACITY), id = new THREE.Matrix4();
      for (let i = 0; i < CAPACITY; i++) mesh.setMatrixAt(i, id);
      mesh.rows = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY), 1).setUsage(THREE.DynamicDrawUsage);
      mesh.geometry.setAttribute('aRow', mesh.rows);
      Object.assign(mesh, { count: 0, frustumCulled: false, castShadow: shadow, receiveShadow: true, customDepthMaterial: this.depth });
      this.group.add(mesh);
      return mesh;
    };
    this.kinds = Object.fromEntries(KINDS.map((k) => [k, [make(k, true), make(`${k}__low`, false)]]));

    this.metal = env.patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.4 }));
    this.weapons = Object.fromEntries(WEAPON_MODELS.map((name) => {
      const parts = [];
      model.getObjectByName(name).traverse((o) => {
        if (!o.isMesh) return;
        const n = o.geometry.attributes.position.count, out = unpacked(o.geometry, o.matrixWorld), c = o.material.color;
        out.setIndex([...o.geometry.index.array]);
        out.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3));
        parts.push(out);
      });
      const mesh = new THREE.InstancedMesh(mergeGeometries(parts), this.metal, 48);
      Object.assign(mesh, { count: 0, frustumCulled: false, castShadow: true });
      this.group.add(mesh);
      return [name, mesh];
    }));
    this.frustum = new THREE.Frustum();
    this.sphere = new THREE.Sphere(new THREE.Vector3(), 1.3);
    this.m = new THREE.Matrix4();
  }

  add(person) { this.people.add(person); return person; }
  remove(person) { this.people.delete(person); }

  /** `alpha`: how far the picture is between the last two steps of the game. */
  update(camera, alpha = 1) {
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const set of Object.values(this.kinds)) for (const m of set) m.count = 0;
    for (const m of Object.values(this.weapons)) m.count = 0;
    let row = 0;
    for (const p of this.people) {
      if (p.hidden || row >= CAPACITY) continue;
      if (p.was) { if (p.was.distanceToSquared(p.position) < 1) p.shown.lerpVectors(p.was, p.position, alpha); else p.shown.copy(p.position); } else p.shown.copy(p.position);
      const d = p.position.distanceTo(camera.position);
      this.sphere.center.copy(p.position).y += 0.9;
      if (d > MAX || (d > 14 && !this.frustum.intersectsSphere(this.sphere))) continue;
      const bones = p.solve(), at = row * WIDTH * 4;
      bones.forEach((b, i) => { const e = b.elements; for (let r = 0; r < 3; r++) { const o = at + (i * 3 + r) * 4; this.data[o] = e[r]; this.data[o + 1] = e[4 + r]; this.data[o + 2] = e[8 + r]; this.data[o + 3] = e[12 + r]; } });
      this.data.set(p.colors, at + BONES.length * 12);
      const mesh = this.kinds[p.kind][d > LOW_FROM ? 1 : 0];
      mesh.rows.array[mesh.count++] = row++;
      const gun = this.weapons[p.weapon];
      if (gun && gun.count < 48 && d < 90) gun.setMatrixAt(gun.count++, p.gunMatrix());
    }
    for (const set of Object.values(this.kinds)) for (const m of set) m.rows.needsUpdate = true;
    for (const m of Object.values(this.weapons)) m.instanceMatrix.needsUpdate = true;
    this.texture.needsUpdate = true;
  }

  dispose() {
    for (const set of Object.values(this.kinds)) for (const m of set) { m.geometry.dispose(); m.dispose(); }
    for (const m of Object.values(this.weapons)) { m.geometry.dispose(); m.dispose(); }
    for (const x of [this.texture, this.material, this.depth, this.metal]) x.dispose();
  }
}

const SKINS = [[0.42, 0.235, 0.145], [0.34, 0.18, 0.105], [0.5, 0.3, 0.195], [0.27, 0.14, 0.085]];
const CLOTHS = [[0.5, 0.48, 0.44], [0.045, 0.07, 0.17], [0.27, 0.035, 0.035], [0.09, 0.13, 0.08], [0.3, 0.2, 0.09], [0.03, 0.03, 0.035], [0.16, 0.24, 0.33], [0.4, 0.16, 0.05], [0.19, 0.07, 0.15], [0.38, 0.33, 0.12]];
const TROUSERS = [[0.045, 0.06, 0.11], [0.035, 0.033, 0.032], [0.17, 0.14, 0.095], [0.1, 0.1, 0.105], [0.075, 0.06, 0.045]];
const any = (list, r) => list[Math.floor(r() * list.length)];

/** Clothes as 24 numbers: a colour and a weave for each slot. */
export function dress(kind, r = Math.random, given = {}) {
  const weave = r() < 0.6 ? 0 : r() < 0.5 ? 1 : 2, old = kind === 'topi';
  const look = {
    Skin: [...any(SKINS, r), 0], Hair: old ? [0.2, 0.19, 0.18, 0] : [0.012, 0.01, 0.009, 0], Shirt: [...any(CLOTHS, r), weave], Trousers: [...any(TROUSERS, r), 0],
    Shoes: [...(r() < 0.6 ? [0.02, 0.018, 0.016] : [0.3, 0.29, 0.27]), 0], Trim: old ? [0.42, 0.09, 0.06, 3] : [...any(CLOTHS, r), kind === 'woman' ? 3 : 0],
  };
  if (kind === 'police') Object.assign(look, { Shirt: [0.075, 0.12, 0.23, 0], Trousers: [0.03, 0.045, 0.1, 0], Trim: [0.5, 0.36, 0.08, 0], Shoes: [0.012, 0.012, 0.012, 0] });
  Object.assign(look, given);
  return Float32Array.from(SLOTS.flatMap((s) => look[s]));
}

// Joint angles: [hips x, hips y, chest x, chest y, head x, head y, armL x z, foreL, armR x z, foreR, thighL x z, shinL, thighR x z, shinR]
const HX = 0, HY = 1, CX = 2, CY = 3, NX = 4, NY = 5, LA = 6, LZ = 7, LF = 8, RA = 9, RZ = 10, RF = 11, LT = 12, LTZ = 13, LS = 14, RT = 15, RTZ = 16, RS = 17;
const TMP = Array.from({ length: 4 }, () => new THREE.Matrix4()), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
const HAND = new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(-0.185, 0.805, 0.012);

/** The pose of one person: what they do decides the target angles, which the joints follow softly. */
export class Person {
  constructor(kind, { colors, scale = 1 } = {}) {
    Object.assign(this, { kind, scale, colors: colors ?? dress(kind), yaw: 0, speed: 0, phase: Math.random() * 6, weapon: null, aiming: false, pitch: 0, crouch: 0, air: 0, down: 0, fallen: false, back: true, punch: 0, recoil: 0, hurt: 0, act: null, hidden: false, swingSide: 1, land: 0 });
    this.position = new THREE.Vector3();
    this.shown = new THREE.Vector3(); // where it is drawn
    this.was = null; // a step ago; the player's own body is placed for every frame instead
    this.angles = new Float32Array(18);
    this.target = new Float32Array(18);
    this.lift = 0;
    this.bones = BONES.map(() => new THREE.Matrix4());
    this.time = Math.random() * 9;
  }

  /** Moves the joints on by dt. `speed` is along the body, metres per second; `strafe` to the left. */
  animate(dt) {
    const t = this.target.fill(0), v = Math.abs(this.speed), run = Math.min(1, Math.max(0, (v - 2.2) / 2.2)), go = Math.min(1, v / 0.9);
    this.time += dt;
    // Longer steps when faster; the feet cover the ground they pass.
    this.phase += dt * Math.sign(this.speed || 1) * (v > 0.05 ? (Math.PI * v) / (0.66 + 0.2 * v) : 0);
    const s = Math.sin(this.phase), c = Math.cos(this.phase), stride = (0.42 + 0.34 * run) * go;
    t[LT] = -s * stride - 0.12 * run; t[RT] = s * stride - 0.12 * run;
    t[LS] = go * (0.12 + (0.55 + 0.85 * run) * Math.max(0, c) ** 1.4); t[RS] = go * (0.12 + (0.55 + 0.85 * run) * Math.max(0, -c) ** 1.4);
    t[LA] = s * stride * 0.85; t[RA] = -s * stride * 0.85; t[LZ] = 0.09; t[RZ] = -0.09;
    t[LF] = -0.18 - 1.25 * run; t[RF] = t[LF];
    t[CX] = 0.03 + 0.17 * run; t[CY] = s * 0.1 * go; t[HY] = -s * 0.07 * go; t[NX] = -t[CX] * 0.7;
    let drop = go * (0.016 + 0.035 * run) * (1 - Math.cos(this.phase * 2)) * 0.5;
    if (go < 0.2) { const breath = Math.sin(this.time * 1.7); t[CX] += breath * 0.012; t[NY] = Math.sin(this.time * 0.37) * 0.35; t[LTZ] = 0.05; t[RTZ] = -0.05; }

    const bend = Math.min(1, this.crouch + this.land); // knees give after a jump
    this.land *= Math.exp(-7 * dt);
    if (bend > 0.01) { const k = bend; t[LT] -= 0.95 * k; t[RT] -= 0.55 * k; t[LS] += 1.45 * k; t[RS] += 1.35 * k; t[CX] += 0.28 * k; t[NX] -= 0.25 * k; drop += 0.33 * k; }
    if (this.air > 0.12) { t[LT] = -0.7; t[RT] = -0.15; t[LS] = 0.9; t[RS] = 0.6; t[LA] = -0.5; t[RA] = -0.4; t[LZ] = 0.55; t[RZ] = -0.55; }
    if (this.weapon) {
      const long = this.weapon !== 'pistol';
      if (this.aiming) {
        const up = this.pitch;
        t[CY] = long ? -0.32 : -0.1; t[NY] = -t[CY]; t[CX] = 0.05; t[NX] = -up * 0.6;
        t[RA] = -1.52 - up; t[RZ] = 0.06 - t[CY] * 0; t[RF] = long ? -0.12 : -0.03;
        t[LA] = -1.4 - up; t[LZ] = long ? -0.52 : -0.62; t[LF] = long ? -0.42 : -0.2;
        t[RA] += -this.recoil * 0.22; t[LA] += -this.recoil * 0.16;
      } else if (long) { t[RA] = -0.35 + t[RA] * 0.2; t[RF] = -1.0; t[RZ] = 0.1; t[LA] = -0.75; t[LZ] = -0.45; t[LF] = -0.95; }
      else { t[RF] = -0.25 - run; }
    }
    if (this.punch > 0) {
      const k = Math.sin(Math.min(1, this.punch) * Math.PI), left = this.punchSide;
      t[CY] = (left ? -0.6 : 0.6) * k; t[NY] = -t[CY] * 0.8; t[left ? LA : RA] = -0.9 - 0.7 * k; t[left ? LF : RF] = -1.9 + 1.85 * k; t[left ? RA : LA] = -0.9; t[left ? RF : LF] = -2; t[CX] = 0.12;
    } else if (this.guard && !this.weapon) { t[LA] = t[RA] = -0.75; t[LF] = t[RF] = -1.95; t[LZ] = -0.15; t[RZ] = 0.15; t[CX] = 0.1; }
    if (this.act === 'ride') { t[LT] = -1.25; t[RT] = -1.25; t[LTZ] = 0.32; t[RTZ] = -0.32; t[LS] = 1.35; t[RS] = 1.35; t[LA] = t[RA] = -1.05; t[LF] = t[RF] = -0.45; t[CX] = 0.22; t[NX] = -0.1; drop = 0.12; }
    if (this.act === 'swing') { t[RT] = -0.9; t[RTZ] = -1.15 * this.swingSide; t[LTZ] = 0.1; t[RS] = 0.7; t[LA] = t[RA] = -0.9; t[CX] = 0.3; }
    if (this.act === 'phone') { t[RA] = -0.75; t[RF] = -2.2; t[RZ] = -0.35; t[NX] = 0.12; }
    if (this.act === 'talk') { t[RA] = -0.45 + 0.2 * Math.sin(this.time * 3.1); t[RF] = -1.1 + 0.3 * Math.sin(this.time * 2.3); t[NX] = 0.06 * Math.sin(this.time * 4); }
    if (this.act === 'handsup') { t[LA] = t[RA] = -2.6; t[LZ] = 0.35; t[RZ] = -0.35; t[LF] = t[RF] = -0.5; }
    if (this.act === 'cower') { t[LA] = t[RA] = -2.3; t[LF] = t[RF] = -1.9; t[LT] = t[RT] = -1.7; t[LS] = t[RS] = 2.3; t[CX] = 0.75; t[NX] = 0.4; drop = 0.46; }
    if (this.hurt > 0) { t[CX] -= 0.4 * this.hurt; t[NX] += 0.3 * this.hurt; }
    if (this.fallen) { t.fill(0); t[LA] = -0.4; t[LZ] = 1.0; t[RA] = 0.3; t[RZ] = -0.7; t[LF] = -0.6; t[RF] = -0.9; t[LT] = -0.15; t[LTZ] = 0.2; t[RT] = -0.5; t[RS] = 0.8; t[NY] = 0.7; drop = 0; }

    const k = 1 - Math.exp(-(this.punch > 0 ? 26 : this.fallen ? 7 : 15) * dt);
    for (let i = 0; i < 18; i++) this.angles[i] += (t[i] - this.angles[i]) * k;
    this.lift += (-drop - this.lift) * k;
    this.down = this.fallen ? Math.min(1, this.down + dt * (1.2 + this.down * 5)) : Math.max(0, this.down - dt * 1.6);
    this.recoil *= Math.exp(-14 * dt);
    this.hurt *= Math.exp(-6 * dt);
    this.punch = Math.max(0, this.punch - dt / 0.38);
  }

  /** Bone matrices in world space. */
  solve() {
    const a = this.angles, [root, turn, to, from] = TMP, lie = this.down * (this.back ? -1.53 : 1.5);
    root.compose(this.shown, Q.setFromEuler(E.set(0, this.yaw, 0)), V.setScalar(this.scale));
    turn.makeRotationX(lie).setPosition(0, this.lift + this.down * 0.13, 0);
    root.multiply(turn);
    const rot = [[a[HX], a[HY], 0], [a[CX], a[CY], 0], [a[NX], a[NY], 0], [a[LA], 0, a[LZ]], [a[LF], 0, 0], [a[RA], 0, a[RZ]], [a[RF], 0, 0], [a[LT], 0, a[LTZ]], [a[LS], 0, 0], [a[RT], 0, a[RTZ]], [a[RS], 0, 0]];
    for (let i = 0; i < BONES.length; i++) {
      const j = JOINTS[i], m = this.bones[i];
      to.compose(V.set(...j), Q.setFromEuler(E.set(rot[i][0], rot[i][1], rot[i][2], 'ZYX')), ONE);
      m.multiplyMatrices(PARENT[i] < 0 ? root : this.bones[PARENT[i]], to).multiply(from.makeTranslation(-j[0], -j[1], -j[2]));
    }
    return this.bones;
  }

  gunMatrix() { return (this.gun ??= new THREE.Matrix4()).multiplyMatrices(this.bones[6], HAND); }
}
