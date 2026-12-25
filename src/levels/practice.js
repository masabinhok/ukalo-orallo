import * as THREE from 'three';
import { Environment } from '../core/environment.js';
import { Terrain, ROAD_RANGE } from './terrain.js';
import { bakeLight, distanceField, fbm, resample, smoothstep } from './fields.js';
import { LOOKS } from './looks.js';
import { SUNS, sunVector } from './sun.js';

const CIRCUIT = [[0, -130], [70, -128], [128, -90], [120, -30], [62, -8], [70, 48], [130, 84], [96, 140], [20, 132], [-18, 78], [-70, 70], [-128, 104], [-150, 40], [-104, -10], [-128, -70], [-72, -122]];

/** A small, made-up basin for learning the controls: a dirt circuit and a few jumps. */
export async function createPracticeLevel(engine) {
  const env = await Environment.load(engine, {
    hdri: `${import.meta.env.BASE_URL}assets/hdri/sky.hdr`, sunAzimuth: SUNS.practice.azimuth,
    haze: { density: 0.0004, falloff: 0.002, base: 0 },
  });
  const n = 257, cell = 2, min = -256;
  const line = resample(CIRCUIT, 4, true);
  const { dist } = distanceField(line, { n, cell, minX: min, minZ: min }, 40);
  const heights = new Float32Array(n * n), masks = new Uint8Array(n * n * 4);
  const jumps = [[98, 112, 0.5], [-141, 74, 0.45], [36, -130, 0.4]];
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const k = z * n + x, px = min + x * cell, pz = min + z * cell;
    const off = smoothstep(4, 24, dist[k]);
    let h = (fbm(px * 0.018, pz * 0.018, 4, 3) - 0.35) * 9 * off;
    for (const [jx, jz] of jumps) h += 1.5 * Math.exp(-((px - jx) ** 2 + (pz - jz) ** 2) / 60);
    const r = Math.hypot(px, pz);
    h += smoothstep(178, 262, r + (fbm(px * 0.02, pz * 0.02, 3, 9) - 0.5) * 50) * (46 + 40 * fbm(px * 0.011, pz * 0.011, 4, 5));
    heights[k] = h;
    masks[k * 4] = Math.min(255, (dist[k] / ROAD_RANGE) * 255);
  }
  const terrain = await Terrain.create(env, { n, cell, heights, masks, light: bakeLight(heights, n, cell, sunVector('practice')) }, LOOKS.canyon);
  engine.scene.add(terrain.group);

  const gates = [];
  for (let i = 0; i < 8; i++) {
    const k = Math.floor((i / 8) * line.length);
    const a = line[k], b = line[(k + 1) % line.length];
    gates.push({ x: a[0], z: a[1], yaw: Math.atan2(b[0] - a[0], b[1] - a[1]), width: 13 });
  }

  return {
    id: 'practice', env, terrain, gates, laps: 2, path: line, closed: true, baseAltitude: 2800, bound: 226,
    spawn: { x: gates[0].x - Math.sin(gates[0].yaw) * 9, z: gates[0].z - Math.cos(gates[0].yaw) * 9, yaw: gates[0].yaw },
    addColliders: (world) => { terrain.addCollider(world); },
    update(dt, camera) { terrain.update(camera, engine.quality.viewScale); },
    dispose() {
      engine.scene.remove(terrain.group);
      terrain.dispose();
      env.dispose();
    },
  };
}
