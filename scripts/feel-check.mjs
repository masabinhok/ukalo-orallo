// Measures how walking, jumping, and getting on and off feel. Usage: node scripts/feel-check.mjs [picture folder]
import { openGame } from './lib-browser.mjs';

const [dir] = process.argv.slice(2);
const { page, errors, close } = await openGame({ query: '?play&level=kathmandu&quality=low&mode=open', width: 960, height: 540 });
await page.waitForFunction(() => window.__ready && window.__game.open, null, { timeout: 60000 });
let ok = true;
const check = (good, what, more) => { ok &&= good; console.log(good ? 'ok' : 'FAILED', what, JSON.stringify(more)); };
await page.evaluate(() => { const g = window.__game, o = g.open; window.S = { throttle: 0, brake: 0, steer: 0, drift: false, run: false, horn: false, fire: false, aim: false, lookX: 0, lookY: 0, walk: 0 }; g.input.script = () => window.S; o.crowd.count = o.traffic.count = 0; o.crowd.refresh(); o.traffic.refresh(); g.frozen = true; });
let r = await page.evaluate(() => {
  const g = window.__game, o = g.open, w = o.walker, n = o.streets.nearest(-960, -560, (q) => q.street.half > 2.5 && q.links.length > 1), m = n.links[0].to, tick = () => g.simulate(1 / 60), v = () => Math.hypot(w.velocity.x, w.velocity.z), out = {};
  g.level.tick(n); w.place(n.x, g.level.terrain.heightAt(n.x, n.z) + 0.05, n.z); o.camera.yaw = Math.atan2(m.x - n.x, m.z - n.z); g.simulate(0.3);
  window.S.throttle = 1; window.S.run = true; let t = 0; while (v() < 4.9 && t < 3) { tick(); t += 1 / 60; } out.start = +t.toFixed(2);
  window.S.throttle = 0; t = 0; const p = w.position.clone(); while (v() > 0.3 && t < 3) { tick(); t += 1 / 60; } out.stop = +t.toFixed(2); out.slide = +p.distanceTo(w.position).toFixed(2);
  g.simulate(0.3); const y = w.position.y; let top = 0; t = 0; window.S.drift = true; do { tick(); t += 1 / 60; top = Math.max(top, w.position.y - y); } while (t < 0.1 || (!w.grounded && t < 2)); window.S.drift = false; out.jump = +top.toFixed(2); out.air = +t.toFixed(2);
  return out;
});
check(r.start > 0.2 && r.start < 0.6 && r.stop < 0.35 && r.slide < 0.7 && r.jump > 0.7 && r.jump < 1.2 && r.air < 0.85, 'start, stop and jump', r);

// A run of a few hundred metres through lanes and corners, close to the walls.
r = await page.evaluate(() => {
  const g = window.__game, o = g.open, w = o.walker, s = o.streets, a = s.nearest(-960, -560), b = s.nearest(-1230, -420), path = s.route(a, b); let stuck = 0, i = 0, t = 0, still = 0, where = [];
  g.level.tick(a); w.place(a.x, g.level.terrain.heightAt(a.x, a.z) + 0.05, a.z); window.S.throttle = 1; window.S.run = true;
  while (i < path.length && t < 240) {
    const n = path[i], q = path[Math.max(0, i - 1)], h = Math.atan2(n.x - q.x, n.z - q.z), side = (i % 24 < 12 ? 1 : -1) * Math.max(0, n.street.half - 0.3), open = o.free({ x: n.x, y: w.position.y + 0.9, z: n.z }, { x: n.x + Math.cos(h) * side * 1.3, y: w.position.y + 0.9, z: n.z - Math.sin(h) * side * 1.3 }) === 1, x = n.x + (open ? Math.cos(h) * side : 0), z = n.z - (open ? Math.sin(h) * side : 0);
    if (Math.hypot(x - w.position.x, z - w.position.z) < 1.6 || still > 1.5) { if (still > 1.5) { stuck++; where.push([Math.round(n.x), Math.round(n.z), open, +Math.hypot(x - w.position.x, z - w.position.z).toFixed(1), o.combat.quiet(n.x, n.z)]); } i++; still = 0; continue; }
    o.camera.yaw = Math.atan2(x - w.position.x, z - w.position.z); const p = w.position.clone(); g.simulate(0.1); t += 0.1; still = p.distanceTo(w.position) < 0.12 ? still + 0.1 : 0;
  }
  window.S.throttle = 0; window.S.run = false; return { points: path.length, seconds: Math.round(t), pace: +((path.length * 6) / t).toFixed(1), stuck, where: where.slice(0, 5) };
});
check(r.stuck === 0 && r.pace > 4, 'a run through the lanes', r);

