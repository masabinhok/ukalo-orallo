// Starts the open world from saved games: every part of the day, a finished story, and saves of older versions.
// Usage: node scripts/save-check.mjs
import { openGame } from './lib-browser.mjs';

const { page, errors, close } = await openGame({ query: '?level=kathmandu&quality=low', width: 640, height: 360 });
await page.waitForFunction(() => window.__ready, null, { timeout: 60000 });
const rich = { money: 90000, weapon: 'rifle', weapons: { fists: {}, pistol: { mag: 3, rounds: 9 }, shotgun: { mag: 2, rounds: 9 }, rifle: { mag: 5, rounds: 60 } }, story: 10, jobs: 4, hideouts: { 0: Date.now() }, room: true, clothes: 2, wardrobe: [1, 2], races: { lakes: 100 } };
const saves = [...[0, 3, 5.5, 6, 9, 13, 17.7, 18.5, 20, 23.9].map((hour) => [`${hour} o'clock`, { hour }]), ['a finished story at night', { ...rich, hour: 22 }], ['a finished story by day', { ...rich, hour: 11 }], ['only money', { money: 20 }], ['nothing', null]];
let ok = true;
for (const [name, save] of saves) {
  const r = await page.evaluate(async (save) => {
    const g = window.__game;
    if (save) localStorage.setItem('ukalo.world', JSON.stringify(save)); else localStorage.removeItem('ukalo.world');
    try {
      await g.start('open');
      g.simulate(1);
      const { open } = g, out = { hour: +open.day.hour.toFixed(1), money: open.purse.money, y: +(open.position.y - g.level.terrain.heightAt(open.position.x, open.position.z)).toFixed(1), light: +g.level.farSun.color.r.toFixed(2) };
      g.leaveWorld(); g.showcase();
      return out;
    } catch (e) { return { error: e.message }; }
  }, save);
  const good = !r.error && Math.abs(r.y) < 2 && Number.isFinite(r.light) && (save?.hour == null || Math.abs(r.hour - save.hour) < 0.1);
  ok &&= good;
  console.log(good ? 'ok' : 'FAILED', name, JSON.stringify(r));
}
if (errors.length) { ok = false; console.log('FAILED console', errors.slice(0, 3)); }
await close();
process.exit(ok ? 0 : 1);
