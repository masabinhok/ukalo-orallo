import { loadLandscape, gunzip } from './landscape.js';
import { CityBuildings } from './cityBuildings.js';
import { Pigeons } from './pigeons.js';
import { layoutDurbar } from './durbar.js';
import { StreetNetwork } from './streets.js';
import { CityTiles } from './tiles.js';
import { hash2, resample } from './fields.js';
import { smoothLine } from './line.js';
import { StreetDetail } from './streetDetail.js';
import { createSkyline } from './skyline.js';
import { LOOKS } from './looks.js';

// The time trial: from New Road round Tundikhel, down to the Bagmati bridge and back north.
const TOUR = [[-1130, -720], [-690, -690], [-655, 330], [-330, 660], [-10, 260], [170, -560], [140, -1220], [-290, -1420], [-590, -1300], [-690, -720]];
const STEP = 4, GATES = 10;

/** Central Kathmandu: the open world. */
export async function createKathmanduLevel(engine) {
  const [land, houses, lines] = await Promise.all([
    loadLandscape(engine, 'kathmandu', {
      hdri: 'morning', look: LOOKS.city, props: ['highway-props', 'durbar-props'],
      sky: { sunIntensity: 5.6, sunColor: 0xffe3bd, skyIntensity: 1.05, shade: [1.16, 1.0, 0.80], exposure: 1.08, lamps: true, shadowLayers: 2, shadowReach: 0.7, ground: [0.2, 0.165, 0.13], haze: { density: 0.0005, falloff: 0.004, base: 0 } },
    }),
    gunzip('kathmandu', 'buildings'), gunzip('kathmandu', 'streets'),
  ]);
  const { data, env, terrain } = land;
  const streets = StreetNetwork.unpack(lines), durbar = layoutDurbar(terrain);
  const buildings = await CityBuildings.create(env, LOOKS.city, houses, terrain, streets, engine.quality.ao !== 'full', durbar.old);
  land.add(buildings.group);
  const skyline = await createSkyline(env);
  engine.backdrop.add(skyline);
  for (const b of buildings.blocks.values()) streets.avoid(b.list);
  const detail = new StreetDetail(env, terrain, streets, engine.quality.scatter);
  land.add(detail.group);

  const temple = [1100, 75, 1, 14];
  land.addProps(Object.fromEntries([...new Set(durbar.items.map((i) => i.prop))].map((k) => [k, k === 'taleju' ? [1600, 110, 1, 32] : k === 'gaddi_front' ? [900, 70, 1, 24] : k === 'basantapur' ? [1500, 60, 1, 18] : temple])), durbar.items);

  const pigeons = new Pigeons(terrain, durbar.feeding, Math.round(40 + 80 * engine.quality.scatter));
  land.add(pigeons.mesh);

  // Trees stand in parks and on open plots, never on a street.
  const tree = [430, 34, 1200, 6, 95];
  const trees = land.addProps({ tree_a: tree, tree_b: tree, bush: [100, 18, 500, 0.9], grass: [42, 0, 1200, 0.4] }, [], (cx, cz, size, density) => {
    const out = [];
    for (let i = 0; i < 26; i++) {
      const r = (k) => hash2(cx * 64 + i, cz * 64 + k, 77), x = (cx + r(0)) * size, z = (cz + r(1)) * size, m = terrain.maskAt(x, z);
      if (m.green < 0.6 || m.road < 11 || m.water > 0.1) continue;
      const big = i < 9;
      if (!big && r(2) > density) continue;
      out.push({ prop: big ? (r(3) > 0.5 ? 'tree_a' : 'tree_b') : r(3) > 0.75 ? 'bush' : 'grass', x, y: terrain.heightAt(x, z) - 0.05, z, yaw: r(4) * 6.28, scale: big ? 0.6 + r(5) * 0.5 : 0.8 + r(5) * 0.5 });
    }
    return out;
  }, 430);

  const wide = (n) => n.street.half > 2.2 && n.street.paving > 0, stops = TOUR.map(([x, z]) => streets.nearest(x, z, wide));
  const legs = stops.slice(1).map((s, i) => streets.route(stops[i], s, (n) => (wide(n) ? 5 / n.street.half : 12)) ?? []);
  const path = smoothLine(resample(legs.flatMap((l, i) => l.slice(i ? 1 : 0)).map((n) => [n.x, n.z]), STEP), 3);
  const pose = (i) => { const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)]; return { x: path[i][0], z: path[i][1], yaw: Math.atan2(b[0] - a[0], b[1] - a[1]) }; };
  const gates = Array.from({ length: GATES + 1 }, (_, i) => ({ ...pose(Math.round(8 + (i / GATES) * (path.length - 14))), width: 9 }));

  const tiles = new CityTiles('kathmandu', engine.renderer, { data, terrain, buildings, streets, trees });
  let world, near = null;
  return {
    id: 'kathmandu', env, farSun: land.farSun, terrain, streets, buildings, tiles, data, square: durbar.square, gates, laps: 0, path, closed: false, open: true,
    baseAltitude: data.baseAltitude, bound: 3040, spawn: pose(3), showcase: { ...pose(Math.round(path.length * 0.09)), view: 2.6 },
    /** Riders who get lost come back to the closest street, not to the route of the trial. */
    nearestRoad: (p) => { const n = streets.nearest(p.x, p.z, (q) => q.street.half > 1.4), m = n.links[0].to; return { x: n.x, z: n.z, yaw: Math.atan2(m.x - n.x, m.z - n.z) }; },
    addColliders: (w) => { world = w; land.addColliders(w, durbar.colliders); },
    /** Once per physics step: houses near the player become solid. */
    tick: (p) => { near = p; buildings.collide(world, p); },
    update: (dt, camera) => { tiles.update(dt, near ?? camera.position); land.update(camera); pigeons.update(dt, camera, near); buildings.update(camera, engine.quality.viewScale); detail.update(near ?? camera.position); },
    dispose: () => { engine.backdrop.remove(skyline); skyline.geometry.dispose(); skyline.material.uniforms.map.value.dispose(); skyline.material.dispose(); tiles.dispose(); buildings.dispose(); detail.dispose(); land.dispose(); },
  };
}