// On and off the bike while the picture runs: the camera never jumps.
r = await page.evaluate(async () => {
  const g = window.__game, o = g.open, n = o.streets.nearest(-960, -560, (q) => q.street.half > 2.5 && q.links.length > 1); g.level.tick(n); o.walker.place(n.x, g.level.terrain.heightAt(n.x, n.z) + 0.05, n.z); g.simulate(0.2); g.respawn({ x: o.walker.position.x + 1.6, z: o.walker.position.z, yaw: o.camera.yaw }); g.simulate(0.3); g.frozen = false;
  const frame = () => new Promise(requestAnimationFrame), cam = g.engine.camera, out = {};
  for (let i = 0; i < 12; i++) await frame();
  for (const name of ['on', 'off']) {
    let worst = 0, turn = 0, was = cam.position.clone(), q = cam.quaternion.clone(), start = performance.now(); o.action('use');
    while (performance.now() - start < 1500) { const a = performance.now(); await frame(); const dt = Math.max(1, (performance.now() - a) / 16.7); worst = Math.max(worst, cam.position.distanceTo(was) / dt); turn = Math.max(turn, cam.quaternion.angleTo(q) / dt); was = cam.position.clone(); q = cam.quaternion.clone(); if (o.transit && !window.mid) window.mid = true; }
    out[name] = { foot: o.onFoot, step: +worst.toFixed(2), turn: +turn.toFixed(2), rider: g.visual.rider.visible, armed: !!o.player.weapon };
  }
  return out;
});
check(!r.on.foot && r.on.rider && r.off.foot && !r.off.rider && r.off.armed && r.on.step < 0.5 && r.off.step < 0.5 && r.on.turn < 0.2 && r.off.turn < 0.2, 'getting on and off', r);
if (dir) {
  await page.evaluate(() => { const o = window.__game.open; o.action('use'); });
  for (const k of [1, 2]) { await page.waitForTimeout(120); await page.screenshot({ path: `${dir}/mount-${k}.png` }); }
}
// The gamepad settles on an opponent close to the cross.
r = await page.evaluate(() => {
  const g = window.__game, o = g.open; g.frozen = true; g.simulate(0.2); if (!o.onFoot) o.action('use'); g.simulate(0.3);
  const n = o.streets.nearest(-960, -560, (q) => q.street.half > 2.5 && q.links.length > 1), m = n.links[0].to; o.walker.place(n.x, g.level.terrain.heightAt(n.x, n.z) + 0.05, n.z); g.respawn({ x: n.x - (m.x - n.x) * 2, z: n.z - (m.z - n.z) * 2, yaw: 0 }); o.camera.yaw = Math.atan2(m.x - n.x, m.z - n.z);
  const p = o.walker.position, yaw = o.camera.yaw, c = o.crowd.add('man', p.x + Math.sin(yaw + 0.05) * 9, p.z + Math.cos(yaw + 0.05) * 9, { role: 'enemy', hp: 900 }); c.awake = false;
  const eye = g.engine.camera.position; window.S.pad = true; window.S.aim = true; const live = (n) => { for (let i = 0; i < n; i++) { g.simulate(1 / 60); o.frame(1 / 60, 1); } }; live(40); const off = Math.abs(Math.atan2(c.person.position.x - eye.x, c.person.position.z - eye.z) - o.camera.yaw);
  window.S.pad = false; const y = o.camera.yaw = yaw; live(24); const mouse = Math.abs(o.camera.yaw - y); window.S.aim = false; o.crowd.remove(c); return { pad: +off.toFixed(3), mouse: +mouse.toFixed(3) };
});
check(r.pad < 0.02 && r.mouse === 0, 'aim help for the gamepad only', r);
if (errors.length) { ok = false; console.log([...new Set(errors)].slice(0, 4)); }
await close();
process.exit(ok ? 0 : 1);
