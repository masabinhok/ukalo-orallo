// Renders the running game from fixed views, for checking art.
// Usage: node scripts/look.mjs <out.jpg> [--query '?play&level=practice'] [--ride 0] --view "x,y,z,tx,ty,tz[,fov]" ...
// Views are relative to the vehicle, in its own frame; add `w` in front for world coordinates.
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import { openGame, assertClean } from './lib-browser.mjs';

const { values: o, positionals: [out] } = parseArgs({ allowPositionals: true, options: {
  query: { type: 'string', default: '?play&level=practice&quality=high' }, view: { type: 'string', multiple: true },
  ride: { type: 'string', default: '0' }, w: { type: 'string', default: '960' }, h: { type: 'string', default: '600' }, eval: { type: 'string' },
} });
const W = +o.w, H = +o.h;
const { page, errors, close } = await openGame({ query: o.query, width: W, height: H });
try {
  await page.waitForFunction(() => window.__ready, null, { timeout: 300000 });
  await page.evaluate(() => { window.__game.hud.visible = false; document.querySelector('.shell')?.setAttribute('hidden', ''); });
  if (o.eval) console.log(await page.evaluate(o.eval));
  if (+o.ride) await page.evaluate((s) => { const g = window.__game; g.frozen = true; g.simulate(s); g.camera.first = true; g.frozen = false; }, +o.ride);
  const tiles = [];
  for (const v of o.view) {
    await page.evaluate((text) => {
      const g = window.__game, world = text.startsWith('w');
      const [x, y, z, tx, ty, tz, fov = 45] = text.replace(/^w/, '').split(',').map(Number);
      g.cinematic = (cam) => {
        const eye = cam.position.set(x, y, z), at = eye.clone().set(tx, ty, tz);
        if (!world) for (const p of [eye, at]) p.applyQuaternion(g.pose.quaternion).add(g.pose.position);
        else for (const p of [eye, at]) p.y += g.level.terrain.heightAt(p.x, p.z);
        cam.up.set(0, 1, 0); cam.lookAt(at); cam.fov = fov; cam.updateProjectionMatrix();
      };
      window.__frames = 0;
      if (!g.__counted) { g.__counted = true; g.on('frame', () => window.__frames++); }
    }, v);
    await page.waitForFunction(() => window.__frames > 4, null, { timeout: 240000 });
    tiles.push(await page.screenshot({ timeout: 240000 }));
  }
  const cols = tiles.length > 1 ? 2 : 1, rows = Math.ceil(tiles.length / cols);
  await sharp({ create: { width: W * cols, height: H * rows, channels: 3, background: '#000' } })
    .composite(tiles.map((input, i) => ({ input, left: (i % cols) * W, top: Math.floor(i / cols) * H }))).jpeg({ quality: 88 }).toFile(out);
  assertClean(errors);
} catch (e) { console.error(e.message, errors.slice(0, 4).join('\n').slice(0, 3000)); process.exitCode = 1; } finally { await close(); }
