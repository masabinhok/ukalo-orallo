// Plays with fingers on a simulated phone: menus, riding, walking, shooting, map. Real phones still need a real test.
// Usage: node scripts/touch-check.mjs [folder for pictures]
import { openGame, shot } from './lib-browser.mjs';

const [dir] = process.argv.slice(2);
const { page, errors, close } = await openGame({ query: '', width: 844, height: 390, phone: true });
let ok = true;
const check = (good, what, more = '') => { ok &&= !!good; console.log(good ? 'ok' : 'FAILED', what, JSON.stringify(more)); };
const cdp = await page.context().newCDPSession(page), touches = new Map();
const send = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...touches].map(([id, [x, y]]) => ({ id, x, y })) });
const down = (id, x, y) => { touches.set(id, [x, y]); return send('touchStart'); };
const move = (id, x, y) => { touches.set(id, [x, y]); return send('touchMove'); };
const up = (id) => { touches.delete(id); return send('touchEnd'); };
const middle = async (sel) => { const b = await page.locator(sel).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
const picture = (name) => dir && shot(page, `${dir}/touch-${name}.jpg`);
const wait = (ms) => page.waitForTimeout(ms);
page.setDefaultTimeout(15000);
try {
  await page.waitForFunction(() => window.__ready, null, { timeout: 60000 });
  check(await page.evaluate(() => window.__game.engine.quality.name === 'phone'), 'a phone gets the phone setting');
  await picture('title');
  check(await page.evaluate(() => document.querySelector('.credits').getBoundingClientRect().bottom <= innerHeight + 1), 'the map credits are on the screen');
  await page.getByText('Free ride').tap(); await wait(700); await picture('setup');
  const reach = await page.evaluate(() => { const b = document.querySelector('.go').getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), h: innerHeight }; });
  check(reach.bottom <= reach.h, 'the start button is on the screen', reach);
  await page.locator('.go').tap(); await wait(900);
  check(await page.evaluate(() => window.__game.state === 'riding' && !document.querySelector('.touch').hidden), 'a tap starts the ride and shows the controls');

  const [gx, gy] = await middle('[data-t=gas]');
  await down(1, gx, gy); await wait(3000);
  const v = await page.evaluate(() => window.__game.vehicle.kmh);
  await down(2, 150, 300); await move(2, 110, 300); await wait(250);
  const s = await page.evaluate(() => ({ steer: +window.__game.input.state.steer.toFixed(2), throttle: window.__game.input.state.throttle }));
  await picture('ride');
  check(v > 25 && s.throttle === 1 && s.steer > 0.4 && s.steer < 0.9, 'one thumb gives gas while the other steers softly to the left', { v: Math.round(v), ...s });
  await up(2); await up(1); await wait(150);
  check(await page.evaluate(() => { const q = window.__game.input.state; return q.steer === 0 && q.throttle === 0; }), 'lifted fingers let go');
  const [bx, by] = await middle('[data-t=brake]');
  await down(1, bx, by); await wait(1500); const slow = await page.evaluate(() => window.__game.vehicle.kmh); await up(1);
  check(slow < v * 0.6, 'the brake works', Math.round(slow));

  const [px, py] = await middle('[data-t=pause]');
  await down(1, px, py); await up(1); await wait(500); await picture('pause');
  check(await page.evaluate(() => window.__game.state === 'paused' && document.querySelector('.touch').hidden), 'pause opens the menu');
  await page.getByText('Settings').tap(); await wait(400); await picture('settings');
  await page.locator('.back').tap(); await wait(200); await page.getByText('Quit to title').tap(); await wait(500);
  await page.locator('[data-value=open]').tap();
  await page.waitForFunction(() => window.__game.open && window.__game.state === 'riding', null, { timeout: 60000 }); await wait(800);
  if (!await page.evaluate(() => window.__game.open.onFoot)) { const [x, y] = await middle('[data-t=use]'); await down(1, x, y); await up(1); await wait(900); }

  const p0 = await page.evaluate(() => { const o = window.__game.open; return { x: o.position.x, z: o.position.z, yaw: o.camera.yaw, foot: o.onFoot }; });
  await down(1, 140, 290); await move(1, 140, 200); await wait(1500);
  await down(2, 520, 180); for (let i = 1; i < 8; i++) { await move(2, 520 + i * 12, 180); await wait(16); } await wait(100);
  const p1 = await page.evaluate(() => { const o = window.__game.open; return { x: o.position.x, z: o.position.z, yaw: o.camera.yaw, run: window.__game.input.state.run }; });
  await picture('walk');
  check(p0.foot && Math.hypot(p1.x - p0.x, p1.z - p0.z) > 2 && p1.run, 'the left thumb walks and runs', { far: +Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(1) });
  check(Math.abs(p1.yaw - p0.yaw) > 0.15, 'another finger looks around', +(p1.yaw - p0.yaw).toFixed(2));
  await up(2); await up(1);

  await page.evaluate(() => { const o = window.__game.open, n = o.streets.nearest(-660, 300, (q) => q.street.half > 3); window.__game.level.tick(n); o.walker.place(n.x, window.__game.level.terrain.heightAt(n.x, n.z) + 0.1, n.z); o.combat.crime = () => {}; });
  await wait(900);
  const mag = () => page.evaluate(() => { const o = window.__game.open; return o.purse.weapons.pistol.mag; });
  const m0 = await mag(), [ax, ay] = await middle('[data-t=aim]');
  await down(1, ax, ay); await up(1); await wait(200);
  const [fx, fy] = await middle('[data-t=fire]');
  await down(1, fx, fy); await wait(120); await picture('aim'); await up(1); await wait(300);
  check(await mag() < m0 && await page.evaluate(() => window.__game.input.state.aim), 'aim stays on and fire shoots', { from: m0, to: await mag() });

  const [mx, my] = await middle('[data-t=map]');
  await down(1, mx, my); await up(1); await wait(600);
  await down(1, 560, 180); await up(1); await wait(300); await picture('map');
  check(await page.evaluate(() => window.__game.mapOpen && !!window.__game.open.story.waypoint), 'the small map opens the large one, and a tap sets a route');
  await page.evaluate(() => window.__game.setState('riding')); await wait(300);
  const crowded = await page.evaluate(() => { const b = [...document.querySelectorAll('.touch button')].filter((x) => x.offsetWidth).map((x) => [x.dataset.t, x.getBoundingClientRect()]), bad = []; for (const [n, r] of b) { if (r.width < 44 || r.height < 40 || r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) bad.push(n); for (const [m, q] of b) if (n < m && Math.hypot((r.left + r.right - q.left - q.right) / 2, (r.top + r.bottom - q.top - q.bottom) / 2) < (Math.min(r.width, r.height) + Math.min(q.width, q.height)) / 2) bad.push(`${n}+${m}`); } return bad; });
  check(!crowded.length, 'every button is large enough and has its own place', crowded);
  await page.keyboard.press('KeyW');
  await wait(200); check(await page.evaluate(() => document.querySelector('.touch').hidden), 'a key hides the controls');
  await page.setViewportSize({ width: 390, height: 844 }); await down(1, 200, 500); await up(1); await wait(400); await picture('upright');
  check(await page.evaluate(() => getComputedStyle(document.querySelector('.turn')).display === 'grid'), 'held upright, it asks to be turned');
} catch (e) { check(false, 'the check itself', String(e.message ?? e).slice(0, 300)); }
check(errors.length === 0, 'no errors in the console', errors.slice(0, 3));
await close();
process.exit(ok ? 0 : 1);
