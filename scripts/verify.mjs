// Smoke test: the built game loads, draws something and logs no errors.
import { openGame, shot, assertClean } from './lib-browser.mjs';

const out = process.argv[2] ?? 'docs/screenshots/latest.jpg';
const { page, errors, close } = await openGame();
try {
  await page.waitForFunction(() => window.__ready, null, { timeout: 120000 });
  await page.waitForTimeout(2500);
  console.log('spread', (await shot(page, out)).toFixed(1));
  assertClean(errors);
  console.log('ok', out);
} catch (e) {
  console.error(e.message, errors.slice(0, 5));
  process.exitCode = 1;
} finally {
  await close();
}
