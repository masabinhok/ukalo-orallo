// People, cows and dogs in the open world.
// Usage: node scripts/street-check.mjs [animals|dogs|walk] [picture.jpg]
import { openGame } from './lib-browser.mjs';

const [part = 'animals', picture] = process.argv.slice(2);
const { page, errors, close } = await openGame({ query: '?play&level=kathmandu&quality=low&mode=open', width: 1280, height: 720 });
await page.waitForFunction(() => window.__ready && window.__game.open, null, { timeout: 60000 });
let ok = true;
const check = (good, what, more) => { ok &&= !!good; console.log(good ? 'ok' : 'FAILED', what, JSON.stringify(more)); };
await page.evaluate(() => {
  const g = window.__game, o = g.open; g.frozen = true;
  window.S = { throttle: 0, brake: 0, steer: 0, drift: false, run: false, horn: false, fire: false, aim: false, lookX: 0, lookY: 0, walk: 0 }; g.input.script = () => window.S;
  window.wide = (x, z, half = 3.3) => o.streets.nearest(x, z, (n) => n.street.half > half && n.street.half < half + 2.5 && n.links.length === 2 && !o.combat.quiet(n.x, n.z));
  window.stand = (n, dx = 0, dz = 0) => { g.level.tick(n); o.walker.place(n.x + dx, g.level.terrain.heightAt(n.x + dx, n.z + dz) + 0.05, n.z + dz); g.simulate(0.2); };
  window.empty = () => { o.crowd.count = o.traffic.count = 0; o.animals.wanted = { cow: 0, dog: 0 }; o.crowd.refresh(); o.traffic.refresh(); for (const a of [...o.animals.list]) o.animals.remove(a); };
  // One-way streets run towards higher numbers.
  window.on = (n) => n.links.map((l) => l.to).sort((a, b) => b.id - a.id)[0];
  window.course = (n) => { const m = window.on(n); return Math.atan2(m.x - n.x, m.z - n.z); };
});

