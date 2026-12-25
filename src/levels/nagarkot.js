import { loadLandscape } from './landscape.js';
import { layoutHighway } from './highwayLayout.js';
import { roadsideMeshes } from './roadside.js';
import { LOOKS } from './looks.js';

/** The road up to Nagarkot, on the eastern rim of the Kathmandu valley, with the Himalaya along the horizon. */
export async function createNagarkotLevel(engine) {
  const land = await loadLandscape(engine, 'nagarkot', {
    hdri: 'morning', look: { ...LOOKS.highway, snowline: [3900, 4900] }, props: ['highway-props', 'hill-props'],
    sky: { sunIntensity: 5.2, sunColor: 0xffe6c0, skyIntensity: 1.1, exposure: 1.1, ground: [0.12, 0.13, 0.06], haze: { density: 0.000035, falloff: 0.0009, base: 0 } },
  });
  const { data, env, terrain } = land, layout = layoutHighway(terrain, data, { stones: 'nkm', show: 1180, view: 2.2 });
  const tree = [430, 34, 2400, 6, 95];
  land.addProps({ tree_a: tree, tree_b: tree, pine_a: [430, 34, 2400, 8, 95] }, [], (cx, cz, size) => layout.treesIn(cx, cz, size), 430);
  land.addProps({ bush: [100, 18, 700, 0.9], grass: [42, 0, 2200, 0.4], rock_a: [140, 0, 200, 1], rock_b: [140, 0, 200, 1] }, [], layout.undergrowth);
  const near = [220, 60, 40, 0.6], hotel = [1700, 110, 16, 9];
  land.addProps({
    house_red: [1000, 70, 120, 6], house_clay: [1000, 70, 120, 6], tea_house: [700, 90, 8, 6], guard_stone: [200, 50, 400, 0.6],
    nkm_1: near, nkm_2: near, nkm_3: near, nkm_4: near, hotel_a: hotel, hotel_b: hotel, hotel_c: hotel, view_tower: [2400, 160, 1, 9],
  }, layout.items);
  land.add(...roadsideMeshes(layout.strips, land.materials.solid));

  return {
    id: 'nagarkot', env, terrain, gates: layout.gates, laps: 0, path: data.path, road: data.road, closed: false,
    baseAltitude: data.baseAltitude, bound: 2030, spawn: layout.spawn, showcase: layout.showcase, landmarks: layout.landmarks, birds: true,
    addColliders: (world) => land.addColliders(world, layout.colliders),
    update: (dt, camera) => land.update(camera),
    dispose: () => land.dispose(),
  };
}
