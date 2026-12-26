import * as THREE from 'three';
import { loadModel } from '../core/models.js';
import { loadLayers } from './terrain.js';

// Surface per Blender material name: [texture layer, texture scale, contrast, kind, roughness, metalness, bump].
// Layers are those of the terrain; kind 1 = limewash with drips and splashed mud, 2 = wood grain.
const SURFACES = {
  Whitewash: [0, 0.55, 0.35, 1, 0.95, 0, 0.5], MudPlaster: [0, 0.6, 0.6, 1, 0.97, 0, 0.8],
  Stone: [4, 0.42, 1.15, 0, 0.93, 0, 1.6], Slate: [3, 0.5, 0.8, 0, 0.8, 0, 0.8], Rock: [3, 0.33, 1.0, 0, 0.94, 0, 1.6],
  Wood: [3, 0.6, 0.3, 2, 0.85, 0, 0.3], DarkWood: [3, 0.6, 0.3, 2, 0.8, 0, 0.3], WoodStack: [0, 1.6, 0.9, 2, 0.95, 0, 0.6], Firewood: [0, 1.6, 0.9, 2, 0.95, 0, 0.6],
  Bark: [0, 1.2, 0.6, 2, 0.92, 0, 0.8], BlackPaint: [0, 0.6, 0.4, 0, 0.9, 0, 0.4],
  RedPaint: [0, 0.6, 0.5, 1, 0.94, 0, 0.5], OchrePaint: [0, 0.6, 0.5, 1, 0.94, 0, 0.5], GreyPaint: [0, 0.6, 0.5, 1, 0.94, 0, 0.5],
  // BP Highway: layer 1 is its asphalt, whose fine grain also suits plaster and concrete.
  Lime: [1, 0.35, 0.3, 1, 0.95, 0, 0.4], Clay: [1, 0.35, 0.4, 1, 0.96, 0, 0.5], Concrete: [1, 0.4, 0.8, 0, 0.93, 0, 0.8], Tin: [1, 0.3, 0.4, 0, 0.6, 0.25, 0], RustTin: [1, 0.2, 0.7, 0, 0.75, 0.2, 0.3],
  Timber: [3, 0.6, 0.3, 2, 0.85, 0, 0.3], BlueTimber: [3, 0.6, 0.4, 2, 0.78, 0, 0.3], GreenTimber: [3, 0.6, 0.4, 2, 0.78, 0, 0.3], Shade: [1, 1, 0, 0, 0.95, 0, 0],
  Paint: [1, 0.6, 0.35, 0, 0.8, 0, 0.3], PaintBlack: [1, 0.6, 0.3, 0, 0.8, 0, 0.3], PaintYellow: [1, 0.6, 0.35, 0, 0.8, 0, 0.3], OldStone: [4, 0.36, 1.2, 0, 0.95, 0, 1.6],
  Trunk: [5, 0.7, 0.7, 2, 0.93, 0, 0.8], PineTrunk: [5, 0.5, 0.9, 2, 0.93, 0, 1],
  Snow: [1, 0.3, 0.12, 0, 0.75, 0, 0.5], Steel: [1, 0.3, 0.2, 0, 0.5, 0.6, 0], SteelRed: [1, 0.3, 0.4, 0, 0.6, 0.2, 0], Pane: [1, 1, 0, 0, 0.12, 0.1, 0], Marker: [1, 0.6, 0.3, 0, 0.8, 0, 0], PaintBlue: [1, 0.4, 0.35, 0, 0.6, 0.15, 0], Orange: [1, 0.35, 0.35, 1, 0.95, 0, 0.4],
  // Durbar Square: the city has brick, plaster and paving as layers 6, 7 and 8.
  OldBrick: [6, 0.95, 0.8, 0, 0.93, 0, 1], StoneStep: [4, 0.5, 0.7, 0, 0.93, 0, 1], Carved: [3, 0.9, 0.5, 2, 0.8, 0, 0.5], CarvedLight: [3, 0.9, 0.5, 2, 0.8, 0, 0.5], Dark: [1, 1, 0, 0, 0.95, 0, 0], RoofTile: [6, 0.7, 0.5, 0, 0.92, 0, 0.5],
  Stucco: [1, 0.35, 0.3, 1, 0.92, 0, 0.3], StuccoShade: [1, 0.35, 0.3, 1, 0.93, 0, 0.3], Vermilion: [1, 0.5, 0.3, 0, 0.85, 0, 0], Bronze: [1, 0.3, 0.3, 0, 0.45, 0.8, 0],
  BluePaint: [0, 0.6, 0.4, 2, 0.75, 0, 0.3], Gold: [0, 1, 0.1, 0, 0.35, 0.85, 0], Glass: [0, 1, 0, 0, 0.1, 0, 0], Metal: [0, 1, 0.1, 0, 0.5, 0.8, 0],
};
// Thin parts move in the wind and are drawn double-sided.
const isSoft = (name) => /^(Cloth|Leaf|Scrub|Twig|Crown|Blade)/.test(name);

