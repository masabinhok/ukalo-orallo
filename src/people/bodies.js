import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadModel } from '../core/models.js';

export const BONES = ['Hips', 'Chest', 'Head', 'ArmL', 'ForeL', 'ArmR', 'ForeR', 'ThighL', 'ShinL', 'ThighR', 'ShinR', 'FootL', 'FootR'];
export const PARENT = [-1, 0, 1, 1, 3, 1, 5, 0, 7, 0, 9, 8, 10];
// Pivots of the standing body; they match scripts/blender/people.py.
const JOINTS = [[0, 0.93, 0], [0, 1.0, 0], [0, 1.46, -0.01], [0.185, 1.41, 0], [0.185, 1.14, 0], [-0.185, 1.41, 0], [-0.185, 1.14, 0], [0.092, 0.9, 0], [0.092, 0.49, 0], [-0.092, 0.9, 0], [-0.092, 0.49, 0], [0.092, 0.09, 0], [-0.092, 0.09, 0]];
const THIGH = 0.41, SHIN = 0.4;
const SLOTS = ['Skin', 'Hair', 'Shirt', 'Trousers', 'Shoes', 'Trim', 'Eye', 'Lip'];
export const KINDS = ['man', 'topi', 'woman', 'police', 'jacket', 'sari', 'puffer', 'cow', 'dog'];
export const WEAPON_MODELS = ['pistol', 'shotgun', 'rifle'];
const WIDTH = BONES.length * 3 + SLOTS.length, CAPACITY = 128;
const MAX = 260;

const SKIN = /* glsl */`
  attribute vec3 aBone; attribute float aSlot; attribute float aRow;
  uniform highp sampler2D uPeople;
  varying vec4 vCloth; varying vec3 vRest; flat varying float vSlot;
  mat4x3 oneBone( float bone ) {
    int b = int( bone + 0.5 ) * 3, r = int( aRow + 0.5 );
    vec4 x = texelFetch( uPeople, ivec2( b, r ), 0 ), y = texelFetch( uPeople, ivec2( b + 1, r ), 0 ), z = texelFetch( uPeople, ivec2( b + 2, r ), 0 );
    return mat4x3( vec3( x.x, y.x, z.x ), vec3( x.y, y.y, z.y ), vec3( x.z, y.z, z.z ), vec3( x.w, y.w, z.w ) );
  }
  // Close to a joint the skin follows both bones.
  mat4x3 personBone() {
    mat4x3 a = oneBone( aBone.x );
    if ( aBone.z < 0.004 ) return a;
    mat4x3 b = oneBone( aBone.y );
    return a * ( 1.0 - aBone.z ) + b * aBone.z;
  }
`;

