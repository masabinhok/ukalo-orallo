// All handling values live here. Units: metres, seconds, radians, m/s.
// Both vehicles share one controller; only these numbers differ.
export const VEHICLES = {
  motorbike: {
    label: 'Motorbike', spec: '150 cc · 104 km/h',
    blurb: 'Steady on dirt and fast on the flats. Slower to get moving.',
    wheelBase: 1.36, wheelRadius: 0.315, halfWidth: 0.24,
    suspension: { rest: 0.24, stiffness: 85, damping: 11 },
    topSpeed: 29, launch: 4.3, power: 64, brake: 8.4, reverse: 2.2,
    grip: { paved: 1.12, road: 1.0, dirt: 0.84, gravel: 0.72, water: 0.5 },
    driftGrip: 0.42, minRadius: 3.4, steerSpeed: 4.6, highSpeedSteer: 0.92,
    maxLean: 0.82, gears: [9, 15, 21, 26, 31], idleHz: 12, revHz: 72, tone: 1,
  },
  scooter: {
    label: 'Scooter', spec: '110 cc · 79 km/h',
    blurb: 'Jumps off the line and turns tight. Small wheels slide on loose dirt.',
    wheelBase: 1.2, wheelRadius: 0.225, halfWidth: 0.25,
    suspension: { rest: 0.17, stiffness: 105, damping: 13 },
    topSpeed: 22, launch: 4.9, power: 46, brake: 7.4, reverse: 2.2,
    grip: { paved: 1.06, road: 0.92, dirt: 0.66, gravel: 0.54, water: 0.4 },
    driftGrip: 0.34, minRadius: 2.6, steerSpeed: 5.6, highSpeedSteer: 0.86,
    maxLean: 0.7, gears: [30], idleHz: 14, revHz: 64, tone: 1.3,
  },
};

// Extra rolling resistance in m/s² per surface.
export const SURFACE_DRAG = { paved: 0.18, road: 0.25, dirt: 0.7, gravel: 1.3, water: 4.2 };