/**
 * Merges one prop's primitives into a solid and a soft geometry with surface data per vertex.
 * `far` drops the stacked firewood (a plain block stays behind it) and three leaves in four.
 */
function mergeProp(root, far = false) {
  const parts = { solid: [], soft: [] };
  root.updateWorldMatrix(true, true);
  root.traverse((o) => { if (o.isMesh && !(far && o.material.name === 'Firewood')) parts[isSoft(o.material.name) ? 'soft' : 'solid'].push(o); });
  const out = {};
  for (const [kind, meshes] of Object.entries(parts)) {
    if (!meshes.length) continue;
    const count = meshes.reduce((s, m) => s + m.geometry.attributes.position.count, 0);
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3);
    const surf = new Float32Array(count * 4), pbr = new Float32Array(count * 3), wind = new Float32Array(count * 2);
    const index = [], v = new THREE.Vector3(), nm = new THREE.Matrix3();
    let at = 0;
    for (const m of meshes) {
      const { position, normal } = m.geometry.attributes, name = m.material.name, c = m.material.color;
      const s = SURFACES[name] ?? [0, 1, 0, 0, 0.9, 0, 0];
      nm.getNormalMatrix(m.matrixWorld);
      for (let i = 0; i < position.count; i++) {
        const k = at + i;
        v.fromBufferAttribute(position, i).applyMatrix4(m.matrixWorld).toArray(pos, k * 3);
        v.fromBufferAttribute(normal, i).applyMatrix3(nm).normalize().toArray(nor, k * 3);
        col.set([c.r, c.g, c.b], k * 3);
        surf.set(s.slice(0, 4), k * 4);
        pbr.set(s.slice(4), k * 3);
      }
      if (kind === 'soft') windWeights(name, m.geometry.index.array, position.count, pos, wind, at);
      if (name.startsWith('Crown')) shadeCrown(position.count, pos, nor, col, at);
      if (far && name === 'Leaf') thinLeaves(m.geometry.index.array, pos, at, index);
      else for (const i of m.geometry.index.array) index.push(i + at);
      at += position.count;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (kind === 'solid') {
      g.setAttribute('aSurface', new THREE.BufferAttribute(surf, 4));
      g.setAttribute('aPbr', new THREE.BufferAttribute(pbr, 3));
    } else g.setAttribute('aWind', new THREE.BufferAttribute(wind, 2));
    g.setIndex(index);
    out[kind] = g;
  }
  return out;
}

/**
 * A crown is lit as one soft mass: normals point away from its middle, and it gets darker
 * inside and below. Without this every leaf flickers in its own shade.
 */
