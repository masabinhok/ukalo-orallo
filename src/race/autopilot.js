/**
 * Follows the level path with plain throttle/brake/steer input, like a careful rider.
 * Used by the automated play-through (`?autopilot`).
 */
export function createAutopilot(game, { pace = 0.68 } = {}) {
  let index = 0, stuck = 0, back = 0;
  return () => {
    const { vehicle, level } = game;
    const { path, closed } = level, n = path.length;
    const at = (i) => path[closed ? ((i % n) + n) % n : Math.min(n - 1, Math.max(0, i))];
    const p = vehicle.position;
    const near = (i) => Math.hypot(at(i)[0] - p.x, at(i)[1] - p.z);
    if (near(index) > 40) {
      let best = Infinity;
      for (let i = 0; i < n; i++) if (near(i) < best) { best = near(i); index = i; }
    }
    while (near(index + 1) <= near(index) && (closed || index < n - 1)) index++;
    if (closed) index %= n;

    const spacing = Math.hypot(at(index + 1)[0] - at(index)[0], at(index + 1)[1] - at(index)[1]) || 4;
    const speed = Math.max(vehicle.speed, 0);
    const heading = (i) => Math.atan2(at(i + 1)[0] - at(i)[0], at(i + 1)[1] - at(i)[1]);
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

    const aim = at(index + Math.max(1, Math.round((4 + speed * 0.5) / spacing)));
    const f = { x: 2 * (vehicle.rotation.x * vehicle.rotation.z + vehicle.rotation.w * vehicle.rotation.y), z: 1 - 2 * (vehicle.rotation.x ** 2 + vehicle.rotation.y ** 2) };
    const error = wrap(Math.atan2(aim[0] - p.x, aim[1] - p.z) - Math.atan2(f.x, f.z));

    // Slow down early enough for the tightest bend within braking distance.
    let limit = vehicle.t.topSpeed;
    const grip = Math.min(vehicle.t.grip.dirt, vehicle.t.grip[vehicle.surface] ?? 1);
    const horizon = Math.ceil((10 + speed * speed * 0.18) / spacing);
    for (let i = 1; i <= horizon; i++) {
      const bend = Math.abs(wrap(heading(index + i + 1) - heading(index + i - 1))) / (2 * spacing);
      const corner = Math.sqrt((grip * 9.81 * pace * (vehicle.t.cabin ? 0.72 : 1)) / Math.max(bend, 1e-3));
      limit = Math.min(limit, Math.sqrt(corner ** 2 + 2 * 3 * Math.max(0, (i - 3) * spacing)));
    }
    // A car needs more room than a bike: off the line or off the course it goes slowly.
    if (vehicle.t.cabin) limit = Math.min(limit, 5 + 14 * Math.max(0, 1 - Math.abs(error) * 1.6) + (near(index) < 2 ? 12 : 0));
    else if (near(index) > 4) limit = Math.min(limit, 9);
    // Nose against a wall: back out with the wheels turned the other way.
    if (vehicle.t.cabin) {
      stuck = Math.abs(vehicle.speed) < 0.4 && game.race?.state !== 'countdown' ? stuck + 1 : 0;
      if (stuck > 60) { stuck = 0; back = 110; }
      if (back-- > 0) return { throttle: 0, brake: 1, steer: error > 0 ? -1 : 1, drift: false };
    }
    return { throttle: speed < limit ? 1 : 0, brake: speed > limit * 1.12 ? 1 : 0, steer: Math.max(-1, Math.min(1, error * (vehicle.t.cabin ? 2.2 : 3.2))), drift: false };
  };
}
