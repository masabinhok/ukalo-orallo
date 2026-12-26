// Frame rate of the built game in live play on a real graphics chip, with adaptive resolution on.
// Usage: CHROME=/path/to/chrome node scripts/perf.mjs <nvidia|intel|default> [level] [low,medium,high] [open] [hour] [x,z,yaw]
import { chromium } from 'playwright';
import { preview } from 'vite';

const [gpu = 'default', level = 'mustang', qualities = 'low,medium,high', mode, hour, at] = process.argv.slice(2);
const egl = (f) => ({ __EGL_VENDOR_LIBRARY_FILENAMES: `/usr/share/glvnd/egl_vendor.d/${f}` });
const env = { ...process.env, ...({ nvidia: egl('10_nvidia.json'), intel: egl('50_mesa.json') }[gpu] ?? {}) };
const server = await preview({ preview: { port: 4185 }, logLevel: 'error' });
// The headless shell has no real GPU support, so this uses a full Chrome or Chromium.
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: false, env, args: ['--headless=new', '--use-angle=gl-egl', '--ignore-gpu-blocklist', '--mute-audio'] });
try {
  for (const quality of qualities.split(',')) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    await page.goto(`${server.resolvedUrls.local[0]}?play&${mode ? `mode=${mode}` : 'autopilot'}&level=${level}&quality=${quality}`);
    await page.waitForFunction((open) => window.__ready && (!open || window.__game.open), mode === 'open', { timeout: 60000 });
    if (hour) await page.evaluate((h) => window.__game.open.setHour(h), +hour);
    // Somewhere else than at the start, on foot.
    if (at) await page.evaluate(([x, z, yaw]) => { const o = window.__game.open; if (!o.onFoot) o.action('use'); setTimeout(() => { window.__game.level.tick({ x, z }); o.walker.place(x, window.__game.level.terrain.heightAt(x, z) + 0.1, z, yaw); o.camera.yaw = yaw; }, 1500); }, at.split(',').map(Number));
    await page.waitForTimeout(8000); // the resolution settles
    console.log(gpu, quality, JSON.stringify(await page.evaluate(async () => {
      const { engine } = window.__game, gl = engine.renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
      const start = performance.now();
      let n = 0;
      while (performance.now() - start < 4000) { await new Promise(requestAnimationFrame); n++; }
      const { calls, triangles } = engine.renderer.info.render;
      return { fps: Math.round(n / 4), scale: +engine.scale.toFixed(1), calls, triangles, chip: gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) };
    })));
    await page.close();
  }
} finally { await browser.close(); await server.close(); }
process.exit(0);
