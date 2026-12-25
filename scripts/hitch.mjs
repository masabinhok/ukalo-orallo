// Rides through the open city and lists slow frames with the part of the game that took the time.
// Usage: CHROME=/path/to/chrome node scripts/hitch.mjs <nvidia|intel> <quality> [seconds]
import { chromium } from 'playwright';
import { preview } from 'vite';

const [gpu = 'nvidia', quality = 'high', seconds = 25] = process.argv.slice(2);
const env = { ...process.env, __EGL_VENDOR_LIBRARY_FILENAMES: `/usr/share/glvnd/egl_vendor.d/${gpu === 'intel' ? '50_mesa' : '10_nvidia'}.json` };
const server = await preview({ preview: { port: 4187 }, logLevel: 'error' });
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: false, env, args: ['--headless=new', '--use-angle=gl-egl', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(`${server.resolvedUrls.local[0]}?play&mode=open&level=kathmandu&quality=${quality}`);
await page.waitForFunction(() => window.__ready && window.__game.open, null, { timeout: 60000 });
await page.waitForTimeout(6000);
const out = await page.evaluate(async (seconds) => {
  const g = window.__game, o = g.open, cost = {}, slow = [], all = [];
  const time = (obj, name, label) => { const f = obj[name]; obj[name] = function (...a) { const t = performance.now(), r = f.apply(this, a); cost[label] = (cost[label] ?? 0) + performance.now() - t; return r; }; };
  time(g.level, 'tick', 'solid houses'); time(g.level, 'update', 'level'); time(o.traffic, 'step', 'traffic'); time(o.crowd, 'step', 'crowd'); time(o.story, 'step', 'story'); time(o.combat, 'step', 'combat'); time(o.crashes, 'step', 'crashes');
  time(o.bodies, 'update', 'draw people'); time(o.traffic.fleet, 'update', 'draw fleet'); time(o.day, 'update', 'day'); time(g.physics.world, 'step', 'physics'); time(g.engine, 'render', 'render'); time(g.engine, 'resize', 'resize'); time(g.hud, 'update', 'hud'); time(g.level.env, 'update', 'environment'); time(g, 'frame', 'whole frame');
  // Along the route of the trial, fast and through everything.
  let along = 0; const path = g.level.path;
  g.respawn({ x: path[4][0], z: path[4][1], yaw: Math.atan2(path[6][0] - path[4][0], path[6][1] - path[4][1]) }); o.walker.place(path[4][0], g.vehicle.position.y + 0.1, path[4][1]);
  await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame);
  if (o.onFoot) o.action('use');
  o.throwOff = () => {}; o.traffic.count = 0; o.combat.crime = () => {};
  g.input.script = () => { const p = g.vehicle.position; while (along < path.length - 9 && Math.hypot(path[along][0] - p.x, path[along][1] - p.z) < 14) along++; const a = Math.atan2(path[along][0] - p.x, path[along][1] - p.z) - g.vehicleYaw, turn = Math.atan2(Math.sin(a), Math.cos(a)); return { throttle: g.vehicle.speed < 15 - Math.abs(turn) * 9 ? 1 : 0, brake: 0, steer: Math.max(-1, Math.min(1, turn * 2.5)), lookX: 0, lookY: 0, walk: 0 }; };
  let last = performance.now(); const start = last;
  while (performance.now() - start < seconds * 1000) {
    for (const k in cost) cost[k] = 0;
    await new Promise(requestAnimationFrame);
    await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
    const now = performance.now(), dt = now - last; last = now; all.push(dt);
    if (dt > 26) slow.push([Math.round(now - start), +dt.toFixed(0), Object.entries(cost).filter(([, v]) => v > 2.5).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ')]);
  }
  all.sort((a, b) => a - b);
  return { frames: all.length, median: +all[all.length >> 1].toFixed(1), p99: +all[Math.floor(all.length * 0.99)].toFixed(1), worst: +all.at(-1).toFixed(1), over26ms: slow.length, scale: g.engine.scale, ridden: along * 4, slow: slow.slice(0, 24) };
}, +seconds);
const { slow, ...sum } = out;
console.log(gpu, quality, JSON.stringify(sum));
for (const s of slow) console.log('  ', s.join('  '));
await browser.close(); await server.close();
process.exit(0);
