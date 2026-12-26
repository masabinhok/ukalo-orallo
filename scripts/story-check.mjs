// Plays every mission of the open world without drawing: goes where the task says, beats everyone, loses the police.
// Usage: node scripts/story-check.mjs [first] [last]
import { openGame } from './lib-browser.mjs';

const [first = 0, last = 9] = process.argv.slice(2).map(Number);
const { page, errors, close } = await openGame({ query: '?play&level=kathmandu&quality=low&mode=open', width: 640, height: 360 });
await page.waitForFunction(() => window.__ready && window.__game.open, null, { timeout: 60000 });
let ok = true;
for (let i = first; i <= last; i++) {
  const r = await page.evaluate((index) => {
    const g = window.__game, o = g.open, { story: s, combat } = o, ground = g.level.terrain, log = [];
    g.frozen = true;
    g.input.script = () => ({ throttle: 0, brake: 0, steer: 0, drift: false, run: false, fire: false, aim: false, lookX: 0, lookY: 0, walk: 0 });
    const go = (p) => { g.level.tick(p); o.walker.place(p.x, ground.heightAt(p.x, p.z) + 0.05, p.z); };
    o.purse.story = index; combat.clearWanted(); combat.health = 100;
    if (s.active) s.fail('reset');
    const mission = s.next, before = o.purse.money, start = performance.now();
    go(s.contacts[mission.from]);
    g.simulate(0.6);
    if (s.hint?.[1] !== `Talk to ${s.contacts[mission.from].name}`) return { title: mission.title, ok: false, log: ['no hint', s.hint] };
    s.use();
    let time = 0, step = -1; o.fled = -99;
    while (s.active === mission && time < 400) {
      combat.health = 100; combat.dead = 0; o.player.fallen = false;
      if (s.at !== step) { step = s.at; log.push(`${step}:${Object.keys(s.step_)[0]}@${Math.round(time)}`); }
      const q = s.step_;
      if (q.go || (q.fight && !s.foes) || (q.chase && !s.runner)) go({ x: s.target.x + 2, z: s.target.z });
      else if (q.fight) { const c = s.foes.find((c) => c.mode !== 'down'); if (c && time % 4 < 0.5) combat.hit(c, 80, o.walker.position); }
      else if (q.chase) go({ x: s.target.x + 4, z: s.target.z + 3 });
      else if (q.lose) { const n = o.streets.nodes[Math.floor(Math.random() * o.streets.nodes.length)]; if (time - (o.fled ?? -99) > (combat.unseen ? 60 : 12)) { o.fled = time; go(n); combat.lose(); combat.unseen = 5; } } // runs on when seen; a jump counts as having slipped away
      time += g.simulate(0.5);
    }
    return { title: mission.title, ok: o.purse.story === index + 1 && o.purse.money >= before + mission.pay, seconds: Math.round(time), ms: Math.round(performance.now() - start), paid: o.purse.money - before, log: log.join(' '), ended: g.hud.r.banner.textContent, at: [Math.round(o.walker.position.x), Math.round(o.walker.position.z)] };
  }, i);
  ok &&= r.ok;
  console.log(r.ok ? 'ok' : 'FAILED', JSON.stringify(r));
}
if (first === 0) {
  const r = await page.evaluate(() => {
    const g = window.__game, o = g.open, { story: s } = o, out = {}, go = (p) => { g.level.tick(p); o.walker.place(p.x, g.level.terrain.heightAt(p.x, p.z) + 0.05, p.z); };
    o.combat.clearWanted(); s.active = null;
    go(s.depots[0]); g.simulate(0.6); s.use(); out.job = [s.active?.pay, Math.round(s.left)]; const m = o.purse.money; go(s.target); g.simulate(0.5); out.paid = o.purse.money - m;
    const h = s.hideouts[1]; go({ x: h.x + 12, z: h.z }); g.simulate(1); out.gang = h.people?.length; for (const c of h.people ?? []) o.combat.hit(c, 200, h); g.simulate(1); out.freed = !h.open;
    o.purse.money = 99999; out.shops = {};
    for (const shop of s.shops) { if (out.shops[shop.id]) continue; o.combat.health = 20; s.shop = shop; out.shops[shop.id] = s.goods(shop).items.map((i) => s.buy(i.key)); }
    out.left = o.purse.money; out.saved = JSON.parse(localStorage.getItem('ukalo.world')).money === o.purse.money; out.hp = o.combat.health;
    out.room = s.goods(s.shops.find((x) => x.id === 'room')).items.map((i) => i.label);
    return out;
  });
  const good = r.paid === r.job[0] && r.gang === 4 && r.freed && r.saved && r.room.length === 2;
  ok &&= good;
  console.log(good ? 'ok' : 'FAILED', 'jobs, hideouts and shops', JSON.stringify(r));
}
if (errors.length) { ok = false; console.log([...new Set(errors)].slice(0, 3)); }
await close();
process.exit(ok ? 0 : 1);
