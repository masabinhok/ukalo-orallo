import * as THREE from 'three';
import { Environment } from '../core/environment.js';
import { RAPIER } from '../core/physics.js';
import { Terrain } from './terrain.js';
import { createBackdrop } from './backdrop.js';
import { InstancedProps } from './instances.js';
import { loadProps, prayerFlagStrings, propMaterials } from './props.js';
import { layoutMustang, scatterCell } from './mustangLayout.js';
import { SUN_AZIMUTH } from './sun.js';

const BASE = `${import.meta.env.BASE_URL}assets/`;

async function gunzip(name) {
  const res = await fetch(`${BASE}mustang/${name}.bin`);
  if (!res.ok) throw new Error(`Could not load ${name} (${res.status})`);
  return new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

/** Undoes packHeights() from scripts/build-mustang.mjs. */
function unpackHeights(bytes, n, scale, offset = 0) {
  const out = new Float32Array(n * n), size = n * n;
  let rowStart = 0, q = 0;
  for (let k = 0; k < size; k++) {
    const d = bytes[k] | (bytes[size + k] << 8);
    q = ((k % n ? q : k ? rowStart : 0) + d) & 0xffff;
    if (k % n === 0) rowStart = q;
    out[k] = q * scale + offset;
  }
  return out;
}

const interleave = (planes, n, channels) => {
  const out = new Uint8Array(n * n * 4), size = n * n;
  for (let c = 0; c < channels; c++) for (let k = 0; k < size; k++) out[k * 4 + c] = planes[c * size + k];
  return out;
};

export async function createMustangLevel(engine) {
  const data = await (await fetch(`${BASE}mustang/level.json`)).json();
  const { n, cell } = data;
  const [env, heightBytes, maskBytes, lightBytes, farBytes, geometries] = await Promise.all([
    Environment.load(engine, {
      hdri: `${BASE}hdri/sky.hdr`, sunAzimuth: SUN_AZIMUTH, sunIntensity: 4.6, skyIntensity: 0.8, exposure: 0.92,
      haze: { density: 0.00005, falloff: 0.00032, base: 0 },
    }),
    gunzip('height'), gunzip('masks'), gunzip('light'), gunzip('far'), loadProps('mustang-props'),
  ]);
  env.baseAltitude = data.baseAltitude;

  // Terrain: normals are derived here instead of being shipped.
  const heights = unpackHeights(heightBytes, n, data.heightScale);
  const light = interleave(lightBytes, n, 2);
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const k = z * n + x;
    const nx = heights[x ? k - 1 : k] - heights[x < n - 1 ? k + 1 : k], nz = heights[z ? k - n : k] - heights[z < n - 1 ? k + n : k];
    const l = 127.5 / Math.hypot(nx, 2 * cell, nz);
    light[k * 4 + 2] = nx * l + 127.5;
    light[k * 4 + 3] = nz * l + 127.5;
  }
  const terrain = await Terrain.create(env, { n, cell, heights, masks: interleave(maskBytes, n, 4), light });
  engine.scene.add(terrain.group);

  // Distant mountains
  const f = data.far;
  const backdrop = await createBackdrop(env, { n: f.n, cell: f.cell, heights: unpackHeights(farBytes, f.n, f.heightScale, f.offset), light: farBytes.subarray(f.n * f.n * 2) });
  const farSun = new THREE.DirectionalLight(0xfff0dc, 4.4);
  farSun.position.copy(env.sunDirection);
  engine.backdrop.add(backdrop, farSun);

  // Props
  const layout = layoutMustang(terrain, data);
  const materials = await propMaterials(env);
  const parts = (g) => ['solid', 'soft'].filter((k) => g[k]).map((k) => ({ geometry: g[k], material: materials[k] }));
  /** detail = distance up to which the prop is drawn in full and casts shadows (0 = never casts). */
  const prop = (name, maxDistance, detail, capacity, radius) => ({
    maxDistance, detail, capacity, radius, near: parts(geometries[name].near), far: parts(geometries[name].far),
  });
  const props = new InstancedProps({
    house_a: prop('house_a', 1500, 120, 40, 8), house_b: prop('house_b', 1300, 120, 40, 6), house_c: prop('house_c', 1500, 120, 40, 9),
    chorten: prop('chorten', 1600, 160, 16, 6), small_chorten: prop('small_chorten', 900, 120, 24, 3), mani_wall: prop('mani_wall', 700, 120, 16, 5.5),
    stone_wall: prop('stone_wall', 420, 100, 500, 2.4), flag_pole: prop('flag_pole', 700, 130, 60, 5), power_pole: prop('power_pole', 700, 120, 80, 5),
    poplar_a: prop('poplar_a', 850, 85, 200, 6), poplar_b: prop('poplar_b', 850, 85, 200, 6), shrub: prop('shrub', 170, 30, 1400, 0.6),
    boulder_a: prop('boulder_a', 700, 90, 400, 1.2), boulder_b: prop('boulder_b', 700, 90, 400, 1.2), boulder_c: prop('boulder_c', 700, 90, 400, 1.2),
    stone_a: prop('stone_a', 80, 0, 4000, 0.2), stone_b: prop('stone_b', 80, 0, 4000, 0.2),
  }, { scale: engine.quality.viewScale });
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const place = (i) => {
    m.compose(p.set(i.x, i.y, i.z), q.setFromEuler(e.set(i.tiltX ?? 0, i.yaw ?? 0, i.tiltZ ?? 0)), s.setScalar(i.scale ?? 1));
    props.add(i.prop, m, i.scale ?? 1);
  };
  layout.items.forEach(place);
  props.fill = (cx, cz) => scatterCell(terrain, cx, cz, props.cell, engine.quality.scatter).forEach(place);
  engine.scene.add(props.group);
  const flags = prayerFlagStrings(layout.flagSpans, materials.soft);
  const wires = new THREE.LineSegments(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(layout.wires, 3)),
    env.patch(new THREE.LineBasicMaterial({ color: 0x15120f, transparent: true, depthWrite: false }), {
      key: 'wire',
      // Lines stay one pixel wide, so they have to fade out instead of getting thinner.
      extend: (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.a *= clamp( 14.0 / distance( vWorld, cameraPosition ), 0.0, 0.85 ) * smoothstep( 260.0, 120.0, distance( vWorld, cameraPosition ) );')
          .replace('#include <map_pars_fragment>', '');
      },
    }),
  );
  engine.scene.add(flags, wires);

  return {
    id: 'mustang', env, terrain, gates: layout.gates, laps: 0, path: data.path, closed: false,
    baseAltitude: data.baseAltitude, bound: 2030, spawn: layout.spawn, landmarks: layout.landmarks, showcase: layout.showcase,
    addColliders(world) {
      terrain.addCollider(world);
      for (const { shape, x, y, z, yaw = 0 } of layout.colliders) {
        const d = shape.length === 3 ? RAPIER.ColliderDesc.cuboid(...shape) : shape.length === 2 ? RAPIER.ColliderDesc.cylinder(...shape) : RAPIER.ColliderDesc.ball(shape[0]);
        world.createCollider(d.setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }).setFriction(0.2));
      }
    },
    update(dt, camera) {
      terrain.update(camera, engine.quality.viewScale);
      props.update(camera);
    },
    dispose() {
      engine.scene.remove(terrain.group, props.group, flags, wires);
      engine.backdrop.remove(backdrop, farSun);
      for (const o of [...backdrop.children, flags, wires]) { o.geometry.dispose(); o.material.dispose(); }
      for (const g of Object.values(geometries)) for (const x of [...Object.values(g.near), ...Object.values(g.far)]) x.dispose();
      materials.solid.dispose();
      props.dispose();
      terrain.dispose();
      env.dispose();
    },
  };
}
