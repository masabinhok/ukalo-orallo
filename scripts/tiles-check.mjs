// Rides out of the middle of Kathmandu into every corner of the map and looks whether the city is there in time.
// Usage: node scripts/tiles-check.mjs [picture.jpg]
import { openGame, shot } from './lib-browser.mjs';

const [picture] = process.argv.slice(2);
const { page, errors, close } = await openGame({ query: '?play&level=kathmandu&quality=low&mode=open', width: 1280, height: 720 });
await page.waitForFunction(() => window.__ready && window.__game.open, null, { timeout: 60000 });
let ok = true;
const check = (good, what, more) => { ok &&= good; console.log(good ? 'ok' : 'FAILED', what, JSON.stringify(more)); };
const start = await page.evaluate(() => { const { data, terrain, tiles, streets } = window.__game.level; return { n: data.n, size: terrain.size, tiles: tiles.tiles.length, ready: tiles.tiles.filter((t) => t.state === 'ready').length, nodes: streets.nodes.length }; });
check(start.size === 6144 && start.tiles === 20 && start.ready < 20, 'the map is 6 km wide and starts with a part of it', start);

for (const [name, x, z] of [['south, Patan', 300, 2700], ['north-west', -2700, -2700], ['east', 2750, 900]]) {
  const r = await page.evaluate(async ([x, z]) => {
    const g = window.__game, o = g.open, { level } = g, { terrain, tiles, streets, buildings } = level, len = Math.hypot(x, z) || 1;
    // From 1500 m further in, as a rider at 20 m/s comes along: does the ground change below them?
    g.frozen = true;
    let late = 0, worst = 0, t = 0;
    for (let d = 1500; d >= 0; d -= 10) {
      const p = { x: x - (x / len) * d, y: 0, z: z - (z / len) * d };
      level.tick(p);
      // A rider at 20 m/s gives 30 frames of work to these 10 m; three must do.
      for (let i = 0; i < 3; i++) { tiles.update(0.17, p); await new Promise((q) => setTimeout(q, 7)); t += 7; }
      if (!tiles.ready(p)) late = Math.max(late, d);
      worst = Math.max(worst, tiles.jobs.length);
    }
    for (let i = 0; i < 400 && !tiles.ready({ x, z }, 700); i++) { tiles.update(0.5, { x, z }); await new Promise((q) => setTimeout(q, 10)); }
    const n = streets.nearest(x, z, (q) => q.street.half > 2.4 && q.links.length > 1), m = n.links[0].to, yaw = Math.atan2(m.x - n.x, m.z - n.z);
    g.respawn({ x: n.x, z: n.z, yaw }); o.walker.place(n.x + 1, g.vehicle.position.y + 0.2, n.z); g.physics.world.step(); g.simulate(1.5);
    // The solid ground is where the picture shows it.
    let same = 0, seen = 0;
    for (const q of streets.around(n.x, n.z, 260)) {
      const h = terrain.heightAt(q.x, q.z), hit = g.physics.world.castRay({ origin: { x: q.x, y: h + 3, z: q.z }, dir: { x: 0, y: -1, z: 0 } }, 8, true, undefined, undefined, undefined, g.vehicle.body);
      if (hit) { seen++; if (Math.abs(3 - hit.timeOfImpact) < 0.1) same++; }
    }
    const houses = [...buildings.blocks.values()].filter((b) => Math.hypot(b.cx - n.x, b.cz - n.z) < 400).reduce((s, b) => s + b.list.length, 0), y = o.position.y - terrain.heightAt(o.position.x, o.position.z);
    return { late, ready: tiles.tiles.filter((q) => q.state === 'ready').length, houses, y: +y.toFixed(2), road: +terrain.maskAt(n.x, n.z).road.toFixed(1), solid: +(same / seen).toFixed(2), at: [Math.round(n.x), Math.round(n.z), +yaw.toFixed(2)] };
  }, [x, z]).catch((e) => ({ error: e.message.slice(0, 400) }));
  check(r.late === 0 && r.houses > 60 && Math.abs(r.y) < 0.6 && r.road < 8 && r.solid > 0.9, name, r);
}
if (picture) { await page.evaluate(() => { window.__game.frozen = false; }); await page.waitForTimeout(3000); await shot(page, picture); }
check(errors.length === 0, 'no errors in the console', errors.slice(0, 4));
await close();
process.exit(ok ? 0 : 1);
