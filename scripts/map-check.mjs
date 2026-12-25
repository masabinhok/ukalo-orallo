// Uses the map and the horn with real keys and clicks. Usage: node scripts/map-check.mjs <output folder>
import { openGame, shot, assertClean } from './lib-browser.mjs';

const [dir = 'docs/screenshots'] = process.argv.slice(2);
const { page, errors, close } = await openGame({ query: '?play&level=kathmandu&quality=low&mode=open', width: 1600, height: 900 });
const check = (ok, what, more = '') => { if (!ok) throw new Error(`failed: ${what} ${more}`); console.log('ok', what, more); };
page.setDefaultTimeout(20000);
try {
  await page.waitForFunction(() => window.__ready && window.__game.open, null, { timeout: 60000 });
  // Keys saved by the version before the map: the sound was on M.
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('ukalo.settings')) ?? {}; s.keys = { ...window.__game.settings.keys, mute: 'KeyM', weapon: 'KeyH' }; delete s.keys.map; delete s.keys.horn; localStorage.setItem('ukalo.settings', JSON.stringify(s)); });
  await page.reload();
  await page.waitForFunction(() => window.__ready && window.__game.open, null, { timeout: 60000 });
  const keys = await page.evaluate(() => window.__game.settings.keys);
  check(keys.map === 'KeyM' && keys.mute === 'KeyN' && keys.weapon === 'KeyH' && new Set(Object.values(keys)).size === Object.keys(keys).length, 'old keys are carried over without a clash', `horn ${keys.horn}`);
  await page.evaluate(() => { window.__game.settings.keys.weapon = 'KeyQ'; window.__game.settings.keys.horn = 'KeyH'; });

  await page.keyboard.press('KeyM');
  await page.waitForTimeout(500);
  check(await page.evaluate(() => window.__game.state === 'paused' && !document.querySelector('.atlas').hidden && document.querySelector('.shell').hidden), 'M opens the map and the game waits');
  await shot(page, `${dir}/map-near.jpg`);
  await page.mouse.click(1100, 300);
  const way = await page.evaluate(() => { const { story, position } = window.__game.open; return { w: story.waypoint, n: story.guide?.path.length, p: { x: position.x, z: position.z } }; });
  check(way.w && way.n > 3, 'a click sets a route', JSON.stringify(way.w));
  await page.mouse.move(900, 450); await page.mouse.down(); await page.mouse.move(700, 400, { steps: 4 }); await page.mouse.up();
  check(await page.evaluate((w) => window.__game.open.story.waypoint.x === w.x, way.w), 'dragging moves the map and keeps the route');
  await page.getByRole('button', { name: 'Workshop' }).click();
  await page.waitForTimeout(200);
  await shot(page, `${dir}/map-route.jpg`);
  await page.mouse.move(900, 450);
  for (let i = 0; i < 9; i++) await page.mouse.wheel(0, 300);
  await page.waitForTimeout(300);
  await shot(page, `${dir}/map-far.jpg`);
  const cost = await page.evaluate(async () => { const c = document.querySelector('.atlas canvas'), t = []; for (let i = 0; i < 10; i++) { c.dispatchEvent(new WheelEvent('wheel', { deltaY: i % 2 ? 60 : -60, clientX: 800, clientY: 400 })); const a = performance.now(); window.__game.emit('frame', 0.016); t.push(performance.now() - a); } return Math.max(...t); });
  check(cost < 60, 'the map redraws quickly', `${cost.toFixed(1)} ms`);
  await page.keyboard.press('KeyM');
  await page.waitForTimeout(300);
  check(await page.evaluate(() => window.__game.state === 'riding' && document.querySelector('.atlas').hidden), 'M closes it again');
  check(await page.evaluate(() => { const g = window.__game, o = g.open, w = o.story.waypoint; g.level.tick(w); o.walker.place(w.x, g.level.terrain.heightAt(w.x, w.z) + 0.1, w.z); g.simulate(1); return !o.story.waypoint && !!o.story.guide; }), 'the route ends on arrival and the story comes back');

  // The horn: somebody in the way steps aside, somebody beside the street stays.
  await page.evaluate(() => {
    const g = window.__game, o = g.open, n = o.streets.nearest(-960, -560, (q) => q.street.half > 2.5 && q.links.length > 1), m = n.links[0].to, yaw = Math.atan2(m.x - n.x, m.z - n.z);
    g.level.tick(n); o.walker.place(n.x, g.level.terrain.heightAt(n.x, n.z) + 0.1, n.z); g.respawn({ x: n.x, z: n.z, yaw }); g.simulate(0.1); o.action('use');
    const at = (ahead, left) => [n.x + Math.sin(yaw) * ahead + Math.cos(yaw) * left, n.z + Math.cos(yaw) * ahead - Math.sin(yaw) * left];
    for (const c of [...o.crowd.list]) if (!c.role) o.crowd.remove(c);
    window.who = [[7, 0.3], [7, 5]].map(([a, l]) => { const c = o.crowd.add('man', ...at(a, l)); c.mode = 'idle'; c.timer = 99; return c; });
    window.left = (c) => { const p = c.person.position; return (p.x - n.x) * Math.cos(yaw) - (p.z - n.z) * Math.sin(yaw); };
  });
  await page.waitForFunction(() => !window.__game.open.onFoot);
  await page.keyboard.down('KeyH');
  await page.waitForTimeout(150);
  check(await page.evaluate(() => window.__game.honking), 'H sounds the horn');
  await page.waitForTimeout(1500);
  await page.keyboard.up('KeyH');
  const [a, b] = await page.evaluate(() => window.who.map(window.left));
  check(a > 1.5 && Math.abs(b - 5) < 0.3, 'people in the way step aside', `${a.toFixed(1)} m, ${b.toFixed(1)} m`);
  await page.waitForTimeout(100);
  check(await page.evaluate(() => !window.__game.honking), 'the horn stops with the key');
  assertClean(errors);
} catch (e) { console.error(String(e), [...new Set(errors)].slice(0, 3)); await close(); process.exit(1); }
await close();
process.exit(0);
