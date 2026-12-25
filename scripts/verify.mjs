// Headless check of the built game: it renders, logs no errors, and time trials can be
// finished with scripted input on each vehicle.
// Usage: node scripts/verify.mjs [--level practice] [--out docs/screenshots/x.jpg] [--ride 6] [--trial] [--only --vehicle scooter]
import { parseArgs } from 'node:util';
import { openGame, shot, assertClean } from './lib-browser.mjs';

const { values: o } = parseArgs({ options: {
  level: { type: 'string', default: 'practice' }, vehicle: { type: 'string', default: 'motorbike' }, only: { type: 'boolean', default: false },
  out: { type: 'string', default: 'docs/screenshots/latest.jpg' }, ride: { type: 'string', default: '6' },
  trial: { type: 'boolean', default: false }, quality: { type: 'string', default: 'medium' },
} });

const vehicles = o.trial && !o.only ? ['motorbike', 'scooter'] : [o.vehicle];
for (const vehicle of vehicles) {
  const { page, errors, close } = await openGame({ query: `?play&level=${o.level}&vehicle=${vehicle}&quality=${o.quality}&autopilot&mode=${o.trial ? 'trial' : 'free'}` });
  try {
    await page.waitForFunction(() => window.__ready, null, { timeout: 240000 });
    if (o.trial) {
      const r = await page.evaluate(() => {
        const g = window.__game;
        g.frozen = true;
        let top = 0, resets = 0;
        const recover = g.recover.bind(g);
        g.recover = () => { resets++; recover(); };
        g.simulate(900, () => { top = Math.max(top, g.vehicle.kmh); return g.state === 'finished'; });
        g.frozen = false;
        const { race } = g;
        return { state: race.state, time: race.time, passed: race.passed, total: race.total, top, resets, stored: localStorage.getItem(`ukalo.best.${g.level.id}.${g.vehicleId}`) };
      });
      console.log(vehicle, JSON.stringify({ ...r, stored: !!r.stored }));
      if (r.state !== 'finished' || r.passed !== r.total || !r.stored) throw new Error(`${vehicle}: time trial not completed`);
    } else {
      await page.evaluate((s) => { window.__game.frozen = true; window.__game.simulate(s); window.__game.camera.first = true; window.__game.frozen = false; }, Number(o.ride));
    }
    await page.waitForTimeout(3000);
    const file = o.trial ? o.out.replace('.jpg', `-${vehicle}.jpg`) : o.out;
    const spread = await shot(page, file);
    const info = await page.evaluate(() => ({ calls: window.__game.engine.renderer.info.render.calls, tris: window.__game.engine.renderer.info.render.triangles }));
    console.log('ok', file, `spread ${spread.toFixed(1)}`, JSON.stringify(info));
    assertClean(errors);
  } catch (e) {
    console.error(vehicle, e.message, [...new Set(errors)].slice(0, 6).join('\n').slice(0, 3000));
    process.exitCode = 1;
  } finally {
    await close();
  }
}
