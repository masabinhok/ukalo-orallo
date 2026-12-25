/** Distance and height along the level path, sampled from the real ground. */
export function routeProfile(level) {
  if (level.profile) return level.profile;
  const { path, terrain, baseAltitude } = level;
  const d = [0], raw = path.map(([x, z]) => baseAltitude + terrain.heightAt(x, z));
  for (let i = 1; i < path.length; i++) d.push(d[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const y = raw.map((_, i) => { let s = 0, n = 0; for (let k = Math.max(0, i - 4); k <= Math.min(raw.length - 1, i + 4); k++) { s += raw[k]; n++; } return s / n; });
  let climb = 0;
  for (let i = 5; i < y.length; i += 5) climb += Math.max(0, y[i] - y[i - 5]);
  return (level.profile = { d, y, length: d.at(-1), min: Math.min(...y), max: Math.max(...y), climb });
}

export function nearestIndex(path, x, z) {
  let best = 0, q = Infinity;
  for (let i = 0; i < path.length; i++) { const e = (path[i][0] - x) ** 2 + (path[i][1] - z) ** 2; if (e < q) { q = e; best = i; } }
  return best;
}

/** SVG path of the profile in a w × h box; `area` closes it along the bottom. */
export function profilePath({ d, y, length, min, max }, w, h, area = false) {
  const step = Math.max(1, Math.floor(d.length / 240)), pts = [];
  for (let i = 0; i < d.length; i += step) pts.push(`${((d[i] / length) * w).toFixed(1)} ${(h - ((y[i] - min) / (max - min || 1)) * h).toFixed(1)}`);
  return `M${pts.join('L')}${area ? `L${w} ${h}L0 ${h}Z` : ''}`;
}
