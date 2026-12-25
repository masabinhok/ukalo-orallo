import * as THREE from 'three';
import { BACKDROP_SCALE } from '../core/engine.js';
import { loadLayers } from './terrain.js';

// The middle hills are forest and terraces up to the tree line.
const GREEN_HILLS = `dry = mix( mix( vec3( 0.075, 0.10, 0.035 ), vec3( 0.16, 0.155, 0.065 ), smoothstep( 0.5, 0.7, b.b ) ), dry * 0.7, smoothstep( 3300.0, 4100.0, altitude ) );`;

/** The real mountains around the play area drawn at 1:20 in the backdrop scene. */
export async function createBackdrop(env, { n, cell, heights, light, inner }, look) {
  const s = 1 / BACKDROP_SCALE, min = -((n - 1) * cell) / 2;
  const pos = new Float32Array(n * n * 3), nor = new Float32Array(n * n * 3), lit = new Uint8Array(n * n * 2);
  const h = (x, z) => heights[Math.min(n - 1, Math.max(0, z)) * n + Math.min(n - 1, Math.max(0, x))];
  const v = new THREE.Vector3();
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const k = z * n + x;
    pos.set([(min + x * cell) * s, heights[k] * s, (min + z * cell) * s], k * 3);
    v.set(h(x - 1, z) - h(x + 1, z), 2 * cell, h(x, z - 1) - h(x, z + 1)).normalize().toArray(nor, k * 3);
    lit[k * 2] = light[k]; lit[k * 2 + 1] = light[n * n + k];
  }
  const attributes = {
    position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(nor, 3), aLight: new THREE.BufferAttribute(lit, 2, true),
  };

  const { noise } = await loadLayers(look.layers);
  const material = env.patch(new THREE.MeshStandardMaterial({ roughness: 0.95 }), {
    key: `backdrop-${look.key}-${look.snowline ?? ''}`, backdrop: true,
    extend: (shader) => {
      shader.uniforms.uNoise = { value: noise };
      shader.uniforms.uBase = { value: env.baseAltitude };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aLight; varying vec2 vLight; varying vec3 vN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLight = aLight; vN = normal;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\nvarying vec2 vLight; varying vec3 vN; uniform sampler2D uNoise; uniform float uBase; vec3 farNormal;')
        .replace('vec2 terrainLight = vec2( 1.0 );', 'vec2 terrainLight = vLight;')
        .replace('#include <map_fragment>', `
          {
            vec3 p = vWorld * ${BACKDROP_SCALE.toFixed(1)};
            vec4 a = texture2D( uNoise, p.xz * 0.00021 ), b = texture2D( uNoise, p.zx * 0.0013 ), c = texture2D( uNoise, p.xz * 0.006 ), e = texture2D( uNoise, p.zx * 0.021 );
            vec3 n = normalize( vN );
            float altitude = p.y + uBase;
            // Ridges finer than the 128 m grid, stronger on steep faces.
            float steep = 1.0 - n.y;
            vec2 rough = b.rg - 0.5 + ( c.rg - 0.5 ) * 0.9 + ( e.rg - 0.5 ) * 0.5;
            n = normalize( n + vec3( rough.x, 0.0, rough.y ) * ( 0.32 + 2.2 * steep ) );
            vec3 dry = mix( vec3( 0.37, 0.27, 0.165 ), vec3( 0.35, 0.20, 0.12 ), smoothstep( 0.45, 0.65, a.r ) );
            dry = mix( dry, vec3( 0.42, 0.35, 0.24 ), smoothstep( 0.5, 0.7, b.b ) * 0.6 );
            ${look.key === 'highway' ? GREEN_HILLS : ''}
            vec3 rock = mix( dry, vec3( 0.20, 0.185, 0.175 ), smoothstep( 4300.0, 5300.0, altitude ) );
            float snow = smoothstep( ${(look.snowline ?? [5050, 5750]).map((v) => v.toFixed(1)).join(', ')}, altitude + ( a.g - 0.5 ) * 900.0 + ( b.a - 0.5 ) * 700.0 + n.z * -260.0 );
            snow *= smoothstep( 0.62, 0.30, steep + ( c.b - 0.5 ) * 0.35 );
            diffuseColor.rgb = mix( rock * ( 0.18 + 0.42 * b.b + 0.36 * c.a ), vec3( 0.86, 0.89, 0.94 ), snow );
            farNormal = n;
          }`)
        .replace('#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( farNormal, 0.0 ) ).xyz );');
    },
  });
  // Tiles share the vertex data, so only the index is split for view culling.
  const group = new THREE.Group(), tile = 64;
  for (let tz = 0; tz < n - 1; tz += tile) for (let tx = 0; tx < n - 1; tx += tile) {
    const index = [], box = new THREE.Box3();
    for (let z = tz; z < Math.min(tz + tile, n - 1); z++) for (let x = tx; x < Math.min(tx + tile, n - 1); x++) {
      const a = z * n + x;
      // Under the ground you ride on nothing can be seen, so nothing is drawn there.
      const px = pos[a * 3], pz = pos[a * 3 + 2], step = cell * s;
      if (Math.max(Math.abs(px), Math.abs(pz), Math.abs(px + step), Math.abs(pz + step)) < inner * s) continue;
      index.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
      box.expandByPoint(v.fromArray(pos, a * 3));
    }
    const g = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(attributes)) g.setAttribute(name, attribute);
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1));
    g.boundingBox = box.expandByScalar(cell * s);
    g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    group.add(new THREE.Mesh(g, material));
  }
  return group;
}
