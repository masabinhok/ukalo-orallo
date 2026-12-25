// BP Highway at Sindhuli Gadhi: a narrow paved road that climbs through forest in stacked hairpins.
import { chain } from '../terrain-lib.mjs';
import { forestRoad } from './forest-road.mjs';

const BOX = '(27.274,85.962,27.319,86.013)';
export default {
  center: { lat: 27.29611, lon: 85.98737 },
  query: `[out:json][timeout:60];(way["highway"]${BOX};way["waterway"]${BOX};way["landuse"]${BOX};way["natural"]${BOX};way["building"]${BOX};node["place"]${BOX};);out geom;`,
  heightScale: 0.005, // fine steps, or smooth asphalt shows ripples
  farCell: 256, farSink: 60,
  shape: forestRoad({
    ride: 4800, landmark: 'fort', pads: [[0.03, 0.09], [0.3, 0.42], [0.58, 0.72], [0.955, 0.98]],
    find(osm, toXZ) {
      const fort = osm.find((e) => e.type === 'node' && e.tags.place && /Gadhi/i.test(e.tags['name:en'] ?? ''));
      return { line: chain(osm.filter((e) => e.type === 'way' && e.tags.highway === 'trunk'), toXZ), end: toXZ(fort.lat, fort.lon) };
    },
  }),
};
