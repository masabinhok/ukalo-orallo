// All handling values live here. Units: metres, seconds, radians, m/s.
// All vehicles share one controller; only these numbers differ. `street`: found in the city, not in the menus.
export const VEHICLES = {
  motorbike: {
    label: 'Motorbike', paint: [0.24, 0.016, 0.012], spec: '150 cc · 104 km/h',
    blurb: 'Steady on dirt and fast on the flats. Slower to get moving.',
    wheelBase: 1.36, wheelRadius: 0.315, halfWidth: 0.24,
    suspension: { rest: 0.24, stiffness: 85, damping: 11 },
    topSpeed: 29, launch: 4.3, power: 64, brake: 8.4, reverse: 2.2,
    grip: { paved: 1.12, road: 1.0, dirt: 0.84, gravel: 0.72, water: 0.5 },
    driftGrip: 0.42, minRadius: 3.4, steerSpeed: 4.6, highSpeedSteer: 0.92,
    maxLean: 0.82, gears: [9, 15, 21, 26, 31], idleHz: 12, revHz: 72, tone: 1,
  },
  scooter: {
    label: 'Scooter', paint: [0.045, 0.16, 0.19], spec: '110 cc · 79 km/h',
    blurb: 'Jumps off the line and turns tight. Small wheels slide on loose dirt.',
    wheelBase: 1.2, wheelRadius: 0.225, halfWidth: 0.25,
    suspension: { rest: 0.17, stiffness: 105, damping: 13 },
    topSpeed: 22, launch: 4.9, power: 46, brake: 7.4, reverse: 2.2,
    grip: { paved: 1.06, road: 0.92, dirt: 0.66, gravel: 0.54, water: 0.4 },
    driftGrip: 0.34, minRadius: 2.6, steerSpeed: 5.6, highSpeedSteer: 0.86,
    maxLean: 0.7, gears: [30], idleHz: 14, revHz: 64, tone: 1.3,
  },
  jeep: {
    label: 'Jeep', model: 'jeep', spec: '2.4 l · 101 km/h', cabin: true, paint: [0.1, 0.13, 0.07],
    blurb: 'Climbs over anything and holds on loose ground. Wide, so mind the houses.',
    wheelBase: 2.35, track: 1.44, wheelRadius: 0.37, halfWidth: 0.88, length: 3.85, height: 1.75, mass: 900,
    suspension: { rest: 0.26, stiffness: 70, damping: 11 }, sway: 1.2,
    topSpeed: 28, launch: 3.9, power: 56, brake: 7.6, reverse: 5,
    grip: { paved: 1.0, road: 0.95, dirt: 0.86, gravel: 0.78, water: 0.62 },
    driftGrip: 0.4, minRadius: 4.7, steerSpeed: 4.6, highSpeedSteer: 0.88,
    maxLean: 0, gears: [7, 13, 19, 25, 31], idleHz: 17, revHz: 72, tone: 0.8,
    view: { back: 5.7, up: 2.25, look: 1.35, eye: 1.42, front: 0.72 },
  },
  superbike: {
    label: 'Superbike', paint: [0.42, 0.006, 0.01], spec: '1000 cc · 280 km/h',
    blurb: 'Enormous power on a light bike. Open the throttle with care.',
    wheelBase: 1.42, wheelRadius: 0.318, halfWidth: 0.25, mass: 200,
    suspension: { rest: 0.16, stiffness: 120, damping: 15 },
    topSpeed: 78, launch: 9.6, power: 330, brake: 10.2, reverse: 2,
    grip: { paved: 1.3, road: 1.12, dirt: 0.68, gravel: 0.54, water: 0.42 },
    driftGrip: 0.4, minRadius: 3.7, steerSpeed: 4.8, highSpeedSteer: 0.94,
    maxLean: 0.98, gears: [27, 39, 50, 61, 71, 82], idleHz: 20, revHz: 72, tone: 1.35,
  },
  supercar: {
    label: 'Supercar', model: 'supercar', spec: '4.0 l V8 · 300 km/h', cabin: true, paint: [0.46, 0.085, 0.002],
    blurb: 'Low, wide and brutally quick. Made for the valley roads, not for ruts.',
    wheelBase: 2.65, track: 1.64, wheelRadius: 0.345, halfWidth: 0.98, length: 4.5, height: 1.16, mass: 1300,
    suspension: { rest: 0.13, stiffness: 130, damping: 17 }, sway: 0.45,
    topSpeed: 83, launch: 10.4, power: 390, brake: 11.4, reverse: 7,
    grip: { paved: 1.36, road: 1.16, dirt: 0.68, gravel: 0.55, water: 0.42 },
    driftGrip: 0.42, minRadius: 4.9, steerSpeed: 5.2, highSpeedSteer: 0.95,
    maxLean: 0, gears: [22, 34, 46, 58, 71, 86], idleHz: 22, revHz: 72, tone: 0.95,
    view: { back: 5.3, up: 1.75, look: 0.95, eye: 0.98, front: 0.35 },
  },
  taxi: {
    label: 'Taxi', model: 'taxi', spec: '800 cc · 94 km/h', cabin: true, street: true, paint: [0.62, 0.61, 0.58],
    blurb: 'Small, light and quick through the traffic.',
    wheelBase: 2.13, track: 1.32, wheelRadius: 0.28, halfWidth: 0.75, length: 3.45, height: 1.42, mass: 620,
    suspension: { rest: 0.2, stiffness: 85, damping: 12 }, sway: 1,
    topSpeed: 26, launch: 3.7, power: 48, brake: 7.8, reverse: 5,
    grip: { paved: 1.05, road: 0.9, dirt: 0.66, gravel: 0.56, water: 0.4 },
    driftGrip: 0.36, minRadius: 4.3, steerSpeed: 4.9, highSpeedSteer: 0.84,
    maxLean: 0, gears: [7, 13, 19, 28], idleHz: 18, revHz: 72, tone: 1.05,
    view: { back: 5.1, up: 1.95, look: 1.15, eye: 1.18, front: 0.82 },
  },
  micro: {
    label: 'Microbus', model: 'micro', spec: '2.5 l · 83 km/h', cabin: true, street: true, paint: [0.6, 0.6, 0.56],
    blurb: 'Tall and heavy. Brake early.',
    wheelBase: 2.95, track: 1.48, wheelRadius: 0.33, halfWidth: 0.86, length: 4.7, height: 1.92, mass: 1100,
    suspension: { rest: 0.22, stiffness: 65, damping: 9.5 }, sway: 1.5,
    topSpeed: 23, launch: 3.0, power: 38, brake: 6.8, reverse: 4.5,
    grip: { paved: 0.95, road: 0.82, dirt: 0.62, gravel: 0.54, water: 0.42 },
    driftGrip: 0.38, minRadius: 5.6, steerSpeed: 4.0, highSpeedSteer: 0.78,
    maxLean: 0, gears: [6, 11, 17, 25], idleHz: 15, revHz: 62, tone: 0.72,
    view: { back: 6.5, up: 2.7, look: 1.6, eye: 1.5, front: 1.98 },
  },
  truck: {
    label: 'Truck', model: 'truck', spec: '3.9 l · 68 km/h', cabin: true, street: true, paint: [0.5, 0.13, 0.03],
    blurb: 'Slow to start and slow to stop. Everything else moves aside.',
    wheelBase: 3.45, track: 1.64, wheelRadius: 0.42, halfWidth: 1.02, length: 5.5, height: 2.2, mass: 2400,
    suspension: { rest: 0.24, stiffness: 75, damping: 13 }, sway: 1.1,
    topSpeed: 19, launch: 2.4, power: 25, brake: 5.8, reverse: 4,
    grip: { paved: 0.9, road: 0.82, dirt: 0.7, gravel: 0.62, water: 0.5 },
    driftGrip: 0.45, minRadius: 6.8, steerSpeed: 3.5, highSpeedSteer: 0.72,
    maxLean: 0, gears: [4, 8, 13, 21], idleHz: 12, revHz: 50, tone: 0.58,
    view: { back: 7.8, up: 3.2, look: 1.85, eye: 1.8, front: 2.3 },
  },
};

// Extra rolling resistance in m/s² per surface.
export const SURFACE_DRAG = { paved: 0.18, road: 0.25, dirt: 0.7, gravel: 1.3, water: 4.2, packed: 0.35, snow: 2.1, ice: 0.12 };

// Snow, for every vehicle in proportion to its grip on a dirt road; four driven wheels help the jeep.
for (const [id, { grip }] of Object.entries(VEHICLES)) {
  const k = id === 'jeep' ? 1 : 0.94;
  Object.assign(grip, { packed: grip.road * 0.82 * k, snow: grip.road * 0.68 * k, ice: grip.road * 0.34 * k });
}
