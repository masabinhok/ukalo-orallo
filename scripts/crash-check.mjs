// Crashes into vehicles, riders and walls, and gets run over. Usage: node scripts/crash-check.mjs [picture.jpg]
import sharp from 'sharp';
import { openGame } from './lib-browser.mjs';

const { page, errors, close } = await openGame({ query: '?play&level=kathmandu&quality=high&mode=open', width: 1200, height: 675 });
await page.waitForFunction(() => window.__ready && window.__game.open, null, { timeout: 60000 });
let ok = true;
const check = (good, what, more) => { ok &&= good; console.log(good ? 'ok' : 'FAILED', what, JSON.stringify(more)); };
await page.evaluate(() => {
  const g = window.__game, o = g.open; g.frozen = true;
  window.S = { throttle: 0, brake: 0, steer: 0, drift: false, run: false, horn: false, fire: false, aim: false, lookX: 0, lookY: 0, walk: 0 };
  g.input.script = () => window.S;
  o.crowd.count = o.traffic.count = 0;
  window.lane = () => Math.min(o.streets.nearest(window.at(8).x, window.at(8).z).street.half * 0.46, 3.6);
  // A long straight street, and the place for everything along it.
  const n = o.streets.nodes.find((q) => q.street.half > 3.4 && q.street.paving > 0 && q.links.some((l) => { let a = q, b = l.to; const h = Math.atan2(b.x - a.x, b.z - a.z); for (let i = 0; i < 16; i++) { const c = b.links.map((k) => k.to).find((x) => x !== a && x.street === b.street); if (!c || Math.abs(Math.sin(Math.atan2(c.x - b.x, c.z - b.z) - h)) > 0.06) return false; a = b; b = c; } window.dir = h; return true; }) && !o.combat.quiet(q.x, q.z) && !o.combat.quiet(q.x + Math.sin(window.dir) * 45, q.z + Math.cos(window.dir) * 45) && Math.abs(q.x) < 1500 && Math.abs(q.z) < 1500);
  window.at = (d, side = 0) => ({ x: n.x + Math.sin(window.dir) * d + Math.cos(window.dir) * side, z: n.z + Math.cos(window.dir) * d - Math.sin(window.dir) * side });
  window.clean = () => { for (const v of [...o.traffic.fleet.items]) o.traffic.remove(v); for (const c of [...o.crowd.list]) o.crowd.remove(c); o.combat.clearWanted(); o.combat.health = 100; o.combat.dead = 0; o.downed = 0; o.player.fallen = false; o.crashes.repair(); };
  /** Rides from the start of the street at a speed; `side` shifts the line. */
  window.ride = (speed, side = 0) => {
    const p = window.at(0, side); g.level.tick(p); g.respawn({ ...p, yaw: window.dir }); o.walker.place(p.x + 1, g.level.terrain.heightAt(p.x, p.z) + 0.1, p.z); g.simulate(0.2); if (o.onFoot) o.action('use');
    g.vehicle.down = 0; g.vehicle.body.setLinvel({ x: Math.sin(window.dir) * speed, y: 0, z: Math.cos(window.dir) * speed }, true); g.vehicle.velocity.set(Math.sin(window.dir) * speed, 0, Math.cos(window.dir) * speed); window.S.throttle = 0.6;
  };
  window.put = (kind, d, side = 0, turn = 0) => { const p = window.at(d, side), v = o.traffic.add(kind, p.x, p.z, window.dir + turn, [0.5, 0.05, 0.03], false); Object.assign(v, { from: o.streets.nearest(p.x, p.z), top: 6, wait: 0, x0: p.x, z0: p.z }); v.to = v.from.links.map((l) => l.to).sort((a, b) => Math.cos(Math.atan2(b.x - v.from.x, b.z - v.from.z) - window.dir) - Math.cos(Math.atan2(a.x - v.from.x, a.z - v.from.z) - window.dir))[0]; return v; };
  window.moved = (v) => +Math.hypot(v.position.x - v.x0, v.position.z - v.z0).toFixed(1);
});
const run = (fn) => page.evaluate(fn);

