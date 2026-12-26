// Cars, police jeeps, street races and flanking in the open world.
// Usage: node scripts/drive-check.mjs [cars|police|flank|race:0|race:1|race:2] [picture.jpg]
import { openGame } from './lib-browser.mjs';

const [part = 'cars', picture] = process.argv.slice(2);
const { page, errors, close } = await openGame({ query: '?play&level=kathmandu&quality=low&mode=open', width: 960, height: 540 });
await page.waitForFunction(() => window.__ready && window.__game.open, null, { timeout: 60000 });
let ok = true;
const check = (good, what, more) => { ok &&= !!good; console.log(good ? 'ok' : 'FAILED', what, JSON.stringify(more)); };
await page.evaluate(() => {
  const g = window.__game, o = g.open; g.frozen = true;
  window.S = { throttle: 0, brake: 0, steer: 0, drift: false, run: false, horn: false, fire: false, aim: false, lookX: 0, lookY: 0, walk: 0 }; g.input.script = () => window.S;
  window.wide = (x, z, half = 3.3) => o.streets.nearest(x, z, (n) => n.street.half > half && n.links.length > 1 && !o.combat.quiet(n.x, n.z));
  window.stand = (n, dx = 0) => { g.level.tick(n); o.walker.place(n.x + dx, g.level.terrain.heightAt(n.x + dx, n.z) + 0.05, n.z); g.simulate(0.2); };
  window.empty = () => { o.crowd.count = o.traffic.count = 0; o.crowd.refresh(); o.traffic.refresh(); };
});

