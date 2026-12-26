// The ring around central Kathmandu: Patan, Pashupatinath, Swayambhunath. Fetched as four strips beside the
// box of the centre, whose own data stays as it was first downloaded.
export const RING = { north: '(27.716,85.287,27.727,85.354)', south: '(27.667,85.287,27.674,85.354)', west: '(27.674,85.287,27.716,85.298)', east: '(27.674,85.343,27.716,85.354)' };

export function ringQueries() {
  const out = {};
  for (const [side, box] of Object.entries(RING)) {
    out[`streets-${side}`] = `[out:json][timeout:80];(way[highway]${box};way[waterway]${box};way[natural=water]${box};way[landuse]${box};way[leisure]${box};relation[natural=water]${box};);out geom;`;
    out[`places-${side}`] = `[out:json][timeout:80];(nwr[historic]${box};nwr[amenity=place_of_worship]${box};nwr[amenity~"^(hospital|police|marketplace|fuel)$"]${box};node[place]${box};);out tags center;`;
    out[`buildings-${side}`] = `[out:json][timeout:80];way[building]${box};out geom;`;
  }
  return out;
}
