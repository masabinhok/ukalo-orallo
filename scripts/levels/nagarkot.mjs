// The road from Telkot up to Nagarkot: pine forest and terraces on the rim of the valley, the Himalaya behind.
import { wayBetween } from '../terrain-lib.mjs';
import { forestRoad } from './forest-road.mjs';

const BOX = '(27.692,85.482,27.733,85.527)';

export default {
  center: { lat: 27.7125, lon: 85.5045 },
  query: `[out:json][timeout:60];(way["highway"]${BOX};way["building"]${BOX};node["place"]${BOX};);out geom;`,
  heightScale: 0.005, farCell: 288, farSink: 60,
  shape: forestRoad({
    ride: 4700, landmark: 'tower', pads: [[0.04, 0.12], [0.34, 0.46], [0.62, 0.74], [0.93, 0.975]],
    find(osm, toXZ) {
      const ways = osm.filter((e) => e.type === 'way' && /secondary|tertiary/.test(e.tags.highway ?? ''));
      const line = wayBetween(ways, toXZ, toXZ(27.7083, 85.4828), toXZ(27.7243, 85.5237));
      return { line, end: toXZ(27.7184, 85.5191) };
    },
  }),
};