if (part === 'cars') {
  const r = await page.evaluate(async () => {
    const g = window.__game, o = g.open, out = []; window.empty(); const places = [[230, -1010], [-560, 420], [900, -900], [-1230, -500]];
    for (const kind of ['taxi', 'jeep', 'micro', 'truck']) {
      const n = window.wide(...places.shift()), m = n.links[0].to, yaw = Math.atan2(m.x - n.x, m.z - n.z); g.level.tick(n); g.respawn({ x: n.x - Math.sin(yaw) * 14, z: n.z - Math.cos(yaw) * 14, yaw });
      window.stand(n); const s = Math.sin(yaw), c = Math.cos(yaw), v = o.traffic.add(kind, n.x + s * 6, n.z + c * 6, yaw, [0.5, 0.1, 0.1], false); v.from = n; v.to = m; v.top = 5; v.wait = 0; o.traffic.moving.push(v);
      const side = v.size.width / 2 + 0.8; o.walker.place(v.position.x - c * side, v.position.y + 0.1, v.position.z + s * side); v.top = 0; g.simulate(0.1); const hint = o.hint?.[1], people = [...o.crowd.list]; o.action('use'); await new Promise((r) => setTimeout(r, 250)); g.simulate(0.2);
      const e = { kind, hint, driving: !o.onFoot && g.vehicleId === kind, driver: o.crowd.list.filter((c) => c.mode === 'flee' && !people.includes(c)).length };
      window.S.throttle = 1; g.simulate(1.6); e.speed = +g.vehicle.speed.toFixed(1); window.S.throttle = 0; window.S.brake = 1; for (let q = 0; q < 60 && g.vehicle.speed > 0.3; q++) g.simulate(0.1); window.S.brake = 0; g.simulate(0.4);
      o.action('use'); g.simulate(0.2); e.out = o.onFoot; e.clear = +Math.hypot(o.walker.position.x - g.vehicle.position.x, o.walker.position.z - g.vehicle.position.z).toFixed(1); e.again = o.hint?.[1]; e.left = [...o.traffic.fleet.items].filter((v) => String(v.key).startsWith('left')).map((v) => v.kind).at(-1); out.push(e);
    }
    return { out, left: out.map((e) => e.left), health: o.combat.health };
  });
  for (const e of r.out) check(e.driving && e.driver === 1 && e.speed > 2 && e.out && /^Drive your/.test(e.again) && e.clear < 2.2, `take, drive and leave the ${e.kind}`, e);
  check(r.left.join() === 'motorbike,taxi,jeep,micro' && r.health === 100, 'the old one stays in the street', r.left);
}
if (part === 'police') {
  const r = await page.evaluate(() => {
    const g = window.__game, o = g.open, out = {}; window.empty(); window.stand(window.wide(230, -1010)); o.world; o.combat.heat = 2.6; o.combat.known = { ...o.position }; o.combat.hurt = () => {}; o.combat.spawnTimer = 999;
    let t = 0, far = 0; while (t < 60 && !o.patrol.cars.some((v) => !v.crew)) { o.combat.spawnTimer = 999; o.combat.heat = 2.6; g.simulate(0.25); t += 0.25; const v = o.patrol.cars[0]; if (v) far = Math.max(far, v.speed); }
    const v = o.patrol.cars.find((q) => !q.crew); out.seconds = t; out.fast = +far.toFixed(1); out.near = v && +Math.hypot(v.position.x - o.position.x, v.position.z - o.position.z).toFixed(1); out.officers = o.combat.fighters.filter((c) => c.role === 'police').length;
    // Driving into a police jeep.
    o.combat.fall = null; o.patrol.clear(); for (const c of [...o.crowd.list]) o.crowd.remove(c); o.combat.heat = 0; const n = window.wide(230, -1010), m = n.links[0].to, yaw = Math.atan2(m.x - n.x, m.z - n.z); g.respawn({ x: n.x, z: n.z, yaw }); window.stand(n); o.action('use'); g.simulate(0.2);
    const j = o.traffic.add('police', n.x + Math.sin(yaw) * 14, n.z + Math.cos(yaw) * 14, yaw, [0.03, 0.06, 0.16], false); Object.assign(j, { cop: true, crew: 0, empty: true }); window.S.throttle = 1; let k = 0; while (!j.loose && k < 5) { g.simulate(0.1); k += 0.1; } window.S.throttle = 0; g.simulate(0.2); out.struck = !!j.loose; out.wanted = o.combat.wanted;
    return out;
  });
  check(r.near < 22 && r.officers === 2 && r.seconds < 55, 'a police jeep comes and two officers get out', r);
  check(r.struck && r.wanted === 1, 'hitting a police jeep is a crime', r);
}
if (part === 'flank') {
  const r = await page.evaluate(() => {
    const g = window.__game, o = g.open; window.empty(); const n = window.wide(-690, -200, 2); window.stand(n); o.combat.hurt = () => {}; const foes = o.story.gang(n, 5, ['pistol', 'rifle', 'pistol'], { awake: true, spread: 34 });
    const start = foes.map((c) => Math.atan2(c.person.position.x - n.x, c.person.position.z - n.z)); let flanks = 0, t = 0; const seen = new Set(), sides = new Set();
    while (t < 32) { g.simulate(0.25); t += 0.25; for (const c of foes) { if (c.flank && !seen.has(c.flank)) { seen.add(c.flank); flanks++; } const q = c.person.position, d = Math.hypot(q.x - o.position.x, q.z - o.position.z); if (d < 25) sides.add(Math.round((Math.atan2(q.x - n.x, q.z - n.z) + 3.15) / 1.57) % 4); } }
    return { flanks, sides: sides.size, near: foes.filter((c) => Math.hypot(c.person.position.x - n.x, c.person.position.z - n.z) < 30).length };
  });
  check(r.flanks >= 3 && r.sides >= 2, 'some of the gang come round the side', r);
}
if (part.startsWith('race')) {
  const i = +part.split(':')[1] || 0;
  const r = await page.evaluate(async (i) => {
    const g = window.__game, o = g.open, race = o.story.races[i]; o.crowd.count = 8; o.purse.money = 5000; o.combat.crime = () => {};
    if (race.kind === 'car') { await g.setVehicle('jeep'); } g.respawn({ x: race.x, z: race.z, yaw: 0 }); window.stand(race, 1); o.action('use'); g.simulate(0.3); const hint = o.hint?.[1]; o.action('use'); g.simulate(0.1);
    const c = o.story.race; if (!c) return { hint, failed: true }; const L = c.line, narrow = L.filter((p) => p.half < 2).length / L.length, grid = c.riders.map((v) => +Math.hypot(v.position.x - o.position.x, v.position.z - o.position.z).toFixed(1));
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), hold = o.position.clone(); g.simulate(2.5); const held = hold.distanceTo(o.position) < 0.3; let at = 0, t = 0, stuck = 0, back = 0, log = [], overlap = 0; const wall = performance.now();
    // A careful driver along the course.
    g.input.script = () => {
      const v = g.vehicle, p = v.position; let d = 1e9; for (let k = Math.max(0, at - 4); k < Math.min(L.length, at + 25); k++) { const q = Math.hypot(L[k].x - p.x, L[k].z - p.z); if (q < d) { d = q; at = k; } }
      let k = at; while (k < L.length - 1 && L[k].far - L[at].far < 4 + v.speed * 0.5) k++; const e = wrap(Math.atan2(L[k].x - p.x, L[k].z - p.z) - g.vehicleYaw); let want = 40;
      for (let j = at + 1; j < Math.min(L.length - 1, at + 26); j++) { const b = Math.abs(wrap(Math.atan2(L[j + 1].x - L[j].x, L[j + 1].z - L[j].z) - Math.atan2(L[j].x - L[j - 1].x, L[j].z - L[j - 1].z))) / 6; want = Math.min(want, Math.sqrt(6 / Math.max(b, 0.003) + 7 * Math.max(0, L[j].far - L[at].far - 5))); }
      want = Math.min(want, 5 + 30 * Math.max(0, 1 - Math.abs(e) * 1.5)); stuck = Math.abs(v.speed) < 0.4 ? stuck + 1 : 0; if (stuck > 70) { stuck = 0; back = 90; } const s = { ...window.S, lookX: 0, lookY: 0 }; if (back-- > 0) return { ...s, brake: 1, steer: e > 0 ? -1 : 1 };
      return { ...s, throttle: v.speed < want ? 1 : 0, brake: v.speed > want * 1.15 ? 1 : 0, steer: Math.max(-1, Math.min(1, e * 2.8)) };
    };
    const money = o.purse.money; let place = 0, end = null, last = 0;
    while (t < 330 && o.story.race && performance.now() - wall < 55000) { g.simulate(0.5); t += 0.5; if (o.onFoot && o.downed <= 0) { g.respawn({ x: L[at].x, z: L[at].z, yaw: Math.atan2(L[at + 1].x - L[at].x, L[at + 1].z - L[at].z) }); o.walker.place(g.vehicle.position.x + 1, g.vehicle.position.y + 0.1, g.vehicle.position.z); g.simulate(0.05); o.story.close = null; o.action('use'); } if (o.story.race) { place = c.place; if (t % 15 === 0) log.push([place, Math.round(L[at].far), ...c.riders.map((v) => (v.empty ? 'out' : Math.round(v.progress)))].join('/')); } if (window.STOP === t) break; }
    return { hint, length: Math.round(c.length), narrow: +narrow.toFixed(2), grid, held, t, over: !o.story.race, place, times: c.riders.map((v) => v.time && Math.round(v.time)), mine: Math.round(c.time), gates: c.gates.length, next: c.next, money: o.purse.money - money, log };
  }, i);
  check(r.over && r.held && r.next === r.gates && r.grid.every((d) => d > 1.8), `race ${i} runs from the grid to the finish`, r);
  if (picture) {
    await page.evaluate((i) => { const g = window.__game, o = g.open, race = o.story.races[i]; g.input.script = () => ({ ...window.S, throttle: 0.6, lookX: 0, lookY: 0 }); if (o.onFoot) { o.walker.place(g.vehicle.position.x + 1.2, g.vehicle.position.y, g.vehicle.position.z); g.simulate(0.1); o.action('use'); } g.respawn({ x: race.x, z: race.z, yaw: 0 }); g.simulate(0.3); o.action('use'); g.simulate(4.4); g.frozen = false; }, i);
    await page.waitForTimeout(700); await page.screenshot({ path: picture, type: 'jpeg', quality: 88 });
  }
}
if (errors.length) { ok = false; console.log([...new Set(errors)].slice(0, 4)); }
await close();
process.exit(ok ? 0 : 1);
