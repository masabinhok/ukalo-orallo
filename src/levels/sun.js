// Sun direction per level. The baked terrain light must match the real-time sun, so the build
// scripts and the game both read it from here.
// elevation: that of the sun in the sky image; azimuth: radians from +X (east) towards +Z (south).
export const SUNS = {
  mustang: { elevation: 0.838, azimuth: 2.55 },
  practice: { elevation: 0.838, azimuth: 2.55 },
  kathmandu: { elevation: 0.701, azimuth: 0.95 },
  'bp-highway': { elevation: 0.701, azimuth: 0.75 },
  nagarkot: { elevation: 0.701, azimuth: 0.35 },
  'thorong-la': { elevation: 0.838, azimuth: 1.15 },
};

export function sunVector(level) {
  const { elevation: e, azimuth: a } = SUNS[level];
  return [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)];
}