function shadeCrown(count, pos, nor, col, at) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], n = new THREE.Vector3();
  for (let i = at * 3; i < (at + count) * 3; i++) { lo[i % 3] = Math.min(lo[i % 3], pos[i]); hi[i % 3] = Math.max(hi[i % 3], pos[i]); }
  const half = hi.map((h, c) => (h - lo[c]) / 2);
  for (let k = at * 3; k < (at + count) * 3; k += 3) {
    n.set(...half.map((h, c) => (pos[k + c] - lo[c]) / h - 1));
    const depth = Math.min(1, n.length()), up = (n.y + 1) / 2;
    n.set(n.x, n.y * 0.9 + 0.35, n.z).normalize().multiplyScalar(1.1);
    // Leaves and clumps add their own direction; the ones that face inwards are turned round.
    const out = n.x * nor[k] + n.y * nor[k + 1] + n.z * nor[k + 2] < 0 ? -1 : 1;
    n.x += out * nor[k]; n.y += out * nor[k + 1]; n.z += out * nor[k + 2];
    n.normalize().toArray(nor, k);
    const shade = (0.38 + 0.62 * depth * depth) * (0.62 + 0.45 * up);
    for (let c = 0; c < 3; c++) col[k + c] *= shade;
  }
}

/** Keeps every fourth leaf and doubles its size. Leaves are separate quads (two triangles each). */
function thinLeaves(indices, pos, at, out) {
  for (let t = 0; t + 5 < indices.length; t += 24) {
    const quad = [...new Set(indices.slice(t, t + 6))], centre = [0, 0, 0];
    for (const i of quad) for (let c = 0; c < 3; c++) centre[c] += pos[(at + i) * 3 + c] / quad.length;
    for (const i of quad) for (let c = 0; c < 3; c++) { const k = (at + i) * 3 + c; pos[k] = centre[c] + (pos[k] - centre[c]) * 1.9; }
    for (let j = 0; j < 6; j++) out.push(at + indices[t + j]);
  }
}

/** aWind = (how far the vertex may move, kind). Cloth hangs from its low-x edge, piece by piece. */
function windWeights(name, index, count, pos, wind, at) {
  if (!name.startsWith('Cloth')) {
    for (let i = 0; i < count; i++) wind.set([Math.max(0, pos[(at + i) * 3 + 1]) * (name === 'Leaf' ? 0.012 : name.startsWith('Crown') ? 0.005 : 0.09), name.startsWith('Crown') ? (name === 'CrownPine' ? 3 : 2) : 1], (at + i) * 2);
    return;
  }
  const parent = Array.from({ length: count }, (_, i) => i);
  const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  for (let t = 0; t < index.length; t += 3) { parent[find(index[t + 1])] = find(index[t]); parent[find(index[t + 2])] = find(index[t]); }
  const min = new Map();
  for (let i = 0; i < count; i++) min.set(find(i), Math.min(min.get(find(i)) ?? Infinity, pos[(at + i) * 3]));
  for (let i = 0; i < count; i++) wind.set([pos[(at + i) * 3] - min.get(find(i)), 0], (at + i) * 2);
}

/** Two tiling layers, broad leaves and pine needles: brightness in red, holes in alpha. */
let leafLayers;
function leafTexture() {
  if (leafLayers) return leafLayers;
  const n = 512, data = new Uint8Array(n * n * 8);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const layer of [0, 1]) {
    const canvas = Object.assign(document.createElement('canvas'), { width: n, height: n }), c = canvas.getContext('2d', { willReadFrequently: true });
    const total = layer ? 900 : 620;
    for (let i = 0; i < total; i++) {
      const x = rnd() * n, y = rnd() * n, turn = rnd() * 6.283, l = layer ? 46 + rnd() * 40 : 26 + rnd() * 20, w = layer ? 2.2 : l * 0.27;
      const tone = 60 + 150 * (i / total) + 45 * (rnd() - 0.5); // later leaves lie on top and catch more light
      for (const ox of [-n, 0, n]) for (const oy of [-n, 0, n]) {
        if (x + ox < -99 || x + ox > n + 99 || y + oy < -99 || y + oy > n + 99) continue;
        c.setTransform(Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), x + ox, y + oy);
        for (const half of [1, -1]) {
          c.fillStyle = `rgb(${tone * (half > 0 ? 1 : 0.8)},0,0)`;
          c.beginPath();
          c.moveTo(-l / 2, 0);
          c.quadraticCurveTo(-l * 0.05, half * w * 1.5, l / 2, 0);
          c.fill();
        }
      }
    }
    data.set(c.getImageData(0, 0, n, n).data, layer * n * n * 4);
  }
  leafLayers = new THREE.DataArrayTexture(data, n, n, 2);
  leafLayers.wrapS = leafLayers.wrapT = THREE.RepeatWrapping;
  leafLayers.magFilter = THREE.LinearFilter;
  leafLayers.minFilter = THREE.LinearMipmapLinearFilter;
  leafLayers.generateMipmaps = true;
  leafLayers.needsUpdate = true;
  return leafLayers;
}