let r = await run(() => { const o = window.__game.open; window.clean(); window.ride(14); const v = window.put('taxi', 16, 0, 1.57); window.__game.simulate(2.2); window.S.throttle = 0; return { thrown: o.onFoot, health: Math.round(o.combat.health), shoved: window.moved(v), dent: v.dent?.[3].toFixed(2), bike: Math.round(o.crashes.damage), lies: window.__game.vehicle.lean.toFixed(1), taxi: Math.round(v.hp) }; });
check(r.thrown && r.health < 95 && r.health > 20 && r.shoved > 0.4 && r.dent > 0.05 && r.bike > 5 && Math.abs(r.lies) > 1, 'a hard crash into a taxi', r);
if (process.argv[2]) {
  await run(() => { const g = window.__game; g.frozen = false; window.__game.open.camera.yaw = window.dir; window.__game.open.camera.pitch = -0.25; });
  await page.waitForTimeout(350);
  await sharp(await page.screenshot()).jpeg({ quality: 85 }).toFile(process.argv[2]);
  await run(() => { window.__game.frozen = true; });
}
r = await run(() => { const o = window.__game.open; window.__game.simulate(3); return { up: !o.player.fallen, control: !(o.downed > 0), y: +(o.walker.position.y - window.__game.level.terrain.heightAt(o.walker.position.x, o.walker.position.z)).toFixed(2) }; });
check(r.up && r.control && Math.abs(r.y) < 0.4, 'the player gets up again', r);
r = await run(() => { const o = window.__game.open; window.clean(); window.ride(5); window.S.throttle = 0; const v = window.put('taxi', 9, 0, 1.57); window.__game.simulate(2.5); return { riding: !o.onFoot, health: o.combat.health, bike: +o.crashes.damage.toFixed(1) }; });
check(r.riding && r.health === 100, 'a light bump only shakes', r);
r = await run(() => { const o = window.__game.open; window.clean(); window.ride(12); const v = window.put('scooter_rider', 14); window.__game.simulate(1.6); window.S.throttle = 0; const c = o.crowd.list.find((c) => c.person.kind === 'jacket'), first = c?.mode, tilt = +Math.abs(new v.position.constructor(0, 1, 0).applyQuaternion(v.quaternion ?? { x: 0, y: 0, z: 0, w: 1 }).y).toFixed(2); window.__game.simulate(4); return { kind: v.kind, first, then: c?.mode, role: c?.role, tilt, shoved: window.moved(v), wanted: +o.combat.heat.toFixed(2) }; });
check(r.kind === 'scooter' && ['dazed', 'down'].includes(r.first) && r.shoved > 1 && r.tilt < 0.5, 'a rider is knocked off', r);
r = await run(() => { const o = window.__game.open; let on = 0, left = 0, hung = 0; for (let i = 0; i < 6; i++) { window.clean(); window.ride(9); const v = window.put(['taxi', 'micro', 'truck'][i % 3], 12); window.__game.simulate(1.5); window.S.throttle = 0; window.__game.simulate(9); if (o.traffic.moving.includes(v)) on++; else if (v.empty) left++; else hung++; } return { on, left, hung }; });
check(r.hung === 0 && r.on > 0, 'struck cars drive on or are left', r);
r = await run(() => { const o = window.__game.open; window.clean(); window.ride(0); window.__game.simulate(0.3); if (!o.onFoot) o.action('use'); const p = window.at(12, window.lane()); o.walker.place(p.x, o.walker.position.y, p.z); const v = window.put('micro', 6.5, window.lane()); o.traffic.moving.push(v); v.top = 9; v.push = 0; for (let i = 0; i < 60; i++) { v.speed = 8; v.yaw = window.dir; window.__game.simulate(1 / 60); if (o.downed > 0) break; } return { down: o.downed > 0, health: Math.round(o.combat.health) }; });
check(r.down && r.health < 90 && r.health > 30, 'a fast bus knocks the player down', r);
r = await run(() => { const g = window.__game, o = g.open; window.clean(); const m = o.streets.nearest(0, 0), h = g.level.data.holy.find((h) => o.streets.nearest(h.x, h.z) && Math.hypot(o.streets.nearest(h.x, h.z).x - h.x, o.streets.nearest(h.x, h.z).z - h.z) < 12), n = o.streets.nearest(h.x, h.z); g.level.tick(n); g.respawn({ x: n.x, z: n.z, yaw: 0 }); o.walker.place(n.x + 1, g.level.terrain.heightAt(n.x, n.z) + 0.1, n.z); g.simulate(0.2); if (o.onFoot) o.action('use'); const v = o.traffic.add('scooter_rider', n.x, n.z + 4, 0, [0.1, 0.1, 0.1], false); Object.assign(v, { from: n, to: n.links[0].to, top: 0, wait: 0 }); g.vehicle.body.setLinvel({ x: 0, y: 0, z: 9 }, true); g.vehicle.velocity.set(0, 0, 9); g.simulate(1.5); return { quiet: o.combat.isQuiet, rider: v.kind, riding: !o.onFoot, health: o.combat.health }; });
check(r.quiet && r.rider === 'scooter_rider' && r.riding && r.health === 100, 'nobody is hurt beside a temple', r);
r = await run(() => { const o = window.__game.open; o.crashes.damage = 80; o.purse.money = 5000; const s = o.story.shops.find((s) => s.id === 'paint'); o.story.shop = s; const price = o.story.goods(s).items[0].price, done = o.story.buy('fix'); return { price, done, damage: o.crashes.damage, money: o.purse.money }; });
check(r.done && r.damage === 0 && r.money === 5000 - r.price, 'the workshop repairs', r);
if (errors.length) { ok = false; console.log([...new Set(errors)].slice(0, 4)); }
await close();
process.exit(ok ? 0 : 1);