if (part === 'animals') {
  // Traffic passes a cow without touching it, on either side of the road.
  const passed = await page.evaluate(() => {
    const g = window.__game, o = g.open, out = []; window.empty();
    for (const [x, z, off, half] of [[230, -1010, 1.4, 3.3], [-560, 420, 0.2, 4], [900, -900, -1.2, 3.3], [230, -1010, 1.6, 5]]) for (const kind of ['taxi', 'scooter_rider', 'truck']) {
      const n = window.wide(x, z, half), yaw = window.course(n), c = Math.cos(yaw), s = Math.sin(yaw); window.stand(n, c * -12, s * 12); for (const q of [...o.animals.list]) o.animals.remove(q); const a = o.animals.add('cow', n.x + c * off, n.z - s * off, yaw + 0.3); a.kept = true; a.timer = 999; a.body.resting = true;
      // From far enough back along the street.
      let from = n, last = window.on(n), d = 0; while (d < 28 && from.links.length > 1) { const p = from.links.map((l) => l.to).find((q) => q !== last && q.street === n.street); if (!p) break; d += Math.hypot(p.x - from.x, p.z - from.z); last = from; from = p; }
      const h = Math.atan2(last.x - from.x, last.z - from.z), v = o.traffic.add(kind, from.x + Math.cos(h) * 1.4, from.z - Math.sin(h) * 1.4, h, [0.5, 0.1, 0.1], false); Object.assign(v, { from, to: last, top: 7, wait: 0 }); o.traffic.moving.push(v);
      let gap = 99, t = 0, past = false; const start = a.position.clone();
      while (t < 40 && !past && o.traffic.fleet.items.has(v)) { g.simulate(0.1); t += 0.1; const dx = a.position.x - v.position.x, dz = a.position.z - v.position.z, vs = Math.sin(v.yaw), vc = Math.cos(v.yaw); for (const k of [-0.9, 0, 0.9]) { const x = dx + Math.sin(a.body.yaw) * k, z = dz + Math.cos(a.body.yaw) * k; gap = Math.min(gap, Math.hypot(Math.max(0, Math.abs(x * vs + z * vc) - v.size.length / 2), Math.max(0, Math.abs(x * vc - z * vs) - v.size.width / 2)) - 0.3); } past = (v.position.x - a.position.x) * s + (v.position.z - a.position.z) * c > 4; }
      out.push({ kind, half: +n.street.half.toFixed(1), off, run: +d.toFixed(0), seconds: +t.toFixed(1), gap: +gap.toFixed(2), past, by: v.by, round: v.wait, moved: +a.position.distanceTo(start).toFixed(1) });
      if (o.traffic.fleet.items.has(v)) o.traffic.remove(v);
    }
    return out;
  });
  for (const r of passed) check(r.past && r.gap > -0.05, `a ${r.kind} goes round a cow`, r);
  // Riding into one: the rider falls, the cow walks away. Shots do nothing.
  const crash = await page.evaluate(() => {
    const g = window.__game, o = g.open; window.empty(); const n = window.wide(230, -1010, 5), yaw = window.course(n), s = Math.sin(yaw), c = Math.cos(yaw); g.level.tick(n); g.respawn({ x: n.x - s * 25, z: n.z - c * 25, yaw }); window.stand({ x: n.x - s * 25 + c, z: n.z - c * 25 - s }); o.action('use'); g.simulate(0.3);
    const a = o.animals.add('cow', n.x, n.z, yaw + 1.4); a.kept = true; a.timer = 99; let t = 0, top = 0; window.S.throttle = 1; while (t < 7 && o.downed <= 0) { const v = g.vehicle.position; window.S.steer = Math.max(-0.4, Math.min(0.4, Math.atan2(Math.sin(Math.atan2(a.position.x - v.x, a.position.z - v.z) - g.vehicleYaw), Math.cos(Math.atan2(a.position.x - v.x, a.position.z - v.z) - g.vehicleYaw)) * 2)); g.simulate(0.05); t += 0.05; top = Math.max(top, g.vehicle.speed); } window.S.throttle = 0; window.S.steer = 0;
    const out = { thrown: o.downed > 0, speed: +top.toFixed(1), health: Math.round(o.combat.health), wanted: o.combat.wanted }; out.from = +Math.hypot(a.position.x - g.vehicle.position.x, a.position.z - g.vehicle.position.z).toFixed(1); out.mode = a.mode; const at = a.position.clone(); g.simulate(4); out.shut = a.shut; out.head = +a.heading.toFixed(1); out.yaw = +a.body.yaw.toFixed(1); out.cowWalked = +a.position.distanceTo(at).toFixed(1); out.list = o.animals.list.includes(a); return out;
  });
  check(crash.thrown && crash.list && crash.cowWalked > 0.5 && crash.wanted === 0, 'riding into a cow', crash);
}
if (part === 'dogs') {
  const r = await page.evaluate(() => {
    const g = window.__game, o = g.open, out = []; window.empty(); const n = window.wide(230, -1010, 5), yaw = window.course(n), s = Math.sin(yaw), c = Math.cos(yaw); g.level.tick(n); g.respawn({ x: n.x - s * 30, z: n.z - c * 30, yaw }); window.stand({ x: n.x - s * 30 + c, z: n.z - c * 30 - s }); o.action('use'); g.simulate(0.3);
    for (const [off, turn, rest] of [[0, 0, false], [0.3, 1.5, true], [-0.2, 3, false], [0, 1, true]]) {
      for (const q of [...o.animals.list]) o.animals.remove(q); g.respawn({ x: n.x - s * 30, z: n.z - c * 30, yaw }); g.simulate(0.2); const d = o.animals.add('dog', n.x + c * off, n.z - s * off, yaw + turn); d.kept = true; d.timer = 99; d.body.resting = rest; d.body.rest = rest ? 1 : 0;
      let gap = 99, t = 0, v = 0; window.S.throttle = 1; while (t < 5) { g.simulate(0.05); t += 0.05; const m = g.vehicle.position, dx = d.position.x - m.x, dz = d.position.z - m.z, y = g.vehicleYaw; v = Math.max(v, g.vehicle.speed); gap = Math.min(gap, Math.hypot(Math.max(0, Math.abs(dx * Math.sin(y) + dz * Math.cos(y)) - 0.95), Math.max(0, Math.abs(dx * Math.cos(y) - dz * Math.sin(y)) - 0.35))); if ((m.x - n.x) * s + (m.z - n.z) * c > 4) break; } window.S.throttle = 0;
      out.push({ speed: +v.toFixed(1), gap: +gap.toFixed(2), rest });
    }
    return out;
  });
  for (const e of r) check(e.gap > 0.1 && e.speed > 8, 'a dog jumps clear', e);
  // A minute of ordinary street life.
  const life = await page.evaluate(() => {
    const g = window.__game, o = g.open; o.crowd.count = 30; o.traffic.count = 14; o.animals.wanted = { cow: 5, dog: 7 }; window.stand(window.wide(-560, 420)); o.action('use'); g.simulate(0.5); let most = 0, walled = 0, seen = 0, touched = 0;
    for (let i = 0; i < 100; i++) { g.simulate(0.4); most = Math.max(most, o.animals.list.length); for (const a of o.animals.list) { seen++; if (g.level.terrain.maskAt(a.position.x, a.position.z).road < 0.5) walled++; if (a.kind === 'cow') for (const v of o.traffic.moving) if (Math.hypot(v.position.x - a.position.x, v.position.z - a.position.z) < 0.8) touched++; } }
    return { most, seen, walled, touched, stuck: o.traffic.moving.filter((v) => v.wait > 8).length, bad: o.animals.list.some((a) => !Number.isFinite(a.position.x + a.position.y)) };
  });
  check(life.most >= 8 && !life.bad && life.touched === 0 && life.stuck < 3, 'street life', life);
}
if (part === 'walk') {
  // While a foot carries, it stays where it is on the ground, and soles do not sink in.
  const r = await page.evaluate(() => {
    const g = window.__game, o = g.open; window.empty(); const p = o.player, out = [];
    for (const v of [1.2, 1.7, 2.8, 5.4]) {
      Object.assign(p, { speed: v, air: 0, act: null, weapon: null, aiming: false, yaw: 0 }); p.position.set(0, 0, 0); p.shown.set(0, 0, 0); for (let i = 0; i < 120; i++) { p.animate(1 / 60); }
      let slip = 0, n = 0, low = 9, prev = null; const sole = p.position.clone();
      for (let i = 0; i < 240; i++) { p.animate(1 / 60); p.shown.z += v / 60; p.solve(); const feet = [[11, 0.12], [11, -0.06], [12, 0.12], [12, -0.06]].map(([b, z]) => sole.clone().set(b === 12 ? -0.092 : 0.092, 0, z).applyMatrix4(p.bones[b])); for (const f of feet) low = Math.min(low, f.y); const k = feet.reduce((m, f, j) => (f.y < feet[m].y ? j : m), 0); if (prev && prev.k === k && feet[k].y < 0.012) { slip += Math.abs(feet[k].z - prev.z); n++; } prev = { k, z: feet[k].z }; }
      out.push({ speed: v, slip: +((slip / n) * 60).toFixed(2), low: +low.toFixed(3) });
    }
    return out;
  });
  for (const e of r) check(e.slip < 0.3 * e.speed && e.low > -0.06, 'feet hold the ground', e);
}
if (picture) {
  await page.evaluate((part) => {
    const g = window.__game, o = g.open; window.empty(); const n = window.wide(230, -1010, 4), yaw = window.course(n), s = Math.sin(yaw), c = Math.cos(yaw); o.day.day = 0; o.setHour(10);
    if (!o.onFoot) o.action('use'); window.stand(n, -s * 5, -c * 5);
    const at = (kind, f, l, turn, extra = {}) => { const q = o.crowd.add(kind, n.x + s * f + c * l, n.z + c * f - s * l, { yaw: yaw + turn }); q.mode = 'idle'; q.timer = 99; q.person.act = null; Object.assign(q.person, extra); return q; };
    ['man', 'sari', 'puffer', 'topi', 'woman', 'police', 'jacket'].forEach((k, i) => at(k, 0, 2.4 - i * 0.8, Math.PI + (i - 3) * 0.12, i === 1 ? { act: 'talk' } : {}));
    if (part !== 'walk') { const a = o.animals.add('cow', n.x + s * 4 + c * 2.6, n.z + c * 4 - s * 2.6, yaw + 2.4), b = o.animals.add('cow', n.x + s * 6 - c * 2, n.z + c * 6 + s * 2, yaw - 1.9), d = o.animals.add('dog', n.x - s * 0.8 - c * 1.2, n.z - c * 0.8 + s * 1.2, yaw + 2.2); for (const q of [a, b, d]) { q.kept = true; q.timer = 99; } b.body.resting = true; }
    if (part === 'walk') for (const q of o.crowd.list) { q.mode = 'walk'; q.fixed = true; }
    g.simulate(part === 'walk' ? 0.7 : 2.5); o.player.hidden = true; g.frozen = true; const cam = g.engine.camera; g.engine.camera.fov = 42; cam.updateProjectionMatrix();
    cam.position.set(n.x - s * 4.6, g.level.terrain.heightAt(n.x, n.z) + 1.55, n.z - c * 4.6); cam.lookAt(n.x + s * 3, g.level.terrain.heightAt(n.x, n.z) + 0.85, n.z + c * 3); cam.updateMatrixWorld(); o.bodies.update(cam, 1); g.engine.render(0.016);
  }, part);
  await page.screenshot({ path: picture, type: 'jpeg', quality: 88 });
}
if (errors.length) { ok = false; console.log(errors.slice(0, 5)); }
await close();
process.exit(ok ? 0 : 1);
