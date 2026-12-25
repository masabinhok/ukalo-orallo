// Walks through every menu of the built game with real clicks and keys, with screenshots.
// Usage: node scripts/shell-check.mjs <output folder> [menus|ride]   (both halves when left out)
import { openGame, shot, assertClean } from './lib-browser.mjs';

const [dir = 'docs/screenshots', part] = process.argv.slice(2);
const { page, errors, close } = await openGame({ query: '?level=practice&quality=low' });
const check = (ok, what) => { if (!ok) throw new Error(`failed: ${what}`); console.log('ok', what); };
const state = () => page.evaluate(() => window.__game.state);
const click = (name) => page.getByRole('button', { name, exact: true }).click();
page.setDefaultTimeout(25000);
try {
  await page.waitForFunction(() => window.__ready, null, { timeout: 60000 });
  await page.getByRole('heading', { level: 1 }).waitFor();
  await shot(page, `${dir}/menu-title.jpg`);
  if (part !== 'ride') {
  await click('Settings');
  await shot(page, `${dir}/menu-settings.jpg`);
  await click('Keys');
  await page.locator('[data-value=throttle]').click();
  await page.keyboard.press('KeyE');
  await page.locator('[data-value=brake]').click();
  await page.keyboard.press('KeyE'); // taken: the two actions trade keys
  check(await page.evaluate(() => { const { keys } = JSON.parse(localStorage.getItem('ukalo.settings')); return keys.brake === 'KeyE' && keys.throttle === 'KeyS'; }), 'keys can be changed and never clash');
  await shot(page, `${dir}/menu-keys.jpg`);
  await click('Reset all keys');
  await click('Sound');
  await page.locator('[name=volume]').fill('40');
  check(await page.evaluate(() => JSON.parse(localStorage.getItem('ukalo.settings')).volume === 0.4), 'volume is saved');
  await page.keyboard.press('Escape');
  }
  if (part !== 'menus') {
  await click('Time trial');
  await page.getByRole('radio', { name: 'Scooter' }).check();
  await page.waitForFunction(() => window.__game.vehicleId === 'scooter');
  check(true, 'vehicle can be switched');
  await page.waitForTimeout(800);
  await shot(page, `${dir}/menu-setup.jpg`);
  await click('Start the trial');
  await page.waitForFunction(() => window.__game.race?.state === 'running');
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => window.__game.vehicle.kmh > 15);
  check(true, 'keyboard drives the vehicle');
  await page.keyboard.up('KeyW');
  await page.keyboard.press('Escape');
  await page.getByRole('heading', { name: 'Paused' }).waitFor();
  const t = await page.evaluate(() => window.__game.race.time);
  await page.waitForTimeout(700);
  check(t === await page.evaluate(() => window.__game.race.time), 'the clock stops while paused');
  await shot(page, `${dir}/menu-pause.jpg`);
  await click('Settings');
  await click('Graphics');
  await page.getByRole('radio', { name: 'Medium' }).check();
  await page.waitForFunction(() => window.__game.engine.quality.name === 'medium' && window.__game.level && document.querySelector('input[value=medium]'));
  check(await page.evaluate(() => window.__game.state === 'paused' && window.__game.race.state === 'running'), 'graphics change keeps the paused race');
  await click('Back');
  await click('Resume');
  check(await state() === 'riding', 'resume');
  await page.evaluate(async () => {
    const g = window.__game;
    const { path } = g.level;
    g.frozen = true;
    // Finish the lap by hopping over each gate line; the ridden version is in verify.mjs.
    while (g.race.state === 'running') {
      const q = g.race.next, s = Math.sin(q.yaw), c = Math.cos(q.yaw);
      g.race.step(1 / 60, { x: q.x - s, z: q.z - c }); g.race.step(1 / 60, { x: q.x + s, z: q.z + c });
      if (g.race.state === 'finished') { g.setState('finished'); g.emit('finish', g.race); }
    }
    g.frozen = false;
    return path.length;
  });
  await page.getByRole('button', { name: 'Ride again' }).waitFor();
  await shot(page, `${dir}/menu-results.jpg`);
  await click('Ride again');
  await page.waitForFunction(() => window.__game.race?.state === 'running' || window.__game.race?.state === 'countdown');
  await page.keyboard.press('Escape');
  await click('Quit to title');
  check(await state() === 'idle', 'quit to title');
  }
  assertClean(errors);
} catch (e) {
  console.error(e.message, errors.slice(0, 4).join('\n').slice(0, 2500));
  await page.screenshot({ path: `${dir}/menu-failure.png` }).catch(() => {});
  process.exitCode = 1;
} finally { await close(); }
