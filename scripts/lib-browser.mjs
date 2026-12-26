// Shared Playwright helpers: serve a build, open headless Chromium, collect errors.
import { chromium } from 'playwright';
import { preview } from 'vite';
import sharp from 'sharp';

export async function openGame({ query = '', width = 1280, height = 720, url, phone } = {}) {
  let server;
  if (!url) {
    server = await preview({ preview: { port: 4179, strictPort: false }, logLevel: 'error' });
    url = server.resolvedUrls.local[0];
  }
  // With CHROME set to a full Chromium, the NVIDIA chip draws: many times faster than software.
  const browser = await chromium.launch(process.env.CHROME
    ? { executablePath: process.env.CHROME, headless: false, args: ['--headless=new', '--use-angle=gl-egl', '--ignore-gpu-blocklist', '--mute-audio'], env: { ...process.env, __EGL_VENDOR_LIBRARY_FILENAMES: '/usr/share/glvnd/egl_vendor.d/10_nvidia.json' } }
    : { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'] });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, ...(phone && { hasTouch: true, isMobile: true, deviceScaleFactor: 2, userAgent: 'Mozilla/5.0 (Linux; Android 15; Phone) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' }) });
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
    else if (process.env.VERBOSE) console.log('[page]', m.text());
  });
  page.on('pageerror', (e) => errors.push(e.stack ?? String(e)));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  await page.goto(`${url}${query}${query ? '&' : '?'}adaptive=0`);
  const close = async () => { await browser.close(); await server?.close(); };
  return { page, errors, close };
}

/** Saves a screenshot and fails when the picture is close to one flat colour. */
export async function shot(page, file) {
  const png = await page.screenshot({ timeout: 180000 });
  const { channels } = await sharp(png).stats();
  const spread = Math.max(...channels.slice(0, 3).map((c) => c.stdev));
  if (spread < 6) throw new Error(`${file}: canvas looks blank (stdev ${spread.toFixed(1)})`);
  await sharp(png).jpeg({ quality: 86 }).toFile(file);
  return spread;
}

export function assertClean(errors) {
  if (errors.length) throw new Error('Console errors:\n' + [...new Set(errors)].slice(0, 8).join('\n'));
}
