import { loadLandscape } from './landscape.js';
import { layoutHighway } from './highwayLayout.js';
import { roadsideMeshes } from './roadside.js';
import { LOOKS } from './looks.js';

/** The BP Highway below Sindhuli Gadhi: paved hairpins through forest, climbing to the fort. */
export async function createHighwayLevel(engine) {
  const land = await loadLandscape(engine, 'bp-highway', {
    hdri: 'morning', look: LOOKS.highway, props: 'highway-props',
    sky: { sunIntensity: 5, sunColor: 0xffeccf, skyIntensity: 1.15, exposure: 1.12, ground: [0.12, 0.13, 0.06], haze: { density: 0.00016, falloff: 0.0006, base: 0 } },
  });
  const { data, env, terrain } = land, layout = layoutHighway(terrain, data);
  const tree = [430, 42, 2400, 6, 125];
  land.addProps({ tree_a: tree, tree_b: tree, pine_a: [430, 42, 2400, 8, 125] }, [], (cx, cz, size) => layout.treesIn(cx, cz, size), 430);
  land.addProps({ bush: [110, 26, 700, 0.9], grass: [48, 0, 2600, 0.4], rock_a: [140, 0, 200, 1], rock_b: [140, 0, 200, 1] }, [], layout.undergrowth);
  const near = [220, 60, 40, 0.6];
  land.addProps({
    house_red: [1000, 70, 100, 6], house_clay: [1000, 70, 100, 6], tea_house: [700, 90, 8, 6], banana: [220, 45, 120, 2.5],
    guard_stone: [200, 50, 400, 0.6], km_1: near, km_2: near, km_3: near, km_4: near,
    fort_wall: [1600, 110, 30, 5], fort_broken: [1600, 110, 30, 5], fort_gate: [1600, 110, 2, 5],
  }, layout.items);
  land.add(...roadsideMeshes(layout.strips, land.materials.solid));

  return {
    id: 'bp-highway', env, terrain, gates: layout.gates, laps: 0, path: data.path, road: data.road, closed: false,
    baseAltitude: data.baseAltitude, bound: 2030, spawn: layout.spawn, showcase: layout.showcase, landmarks: layout.landmarks, birds: true,
    addColliders: (world) => land.addColliders(world, layout.colliders),
    update: (dt, camera) => land.update(camera),
    dispose: () => land.dispose(),
  };
}
