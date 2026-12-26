// Durbar Square: the temples can be climbed, nobody can be hurt there, and no job leads there.
// Usage: node scripts/square-check.mjs [picture.jpg]
import { openGame } from './lib-browser.mjs';

const [picture] = process.argv.slice(2);
const { page, errors, close } = await openGame({ query: '?play&level=kathmandu&quality=low&mode=open', width: 1280, height: 720 });
await page.waitForFunction(() => window.__ready && window.__game.open, null, { timeout: 60000 });
let ok = true;
const check = (good, what, more) => { ok &&= !!good; console.log(good ? 'ok' : 'FAILED', what, JSON.stringify(more)); };
await page.evaluate(() => {
  const g = window.__game, o = g.open; g.frozen = true;
  window.S = { throttle: 0, brake: 0, steer: 0, drift: false, run: false, horn: false, fire: false, aim: false, lookX: 0, lookY: 0, walk: 0 }; g.input.script = () => window.S;
  o.crowd.count = o.traffic.count = 0; o.animals.wanted = { cow: 0, dog: 0 }; o.crowd.refresh(); o.traffic.refresh(); for (const a of [...o.animals.list]) o.animals.remove(a);
  if (!o.onFoot) o.action('use'); g.simulate(1.5);
  window.stand = (x, z, yaw) => { g.level.tick({ x, z }); o.walker.place(x, g.level.terrain.heightAt(x, z) + 0.05, z, yaw); o.camera.yaw = yaw; o.camera.pitch = 0; g.simulate(0.4); };
});

// Up the nine steps of Maju Dega from the square, and along the arcade of Kasthamandap.
const climb = await page.evaluate(() => {
  const g = window.__game, o = g.open, out = [];
  // From each side that is not blocked by a house or a shelter.
  for (const [name, x, z, side, yaw0, rise] of [['maju_dega', -1412.1, -805.2, 22.5, 2.852, 3.2], ['narayan', -1401.4, -826, 12.8, -1.943, 1.6], ['jagannath', -1308.9, -847.6, 14.7, -0.191, 1.0]]) for (let k = 0; k < 4; k++) {
    const yaw = yaw0 + (k * Math.PI) / 2, s = Math.sin(yaw), c = Math.cos(yaw), far = side / 2 + 2.5, from = [x - s * far, z - c * far];
    window.stand(...from, yaw); const ground = g.level.terrain.heightAt(...from);
    if (Math.abs(o.walker.position.y - ground) > 0.3 || g.level.buildings.blocks && o.floorAt(from[0], ground + 30, from[1]) > ground + 0.5) continue;
    const low = o.walker.position.y; window.S.throttle = 1; g.simulate(7); window.S.throttle = 0; g.simulate(0.4);
    const p = o.walker.position; out.push({ name, k, rise: +(p.y - low).toFixed(2), wanted: rise, left: +Math.hypot(p.x - x, p.z - z).toFixed(1) });
  }
  return out;
});
check(new Set(climb.map((c) => c.name)).size === 3, 'every temple has an open side', climb.length);
for (const c of climb) check(c.rise > c.wanted && c.left > 2, `climbs ${c.name}, stops at its wall`, c);

// Weapons stay away, and blows and shots do nothing.
const calm = await page.evaluate(() => {
  const g = window.__game, o = g.open; window.stand(-1335, -745, 0); o.combat.give?.('pistol', 30); o.purse.weapons.pistol ??= { mag: 12, rounds: 30 }; o.combat.select('pistol'); g.simulate(0.3);
  const c = o.crowd.add('man', -1335, -743.8, { yaw: 3.1 }); c.mode = 'idle'; c.timer = 99; const hp = c.hp, n = o.streets.nodes.filter((q) => g.level.square.has(q.x, q.z)), loud = n.filter((q) => !o.combat.quiet(q.x, q.z)).length;
  window.S.fire = true; g.simulate(1.5); window.S.fire = false; o.combat.hit(c, 80, o.walker.position); const r = { weapon: o.player.weapon, hp: [hp, c.hp], wanted: o.combat.wanted, nodes: n.length, loud }; o.crowd.remove(c); return r;
});
check(!calm.weapon && calm.hp[0] === calm.hp[1] && !calm.wanted && calm.nodes > 5 && calm.loud === 0, 'nobody is hurt', calm);

// The bike rides across the paving and is stopped by a temple.
const ride = await page.evaluate(() => {
  const g = window.__game, o = g.open; g.respawn({ x: -1385, z: -757, yaw: 1.35 }); window.stand(-1385, -755.5, 1.35); o.action('use'); g.simulate(1.6); const from = g.vehicle.position.clone(); window.S.throttle = 0.7; let top = 0; for (let i = 0; i < 24; i++) { g.simulate(0.25); top = Math.max(top, g.vehicle.speed); } window.S.throttle = 0; window.S.brake = 1; for (let i = 0; i < 30 && g.vehicle.speed > 0.3; i++) g.simulate(0.1); window.S.brake = 0;
  const p = g.vehicle.position; return { riding: !o.onFoot, went: +p.distanceTo(from).toFixed(0), top: +top.toFixed(1), y: +(p.y - g.level.terrain.heightAt(p.x, p.z)).toFixed(2) };
});
check(ride.riding && ride.went > 20 && ride.y < 1, 'rides over the square', ride);
if (picture) {
  await page.evaluate(() => { const g = window.__game, o = g.open; o.crowd.count = 30; if (!o.onFoot) o.action('use'); g.simulate(1.5); window.stand(-1372, -780, -2.3); o.crowd.refresh(); g.simulate(4); g.frozen = false; });
  await page.waitForTimeout(1500); await page.screenshot({ path: picture, type: 'jpeg', quality: 86 });
}
if (errors.length) { ok = false; console.log(errors.slice(0, 5)); }
await close();
process.exit(ok ? 0 : 1);