const ramp = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The second bone of a point, and how much it follows it. Two parts that meet at a joint get the same answer. */
function second(bone, x, y, kind) {
  if (kind === 'cow' || kind === 'dog') {
    const k = kind === 'cow' ? 1 : 0.42, knee = [0, 0, 0, 0, 0.45, 0, 0.45, 0, 0.475, 0, 0.475][bone] * k, hip = 0.9 * k;
    if (bone === 3 || bone === 5 || bone === 7 || bone === 9) return y > hip - 0.18 * k ? [0, ramp(hip - 0.18 * k, hip + 0.1 * k, y) * 0.9] : [bone + 1, ramp(knee + 0.07 * k, knee - 0.07 * k, y)];
    if (bone === 4 || bone === 6 || bone === 8 || bone === 10) return [bone - 1, ramp(knee - 0.07 * k, knee + 0.07 * k, y)];
    return [bone, 0];
  }
  const side = x > 0 ? 0 : 2;
  switch (bone) {
    case 0: return y > 0.93 ? [1, ramp(0.92, 1.08, y)] : [7 + side, 0.62 * ramp(0.88, 0.55, y) * ramp(0.0, 0.06, Math.abs(x))]; // long clothes go with the legs
    case 1: return y < 1.09 ? [0, ramp(1.08, 0.92, y)] : [2, ramp(1.43, 1.49, y)];
    case 2: return [1, ramp(1.49, 1.43, y)];
    case 3: case 5: { const across = 0.2 - Math.abs(x); return y > 1.22 ? [1, Math.max(ramp(0.03, 0.11, across) * ramp(1.27, 1.35, y), 0.45 * ramp(1.3, 1.44, y))] : [bone + 1, ramp(1.2, 1.08, y)]; }
    case 4: case 6: return [bone - 1, ramp(1.08, 1.2, y)];
    case 7: case 9: return y > 0.7 ? [0, ramp(0.8, 0.98, y)] : [bone + 1, ramp(0.56, 0.42, y)];
    case 8: case 10: return y > 0.3 ? [bone - 1, ramp(0.42, 0.56, y)] : [bone === 8 ? 11 : 12, ramp(0.11, 0.06, y) * 0.5];
    default: return [bone, 0];
  }
}
const skinned = (shader, texture) => {
  shader.uniforms.uPeople = { value: texture };
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${SKIN}`)
    .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize( mat3( personBone() ) * normal );')
    .replace('#include <begin_vertex>', `vec3 transformed = personBone() * vec4( position, 1.0 );
      vCloth = texelFetch( uPeople, ivec2( ${BONES.length * 3} + int( aSlot + 0.5 ), int( aRow + 0.5 ) ), 0 ); vRest = position; vSlot = aSlot;`);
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
    const p = out.attributes.position, bones = new Float32Array(n * 3), kind = prefix.split('_')[0];
    for (let i = 0; i < n; i++) bones.set([bone, ...second(bone, p.getX(i), p.getY(i), kind)], i * 3);
    out.setAttribute('aBone', new THREE.BufferAttribute(bones, 3));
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
    this.near = 18; // metres to which the full bodies are drawn
    this.group = new THREE.Group();
    this.data = new Float32Array(WIDTH * CAPACITY * 4);
    this.texture = new THREE.DataTexture(this.data, WIDTH, CAPACITY, THREE.RGBAFormat, THREE.FloatType);
    this.material = env.patch(new THREE.MeshStandardMaterial({ roughness: 0.88 }), {
      key: 'people', matt: true,
      extend: (shader) => {
        skinned(shader, this.texture);
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\nvarying vec4 vCloth; varying vec3 vRest; flat varying float vSlot; float personRough;')
          .replace('#include <color_fragment>', `
            // The fourth number is the weave: 0 plain, 1 stripes, 2 checks, 3 a woven cap or border.
            float weave = floor( vCloth.a + 0.5 ), shade = 1.0;
            if ( weave > 3.5 ) { vec3 q = vRest * vec3( 5.0, 5.0, 4.0 ) + vCloth.a * 37.0; float f = sin( q.x + 1.7 * sin( q.z ) ) + sin( q.y * 1.3 + 1.9 * sin( q.x * 0.8 ) ) + sin( q.z * 1.1 + 1.3 * sin( q.y ) ); vec3 pale = weave > 4.5 ? vec3( 0.52, 0.48, 0.42 ) : vCloth.rgb * 1.7 + 0.06; vec3 fur = mix( vCloth.rgb, pale, weave > 4.5 ? smoothstep( 0.35, 0.5, f ) : 0.45 * smoothstep( 1.0, 0.6, vRest.y ) ); diffuseColor.rgb = fur * ( 0.95 + 0.04 * f ); }
            else if ( weave > 2.5 ) shade = 0.6 + 0.8 * step( 0.5, fract( ( vRest.x + vRest.y ) * 34.0 ) * step( 0.3, fract( ( vRest.x - vRest.y ) * 34.0 ) ) );
            else if ( weave > 1.5 ) shade = 0.62 + 0.3 * step( 0.5, fract( vRest.x * 13.0 ) ) + 0.3 * step( 0.5, fract( vRest.y * 13.0 ) );
            else if ( weave > 0.5 ) shade = 0.6 + 0.6 * step( 0.5, fract( vRest.y * 15.0 ) );
            if ( weave < 3.5 ) diffuseColor.rgb = vCloth.rgb * mix( 1.0, shade, smoothstep( 40.0, 12.0, length( vViewPosition ) ) );
            personRough = 0.88;
            float slot = floor( vSlot + 0.5 ), close = smoothstep( 26.0, 9.0, length( vViewPosition ) );
            if ( weave < 3.5 && close > 0.0 ) {
              if ( slot < 0.5 && vRest.y > 1.46 ) {
                // Faces: warm cheeks and nose, a darker beard line and brows, shade under the chin.
                float front = smoothstep( 0.03, 0.08, vRest.z );
                float warm = exp( - pow( ( abs( vRest.x ) - 0.036 ) / 0.02, 2.0 ) - pow( ( vRest.y - 1.572 ) / 0.02, 2.0 ) ) + 0.8 * exp( - pow( vRest.x / 0.014, 2.0 ) - pow( ( vRest.y - 1.578 ) / 0.014, 2.0 ) );
                float jaw = smoothstep( 1.558, 1.53, vRest.y ) * smoothstep( 1.47, 1.50, vRest.y );
                float socket = exp( - pow( ( abs( vRest.x ) - 0.031 ) / 0.019, 2.0 ) - pow( ( vRest.y - 1.614 ) / 0.013, 2.0 ) ) * front;
                diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 1.16, 0.90, 0.86 ), warm * front * close * 0.8 ) * ( 1.0 - 0.15 * jaw * front * close ) * ( 1.0 - 0.22 * socket * close );
                diffuseColor.rgb *= 1.0 - 0.30 * smoothstep( 1.49, 1.465, vRest.y ) * close;
              }
              if ( slot < 0.5 ) personRough = 0.56; // skin has a soft sheen
              else if ( slot > 0.5 && slot < 1.5 ) { personRough = 0.42; diffuseColor.rgb *= 0.8 + 0.7 * fract( sin( floor( atan( vRest.x, vRest.z ) * 70.0 ) * 91.7 ) * 437.5 ); if ( vRest.z > 0.066 && vRest.y > 1.598 && vRest.y < 1.6225 ) { diffuseColor.rgb = vec3( 0.022, 0.013, 0.009 ); personRough = 0.12; } }
              else if ( slot > 3.5 && slot < 4.5 ) personRough = 0.5;
              else if ( slot > 5.5 && slot < 6.5 && vRest.y > 1.5 ) personRough = 0.12;
              else if ( slot > 1.5 && slot < 5.5 ) {
                // Cloth: a fine thread, seams a little darker, dust at the hems.
                float thread = 0.5 + 0.5 * sin( vRest.x * 900.0 ) * sin( vRest.y * 900.0 );
                diffuseColor.rgb *= 1.0 - 0.05 * thread * smoothstep( 3.0, 1.2, length( vViewPosition ) );
                if ( slot > 2.5 && slot < 3.5 ) diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 1.35 + 0.012, 0.7 * exp( - pow( ( vRest.y - 0.55 ) / 0.16, 2.0 ) ) * smoothstep( 0.0, 0.05, vRest.z ) );
                diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.22, 0.18, 0.13 ), 0.25 * smoothstep( 0.22, 0.05, vRest.y ) );
              }
            }`)
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = personRough;')
          // Folds in the cloth, strongest where a joint bends; drawn as a slope of the surface.
          .replace('#include <normal_fragment_maps>', `
            if ( vSlot > 1.5 && vSlot < 3.5 || vSlot > 4.5 && vSlot < 5.5 ) {
              float near = smoothstep( 22.0, 6.0, length( vViewPosition ) );
              if ( near > 0.0 && vCloth.a < 3.5 ) {
                vec3 q = vRest * vec3( 13.0, 21.0, 13.0 );
                float bend = 0.35 + 0.9 * ( exp( - pow( ( vRest.y - 0.49 ) / 0.12, 2.0 ) ) + exp( - pow( ( vRest.y - 0.14 ) / 0.09, 2.0 ) ) + exp( - pow( ( vRest.y - 1.0 ) / 0.10, 2.0 ) ) + 0.7 * exp( - pow( ( vRest.y - 1.16 ) / 0.08, 2.0 ) ) );
                float w = sin( q.x * 0.9 + 2.1 * sin( q.y * 0.35 + q.z * 0.6 ) ), h = sin( q.y + 1.7 * w + 1.3 * sin( q.z ) ) + 0.5 * sin( q.y * 2.3 - 2.0 * w + q.x );
                h *= 0.011 * bend * near;
                vec3 sx = dFdx( - vViewPosition ), sy = dFdy( - vViewPosition ), r1 = cross( sy, normal ), r2 = cross( normal, sx );
                float det = dot( sx, r1 );
                normal = normalize( abs( det ) * normal - sign( det ) * ( dFdx( h ) * r1 + dFdy( h ) * r2 ) );
              }
            }`);
      },
    });
    this.depth = new THREE.MeshDepthMaterial();
    this.depth.onBeforeCompile = (shader) => skinned(shader, this.texture);
    this.depth.customProgramCacheKey = () => 'people-depth';

    // Close bodies throw the shadow of their light version; this material draws nothing itself.
    this.unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    const make = (prefix, shadow, material = this.material) => {
      const mesh = new THREE.InstancedMesh(bodyGeometry(model, prefix), material, CAPACITY), id = new THREE.Matrix4();
      for (let i = 0; i < CAPACITY; i++) mesh.setMatrixAt(i, id);
      mesh.rows = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY), 1).setUsage(THREE.DynamicDrawUsage);
      mesh.geometry.setAttribute('aRow', mesh.rows);
      Object.assign(mesh, { count: 0, frustumCulled: false, castShadow: shadow, receiveShadow: true, customDepthMaterial: this.depth });
      this.group.add(mesh);
      return mesh;
    };
    this.kinds = Object.fromEntries(KINDS.map((k) => [k, [make(k, false), make(`${k}__low`, false), make(`${k}__low`, true, this.unseen)]]));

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
    this.sphere = new THREE.Sphere(new THREE.Vector3(), 1.6);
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
      const [full, low, shade] = this.kinds[p.kind], mesh = d > this.near ? low : full;
      mesh.rows.array[mesh.count++] = row;
      if (d < 18) shade.rows.array[shade.count++] = row;
      row++;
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
    for (const x of [this.texture, this.material, this.unseen, this.depth, this.metal]) x.dispose();
  }
}

const SKINS = [[0.42, 0.235, 0.145], [0.34, 0.18, 0.105], [0.5, 0.3, 0.195], [0.27, 0.14, 0.085]];
const CLOTHS = [[0.5, 0.48, 0.44], [0.045, 0.07, 0.17], [0.27, 0.035, 0.035], [0.09, 0.13, 0.08], [0.3, 0.2, 0.09], [0.03, 0.03, 0.035], [0.16, 0.24, 0.33], [0.4, 0.16, 0.05], [0.19, 0.07, 0.15], [0.38, 0.33, 0.12]];
const TROUSERS = [[0.045, 0.06, 0.11], [0.035, 0.033, 0.032], [0.17, 0.14, 0.095], [0.1, 0.1, 0.105], [0.075, 0.06, 0.045]];
const SARIS = [[0.4, 0.03, 0.05], [0.05, 0.2, 0.12], [0.45, 0.2, 0.02], [0.24, 0.03, 0.2], [0.04, 0.12, 0.3], [0.5, 0.33, 0.06]], PUFFERS = [[0.03, 0.035, 0.05], [0.35, 0.05, 0.02], [0.04, 0.1, 0.24], [0.42, 0.24, 0.02], [0.05, 0.13, 0.08], [0.12, 0.12, 0.13]];
const FURS = { cow: [[[0.5, 0.47, 0.42], 0], [[0.24, 0.12, 0.055], 0], [[0.025, 0.022, 0.02], 1], [[0.33, 0.17, 0.08], 1], [[0.2, 0.19, 0.18], 0]], dog: [[[0.36, 0.21, 0.09], 0], [[0.03, 0.026, 0.024], 1], [[0.42, 0.34, 0.24], 0], [[0.2, 0.11, 0.055], 1]] };
const any = (list, r) => list[Math.floor(r() * list.length)];

/** Clothes as 24 numbers: a colour and a weave for each slot. */
export function dress(kind, r = Math.random, given = {}) {
  const weave = r() < 0.6 ? 0 : r() < 0.5 ? 1 : 2, old = kind === 'topi', skin = any(SKINS, r);
  const look = {
    Skin: [...skin, 0], Eye: [0.55, 0.52, 0.47, 0], Lip: [skin[0] * 0.8, skin[1] * 0.5, skin[2] * 0.55, 0], Hair: old ? [0.2, 0.19, 0.18, 0] : [0.012, 0.01, 0.009, 0], Shirt: [...any(CLOTHS, r), weave], Trousers: [...any(TROUSERS, r), 0],
    Shoes: [...(r() < 0.6 ? [0.02, 0.018, 0.016] : [0.3, 0.29, 0.27]), 0], Trim: old ? [0.42, 0.09, 0.06, 3] : [...any(CLOTHS, r), kind === 'woman' ? 3 : 0],
  };
  if (kind === 'sari') { const c = any(SARIS, r); Object.assign(look, { Trousers: [...c, 0], Trim: [...any(SARIS, r), 3], Shirt: [...any(SARIS, r).map((v) => v * 0.7), 0] }); }
  if (kind === 'man') look.Trim = [0.3, 0.29, 0.26, 0];
  if (kind === 'puffer') { look.Trim = [...any(PUFFERS, r), 0]; look.Eye = [0.55, 0.52, 0.47, 0]; }
  if (kind === 'cow' || kind === 'dog') {
    const [fur, spots] = any(FURS[kind], r);
    Object.assign(look, { Skin: [...fur, (spots ? 5 : 4) + r() * 0.4], Hair: [0.015, 0.013, 0.012, 0], Shoes: [0.09, 0.08, 0.07, 0], Lip: [0.2, 0.12, 0.1, 0], Shirt: [...fur.map((v) => v * 0.8 + 0.1), 0] });
  }
  if (kind === 'police') Object.assign(look, { Shirt: [0.075, 0.12, 0.23, 0], Trousers: [0.03, 0.045, 0.1, 0], Trim: [0.5, 0.36, 0.08, 0], Shoes: [0.012, 0.012, 0.012, 0] });
  Object.assign(look, given);
  return Float32Array.from(SLOTS.flatMap((s) => look[s]));
}

// Joint angles: [hips x, hips y, chest x, chest y, head x, head y, armL x z, foreL, armR x z, foreR, thighL x z, shinL, thighR x z, shinR]
const HX = 0, HY = 1, CX = 2, CY = 3, NX = 4, NY = 5, LA = 6, LZ = 7, LF = 8, RA = 9, RZ = 10, RF = 11, LT = 12, LTZ = 13, LS = 14, RT = 15, RTZ = 16, RS = 17, LX = 18, RX = 19, HZ = 20, COUNT = 21; // LX, RX: feet; HZ: hips sideways
const TMP = Array.from({ length: 4 }, () => new THREE.Matrix4()), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
const [P1, P2, P3, P4, P5, P6, P7, P8, P9] = Array.from({ length: 9 }, () => new THREE.Vector3());
const HAND = new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(-0.185, 0.805, 0.012);

/** Where a leg is in its step: from 1 in front to -1 behind, evenly while it carries, then swinging forward. `stand` is half the time on the ground, as a phase. */
function swing(p, stand) {
  const d = Math.atan2(-Math.sin(p), -Math.cos(p)); // 0 in the middle of the stance
  if (Math.abs(d) < stand) return -d / stand;
  const rest = 2 * (Math.PI - stand), u = (d > 0 ? d - stand : d + 2 * Math.PI - stand) / rest, m = Math.max(-2.2, -rest / stand);
  return -(2 * u ** 3 - 3 * u ** 2 + 1) + (u ** 3 - 2 * u ** 2 + u) * m + (3 * u ** 2 - 2 * u ** 3) + (u ** 3 - u ** 2) * m;
}

/** Bone matrices in world space from the turn of every joint. `lie`: how far the whole body has tipped over. */
export function solveBones(p, joints, parents, rot, lie = 0) {
  const [root, turn, to, from] = TMP;
  root.compose(p.shown, Q.setFromEuler(E.set(0, p.yaw, 0)), V.setScalar(p.scale));
  root.multiply(turn.makeRotationX(lie).setPosition(0, p.lift + p.down * 0.13, 0));
  joints.forEach((j, i) => {
    to.compose(V.set(...j), Q.setFromEuler(E.set(rot[i][0], rot[i][1], rot[i][2], 'ZYX')), ONE);
    p.bones[i].multiplyMatrices(parents[i] < 0 ? root : p.bones[parents[i]], to).multiply(from.makeTranslation(-j[0], -j[1], -j[2]));
  });
  return p.bones;
}

/** The pose of one person: what they do decides the target angles, which the joints follow softly. */
export class Person {
  constructor(kind, { colors, scale = 1 } = {}) {
    Object.assign(this, { kind, scale, colors: colors ?? dress(kind), yaw: 0, speed: 0, phase: Math.random() * 6, weapon: null, aiming: false, pitch: 0, crouch: 0, air: 0, down: 0, fallen: false, back: true, punch: 0, recoil: 0, hurt: 0, act: null, hidden: false, swingSide: 1, land: 0 });
    this.position = new THREE.Vector3();
    this.shown = new THREE.Vector3(); // where it is drawn
    this.was = null; // a step ago; the player's own body is placed for every frame instead
    this.angles = new Float32Array(COUNT);
    this.target = new Float32Array(COUNT);
    this.lift = 0;
    this.grip = 0; // how far the left hand has gone to the weapon
    this.bones = BONES.map(() => new THREE.Matrix4());
    this.time = Math.random() * 9;
  }

  /** Moves the joints on by dt. `speed` is along the body, metres per second; `strafe` to the left. */
  animate(dt) {
    const t = this.target.fill(0), v = Math.abs(this.speed), run = Math.min(1, Math.max(0, (v - 2.2) / 2.2)), go = Math.min(1, v / 0.9);
    this.time += dt;
    // Longer steps when faster. A foot is on the ground for just as long as the leg can follow it.
    const step = 0.46 + 0.2 * v, travel = Math.min(step, 0.94), stride = Math.asin(travel / 2 / (THIGH + SHIN)) * Math.min(1, v / 0.25), stand = (Math.PI / 2) * (travel / step);
    this.phase += dt * Math.sign(this.speed || 1) * (v > 0.05 ? (Math.PI * v) / step : 0);
    const s = Math.sin(this.phase), c = Math.cos(this.phase);
    const leg = (p, thigh, shin) => { t[thigh] = -swing(p, stand) * stride - 0.04 * go - 0.1 * run; t[shin] = go * (0.08 + (0.8 + 0.75 * run) * Math.max(0, Math.cos(p - 0.35)) ** 1.6 + 0.16 * run * Math.max(0, -Math.cos(p + 0.45)) ** 2); };
    leg(this.phase, LT, LS); leg(this.phase + Math.PI, RT, RS);
    t[LA] = s * stride * 0.85; t[RA] = -s * stride * 0.85; t[LZ] = 0.09; t[RZ] = -0.09;
    t[LF] = -0.18 - 1.25 * run; t[RF] = t[LF];
    t[CX] = 0.03 + 0.17 * run; t[CY] = s * 0.1 * go; t[HY] = -s * (0.09 + 0.05 * run) * go; t[HZ] = c * 0.045 * go; t[NX] = -t[CX] * 0.7;
    let drop = 0;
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
        t[RA] = (long ? -1.22 : -1.52) - up; t[RZ] = 0.06; t[RF] = long ? -0.36 : -0.03;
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
    const legs = v > 0.6 && !this.fallen ? 1 - Math.exp(-45 * dt) : k; // steps must not lag behind
    for (let i = 0; i < COUNT; i++) this.angles[i] += (t[i] - this.angles[i]) * (i >= LT && i <= RS ? legs : k);
    const g = this.angles, planted = !this.fallen && this.air < 0.12 && this.act !== 'ride' && this.act !== 'swing';
    if (planted) {
      // Soles stay level while they carry; the heel lands first and the toes push off last.
      const foot = (p) => { const sn = Math.sin(p); return go * (-0.3 * Math.max(0, sn) ** 5 * (1 - run * 0.7) + (0.5 + 0.25 * run) * Math.max(0, -sn) ** 4 + 0.3 * Math.max(0, Math.cos(p))); };
      const fl = foot(this.phase), fr = foot(this.phase + Math.PI);
      // The hips are as high as the longer leg reaches, down to heel or toes, so that one foot is always on the ground.
      const reach = (th, sh, f) => THIGH * Math.cos(g[th]) + SHIN * Math.cos(g[th] + g[sh]) + 0.12 * Math.max(0, Math.sin(f)) + 0.06 * Math.max(0, -Math.sin(f));
      const l = reach(LT, LS, fl), r = reach(RT, RS, fr);
      let high = Math.max(l, r) - THIGH - SHIN;
      if (run > 0) { // when running, both feet are in the air between two steps
        const far = Math.abs(Math.atan2(Math.sin(this.phase * 2), Math.cos(this.phase * 2))) / 2, air = Math.PI / 2 - stand; // from the middle of the flight
        if (far < air) high += 0.055 * run * (1 - (far / air) ** 2);
      }
      this.lift += (high - this.lift) * (1 - Math.exp(-60 * dt));
      g[LX] = fl - g[LT] - g[LS]; g[RX] = fr - g[RT] - g[RS];
      if (this.act === 'cower') g[LX] = g[RX] = 0.5;
    } else { this.lift += (-drop - this.lift) * k; g[LX] += (0.25 - g[LX]) * k; g[RX] += (0.25 - g[RX]) * k; }
    this.down = this.fallen ? Math.min(1, this.down + dt * (1.2 + this.down * 5)) : Math.max(0, this.down - dt * 1.6);
    const hold = this.weapon && !this.fallen && !this.act && this.punch <= 0 && (this.aiming || this.weapon !== 'pistol') ? 1 : 0;
    this.grip += (hold - this.grip) * (1 - Math.exp(-12 * dt));
    this.recoil *= Math.exp(-14 * dt);
    this.hurt *= Math.exp(-6 * dt);
    this.punch = Math.max(0, this.punch - dt / 0.38);
  }

  /** Bone matrices in world space. */
  solve() {
    const a = this.angles;
    solveBones(this, JOINTS, PARENT, [[a[HX], a[HY], a[HZ]], [a[CX], a[CY], -a[HZ] * 1.3], [a[NX], a[NY], 0], [a[LA], 0, a[LZ]], [a[LF], 0, 0], [a[RA], 0, a[RZ]], [a[RF], 0, 0], [a[LT], 0, a[LTZ] - a[HZ]], [a[LS], 0, 0], [a[RT], 0, a[RTZ] - a[HZ]], [a[RS], 0, 0], [a[LX], 0, 0], [a[RX], 0, 0]], this.down * (this.back ? -1.53 : 1.5));
    if (this.grip > 0.01 && this.weapon) this.#reach();
    return this.bones;
  }

  /** The left hand goes to the weapon: shoulder and elbow bend so that the palm arrives there. */
  #reach() {
    const { bones, scale } = this, chest = bones[1], fore = bones[4], long = this.weapon !== 'pistol';
    const s = P1.set(0.165, 1.375, 0).applyMatrix4(chest), now = P2.set(0.185, 0.82, 0.01).applyMatrix4(fore), aim = P3.set(long ? 0.03 : 0.035, long ? 0.012 : -0.03, long ? 0.34 : 0.0).applyMatrix4(this.gunMatrix());
    aim.lerpVectors(now, aim, this.grip);
    const a = 0.27 * scale, b = 0.32 * scale, to = aim.sub(s), d = Math.min(to.length(), (a + b) * 0.995), way = to.normalize();
    const along = (a * a - b * b + d * d) / (2 * d), off = Math.sqrt(Math.max(0, a * a - along * along));
    // The elbow hangs down and outwards.
    const e = chest.elements, out = P4.set(e[0] * 0.55 - e[4], e[1] * 0.55 - e[5], e[2] * 0.55 - e[6]).normalize();
    out.addScaledVector(way, -out.dot(way)).normalize();
    const elbow = P5.copy(s).addScaledVector(way, along).addScaledVector(out, off), hand = P6.copy(s).addScaledVector(way, d);
    const put = (m, from, tip, x, y) => { // the rest direction is straight down; the palm keeps facing the middle
      const down = P7.subVectors(from, tip).normalize(), side = P8.set(e[0], e[1], e[2]).addScaledVector(down, -down.x * e[0] - down.y * e[1] - down.z * e[2]).normalize(), front = P9.crossVectors(side, down);
      m.makeBasis(side, down, front).scale(V.setScalar(scale)).setPosition(from).multiply(TMP[0].makeTranslation(-x, -y, 0));
    };
    put(bones[3], s, elbow, 0.185, 1.41); put(bones[4], elbow, hand, 0.185, 1.14);
  }

  gunMatrix() { return (this.gun ??= new THREE.Matrix4()).multiplyMatrices(this.bones[6], HAND); }
}