const WIND = /* glsl */`
  attribute vec2 aWind;
  uniform float uTime;
  vec3 windOffset( vec3 at, vec2 w ) {
    float t = uTime * 5.2 + at.x * 0.7 + at.z * 0.5;
    float gust = 0.65 + 0.35 * sin( uTime * 0.6 + at.x * 0.02 );
    // Cloth ripples outwards from the pole; leaves only tremble.
    vec3 cloth = vec3( - abs( sin( t * 0.5 ) ) * 0.10, sin( t * 0.7 + w.x * 5.0 ) * 0.07 - 0.10, sin( t - w.x * 9.0 ) * 0.38 ) * w.x;
    vec3 leaf = vec3( sin( t * 1.1 + at.y * 3.0 ), sin( t * 1.7 + at.x * 5.0 ) * 0.5, cos( t * 1.3 + at.y * 2.0 ) ) * w.x;
    return mix( cloth, leaf, min( w.y, 1.0 ) ) * gust;
  }
`;

/** Creates the two materials that all props share. */
export async function propMaterials(env, look) {
  const layers = await loadLayers(look.layers);
  const solid = env.patch(new THREE.MeshStandardMaterial({ vertexColors: true }), {
    key: 'prop',
    extend: (shader) => {
      Object.assign(shader.uniforms, { uLayers: { value: layers.color }, uNoise: { value: layers.noise } });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec4 aSurface; attribute vec3 aPbr;
          varying vec4 vSurface; varying vec3 vPbr; varying vec3 vLocal; varying vec3 vLocalN; varying float vSeed;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vSurface = aSurface; vPbr = aPbr; vLocalN = normal; vLocal = position; vSeed = 0.0;
          #ifdef USE_INSTANCING
            vLocal *= length( instanceMatrix[ 0 ].xyz );
            vSeed = fract( instanceMatrix[ 3 ].x * 0.137 + instanceMatrix[ 3 ].z * 0.271 );
          #endif`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>
          varying vec4 vSurface; varying vec3 vPbr; varying vec3 vLocal; varying vec3 vLocalN; varying float vSeed;
          uniform highp sampler2DArray uLayers; uniform sampler2D uNoise;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float relief;
          {
            vec3 w = pow( abs( normalize( vLocalN ) ), vec3( 6.0 ) );
            w /= w.x + w.y + w.z;
            vec3 q = vLocal * vSurface.y + vSeed * 7.0;
            float layer = floor( vSurface.x + 0.5 );
            vec3 t = texture( uLayers, vec3( q.z, - q.y, layer ) ).rgb * w.x + texture( uLayers, vec3( q.x, - q.y, layer ) ).rgb * w.z + texture( uLayers, vec3( q.xz, layer ) ).rgb * w.y;
            relief = dot( t, vec3( 0.3, 0.59, 0.11 ) );
            diffuseColor.rgb *= mix( 1.0, 0.25 + relief * 4.6, vSurface.z );
            float side = 1.0 - w.y;
            vec2 along = vec2( vLocal.x + vLocal.z, vLocal.y );
            vec4 big = texture2D( uNoise, along * 0.045 + vSeed );
            if ( abs( vSurface.w - 1.0 ) < 0.5 ) {
              // Rain streaks below the roof line and mud splashed up from the ground.
              float streak = texture2D( uNoise, vec2( along.x * 0.5, along.y * 0.035 ) + vSeed ).g;
              diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.74, 0.62, 0.48 ), smoothstep( 0.45, 0.75, streak ) * 0.55 * side );
              diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.34, 0.25, 0.165 ), smoothstep( 1.1, 0.1, vLocal.y + big.r * 0.9 ) * 0.7 * side );
              diffuseColor.rgb *= 0.84 + 0.3 * big.b;
            } else if ( vSurface.w > 1.5 ) {
              float grain = texture2D( uNoise, vec2( along.x * 2.4, along.y * 0.22 ) + vSeed ).b;
              diffuseColor.rgb *= 0.55 + 0.9 * grain;
            } else diffuseColor.rgb *= 0.85 + 0.3 * big.b;
          }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( vPbr.x + ( 0.2 - relief ) * 0.3 * vSurface.z, 0.05, 1.0 );')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPbr.y;')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          {
            float amount = vPbr.z * 0.07 * exp( - length( vViewPosition ) * 0.03 );
            vec3 sx = dFdx( - vViewPosition ), sy = dFdy( - vViewPosition );
            vec3 r1 = cross( sy, normal ), r2 = cross( normal, sx );
            float det = dot( sx, r1 );
            vec3 grad = sign( det ) * ( dFdx( relief ) * r1 + dFdy( relief ) * r2 ) * amount;
            normal = normalize( max( abs( det ), 1e-9 ) * normal - grad );
          }`);
    },
  });
  const softOptions = {
    key: 'soft', matt: true,
    extend: (shader) => {
      shader.uniforms.uNoise = { value: layers.noise };
      shader.uniforms.uLeaves = { value: leafTexture() };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec2 vCrown; varying vec3 vLeafPos; varying vec3 vLeafN;\n${WIND}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
            transformed += windOffset( instanceMatrix[ 3 ].xyz + position, aWind );
            vLeafPos = position * length( instanceMatrix[ 0 ].xyz ); vLeafN = normal;
            vCrown = vec2( aWind.y - 1.0, fract( instanceMatrix[ 3 ].x * 0.731 + instanceMatrix[ 3 ].z * 0.417 ) );
          #else
            transformed += windOffset( position, aWind );
            vCrown = vec2( 0.0 ); vLeafPos = position; vLeafN = normal;
          #endif`);
      // Thin cloth and leaves let some sun through.
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\nvarying vec2 vCrown; varying vec3 vLeafPos; varying vec3 vLeafN;\nuniform sampler2D uNoise; uniform highp sampler2DArray uLeaves;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 crownBump = vec3( 0.0 );
          if ( vCrown.x > 0.5 ) {
            vec3 a = abs( vLeafN ) * vec3( 1.0, 0.55, 1.0 ); // the normals lean upwards, see shadeCrown
            vec2 uv = a.y > a.x && a.y > a.z ? vLeafPos.xz : a.x > a.z ? vLeafPos.zy : vLeafPos.xy;
            // No two trees have the same green, and clumps of leaves break up smooth shapes.
            float clumps = texture2D( uNoise, uv * 0.17 + vCrown.y * 3.0 ).r;
            diffuseColor.rgb *= mix( vec3( 0.78, 0.86, 0.9 ), vec3( 1.32, 1.12, 0.85 ), vCrown.y ) * ( 0.55 + 0.9 * smoothstep( 0.28, 0.72, clumps ) );
            vec4 tufts = texture2D( uNoise, uv * 0.43 + vCrown.y );
            crownBump = ( tufts.rgb - 0.5 ) * 2.6;
            diffuseColor.rgb *= 0.45 + 1.1 * smoothstep( 0.3, 0.7, tufts.a );
            // Leaves painted on the crown, with holes between them. Far away the holes close,
            // so a distant forest stays dense and hides what is behind it.
            vec4 leaves = texture( uLeaves, vec3( uv * 0.62 + vCrown.y, vCrown.x > 1.5 ? 1.0 : 0.0 ) );
            #ifndef DISTANT
            if ( leaves.a < 0.5 * smoothstep( 95.0, 45.0, length( vViewPosition ) ) ) discard;
            #endif
            diffuseColor.rgb *= mix( 0.55, 0.3 + 1.6 * leaves.r, leaves.a );
          }`)
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
          if ( vCrown.x > 0.5 ) normal = normalize( normal * faceDirection + crownBump );`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * 0.22 * sampleTerrainLight( vWorld ).r;`);
    },
  };
  const soft = env.patch(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.95 }), softOptions);
  // Distant trees have no holes: with `discard` in the shader the chip cannot skip hidden pixels.
  const distant = env.patch(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.95, defines: { DISTANT: '' } }), { ...softOptions, key: 'soft-distant' });
  return { solid, soft, distant };
}

/**
 * Returns { name: { near, far, low? } } for a prop file, each { solid?, soft? } geometries.
 * `name__mid` and `name__low` in the file are the reduced versions; without them the far one is thinned here.
 */
export async function loadProps(files, only) {
  const children = (await Promise.all([files].flat().map(loadModel))).flatMap((s) => s.children).filter((o) => !only || only.has(o.name.split('__')[0]));
  const named = Object.fromEntries(children.map((o) => [o.name, o])), low = (o) => (o ? { low: mergeProp(o) } : {});
  return Object.fromEntries(children.filter((o) => !o.name.includes('__')).map((o) => [o.name, {
    near: mergeProp(o), far: named[`${o.name}__mid`] ? mergeProp(named[`${o.name}__mid`]) : mergeProp(o, true), ...low(named[`${o.name}__low`]),
  }]));
}

const LUNGTA = [[0.03, 0.12, 0.42], [0.78, 0.76, 0.7], [0.5, 0.035, 0.03], [0.03, 0.26, 0.09], [0.75, 0.46, 0.04]]; // blue white red green yellow

/** Strings of prayer flags between pairs of points, as one mesh. */
export function prayerFlagStrings(spans, material) {
  const pos = [], nor = [], col = [], wind = [], index = [];
  const push = (p, n, c, w) => { pos.push(...p); nor.push(...n); col.push(...c); wind.push(w, 0); return pos.length / 3 - 1; };
  for (const [a, b, sag = 1.2] of spans) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(...d), flat = Math.hypot(d[0], d[2]) || 1;
    const at = (t) => [a[0] + d[0] * t, a[1] + d[1] * t - sag * 4 * t * (1 - t), a[2] + d[2] * t];
    const n = [d[2] / flat, 0, -d[0] / flat], steps = Math.ceil(len / 0.42);
    for (let i = 0; i < steps; i++) {
      const p = at(i / steps), q = at((i + 1) / steps), rope = [0.25, 0.22, 0.18];
      const r = [push(p, n, rope, 0), push(q, n, rope, 0), push([q[0], q[1] - 0.018, q[2]], n, rope, 0), push([p[0], p[1] - 0.018, p[2]], n, rope, 0)];
      index.push(r[0], r[3], r[1], r[1], r[3], r[2]);
      const e = [p[0] + (q[0] - p[0]) * 0.84, p[1] + (q[1] - p[1]) * 0.84, p[2] + (q[2] - p[2]) * 0.84], c = LUNGTA[i % 5], h = 0.36;
      const top = [push(p, n, c, 0), push(e, n, c, 0)], mid = [push([p[0], p[1] - h / 2, p[2]], n, c, 0.12), push([e[0], e[1] - h / 2, e[2]], n, c, 0.12)];
      const low = [push([p[0], p[1] - h, p[2]], n, c, 0.3), push([e[0], e[1] - h, e[2]], n, c, 0.3)];
      index.push(top[0], mid[0], top[1], top[1], mid[0], mid[1], mid[0], low[0], mid[1], mid[1], low[0], low[1]);
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', pos, 3], ['normal', nor, 3], ['color', col, 3], ['aWind', wind, 2]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  g.setIndex(index);
  const mesh = new THREE.Mesh(g, material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
