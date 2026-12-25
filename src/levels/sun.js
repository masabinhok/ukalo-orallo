// Sun of the HDRI in use (48° up). The baked terrain light must match the real-time
// sun, so both read the direction from here. Azimuth: radians from +X towards +Z.
export const SUN_ELEVATION = 0.838;
export const SUN_AZIMUTH = 2.55;
export const SUN = [
  Math.cos(SUN_ELEVATION) * Math.cos(SUN_AZIMUTH), Math.sin(SUN_ELEVATION), Math.cos(SUN_ELEVATION) * Math.sin(SUN_AZIMUTH),
];
