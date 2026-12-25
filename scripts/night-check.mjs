// Looks at many places by night and day and fails when a frame is black: one invalid pixel spreads over the whole picture.
// Usage: node scripts/night-check.mjs [places]
import sharp from 'sharp';
import { openGame } from './lib-browser.mjs';

const places = +(process.argv[2] ?? 24);
const { page, errors, close } = await openGame({ query: '?play&level=kathmandu&quality=high&mode=open', width: 480, height: 270 });
await page.waitForFunction(() => window.__ready && window.__game.open, null, { timeout: 60000 });
const dark = [];
for (let i = 0; i < places; i++) {
  const where = await page.evaluate((k) => {
    const g = window.__game, o = g.open, r = (n) => { const s = Math.sin(k * 91.7 + n * 47.3) * 43758.5453; return s - Math.floor(s); };
    if (k === 0) { let ride = 0; g.input.script = () => ({ throttle: ride++ % 400 < 260 ? 0.5 : 0, brake: 0, steer: 0, lookX: 0.004, lookY: 0, walk: 0 }); }
    o.combat.health = 100;
    o.setHour([21, 19, 1, 6, 17.6, 12][k % 6]);
    // The second place once turned black below its cables.
    const n = o.streets.nearest(...(k === 1 ? [-960, -560] : [r(1) * 3400 - 1700, r(2) * 3400 - 1700]), (q) => q.street.half > 1.8), m = n.links[0].to;
    if (!o.onFoot) { g.vehicle.reset(g.vehicle.position.clone(), 0); g.simulate(0.05); o.action('use'); }
    g.level.tick(n);
    o.walker.place(n.x, g.level.terrain.heightAt(n.x, n.z) + 0.05, n.z);
    o.camera.yaw = Math.atan2(m.x - n.x, m.z - n.z);
    g.respawn({ x: n.x, z: n.z, yaw: o.camera.yaw });
    o.crowd.refresh(); o.traffic.refresh();
    if (k % 2) o.action('use');
    return [Math.round(n.x), Math.round(n.z), o.day.hour.toFixed(1), o.onFoot ? 'foot' : 'bike'].join(' ');
  }, i);
  for (let t = 0; t < 2; t++) {
    await page.waitForTimeout(450);
    // The middle of the picture, away from the display.
    const { channels } = await sharp(await page.screenshot()).extract({ left: 130, top: 40, width: 220, height: 170 }).stats();
    const mean = (channels[0].mean + channels[1].mean + channels[2].mean) / 3;
    if (mean < 6) dark.push(`${where}: ${mean.toFixed(1)}`);
  }
}
console.log(dark.length ? 'FAILED' : 'ok', `${places} places`, dark.join(' | '), [...new Set(errors)].slice(0, 2).join(' '));
await close();
process.exit(dark.length || errors.length ? 1 : 0);
