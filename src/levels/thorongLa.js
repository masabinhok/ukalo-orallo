import { loadLandscape } from './landscape.js';
import { prayerFlagStrings } from './props.js';
import { layoutThorong } from './thorongLayout.js';
import { createSnowfall } from './snowfall.js';
import { LOOKS } from './looks.js';

/** From High Camp over snow and moraine to Thorong La, 5,416 m. */
export async function createThorongLevel(engine) {
  const land = await loadLandscape(engine, 'thorong-la', {
    hdri: 'sky', look: LOOKS.snow, props: ['mustang-props', 'hill-props'], only: ['flag_pole', 'boulder_a', 'boulder_b', 'boulder_c', 'stone_a', 'stone_b', 'lodge', 'pass_sign', 'cairn', 'trail_pole', 'snow_rock_a', 'snow_rock_b', 'snow_rock_c'],
    sky: { sunIntensity: 4.2, sunColor: 0xfff4e4, skyIntensity: 0.72, exposure: 0.74, ground: [0.6, 0.64, 0.7], haze: { density: 0.00006, falloff: 0.0004, base: 0 } },
  });
  const { data, env, terrain } = land, layout = layoutThorong(terrain, data), snow = createSnowfall(Math.round(400 + 1100 * engine.quality.scatter), [3.4, -1.1, 1.2]);
  const rock = [800, 60, 700, 1.3], boulder = [700, 60, 300, 1.2];
  land.addProps({
    lodge: [1500, 120, 8, 8], pass_sign: [900, 90, 1, 3], cairn: [420, 60, 40, 1.4], trail_pole: [420, 60, 160, 1.2], flag_pole: [900, 130, 4, 5],
    snow_rock_a: rock, snow_rock_b: rock, snow_rock_c: rock, boulder_a: boulder, boulder_b: boulder, boulder_c: boulder, stone_a: [80, 0, 3000, 0.2], stone_b: [80, 0, 3000, 0.2],
  }, layout.items, layout.stones);
  land.add(prayerFlagStrings(layout.flagSpans, land.materials.soft), snow);

  return {
    id: 'thorong-la', env, terrain, gates: layout.gates, laps: 0, path: data.path, closed: false,
    baseAltitude: data.baseAltitude, bound: 2030, spawn: layout.spawn, showcase: layout.showcase, landmarks: layout.landmarks,
    addColliders: (world) => land.addColliders(world, layout.colliders),
    update: (dt, camera) => { land.update(camera); snow.step(dt, camera); },
    dispose: () => land.dispose(),
  };
}
