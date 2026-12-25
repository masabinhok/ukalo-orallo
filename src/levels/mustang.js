import { loadLandscape } from './landscape.js';
import { prayerFlagStrings } from './props.js';
import { createWires } from './wires.js';
import { layoutMustang, scatterCell } from './mustangLayout.js';
import { LOOKS } from './looks.js';

export async function createMustangLevel(engine) {
  const land = await loadLandscape(engine, 'mustang', {
    hdri: 'sky', look: LOOKS.canyon, props: 'mustang-props',
    sky: { sunIntensity: 4.6, skyIntensity: 0.8, exposure: 0.92, haze: { density: 0.00005, falloff: 0.00032, base: 0 } },
  });
  const { data, env, terrain, materials } = land, layout = layoutMustang(terrain, data);
  land.addProps({
    house_a: [1500, 120, 40, 8], house_b: [1300, 120, 40, 6], house_c: [1500, 120, 40, 9],
    chorten: [1600, 160, 16, 6], small_chorten: [900, 120, 24, 3], mani_wall: [700, 120, 16, 5.5],
    stone_wall: [420, 100, 500, 2.4], flag_pole: [700, 130, 60, 5], power_pole: [700, 120, 80, 5],
    poplar_a: [850, 85, 200, 6], poplar_b: [850, 85, 200, 6], shrub: [170, 30, 1400, 0.6],
    boulder_a: [700, 90, 400, 1.2], boulder_b: [700, 90, 400, 1.2], boulder_c: [700, 90, 400, 1.2],
    stone_a: [80, 0, 4000, 0.2], stone_b: [80, 0, 4000, 0.2],
  }, layout.items, (...cell) => scatterCell(terrain, ...cell));
  land.add(prayerFlagStrings(layout.flagSpans, materials.soft), createWires(env, layout.wires));

  return {
    id: 'mustang', env, terrain, gates: layout.gates, laps: 0, path: data.path, closed: false,
    baseAltitude: data.baseAltitude, bound: 2030, spawn: layout.spawn, landmarks: layout.landmarks, showcase: layout.showcase,
    addColliders: (world) => land.addColliders(world, layout.colliders),
    update: (dt, camera) => land.update(camera),
    dispose: () => land.dispose(),
  };
}
