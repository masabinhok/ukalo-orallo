// Measures how the vehicles drive on a flat, dry street, and compares it with what real ones do.
// Usage: node scripts/handling-check.mjs [vehicle ...]
import { openGame } from './lib-browser.mjs';

// Seconds to 50 and 100 km/h, metres to stop from 50, metres across for a U-turn with the throttle held: least and most.
const REAL = {
  motorbike: { to50: [2.8, 4.2], stop: [10.5, 16], uturn: [4, 7.5] }, scooter: { to50: [3.2, 5.2], stop: [10.5, 17], uturn: [3.5, 6.5] },
  jeep: { to50: [3.4, 5.5], stop: [11, 17], uturn: [8, 12.5] }, taxi: { to50: [3.6, 6], stop: [11, 17], uturn: [7, 11] },
  micro: { to50: [4.4, 8], stop: [12, 19], uturn: [9, 14] }, truck: { to50: [7, 14], stop: [13, 23], uturn: [11, 17] },
  supercar: { to50: [1.2, 2], to100: [2.6, 3.7], stop: [8.5, 12.5], uturn: [8, 12.5] }, superbike: { to50: [1.3, 2.2], to100: [2.7, 3.9], stop: [9.5, 14], uturn: [5, 8.5] },
};
const names = process.argv.slice(2);
const { page, errors, close } = await openGame({ query: '?play&level=practice&quality=low', width: 640, height: 360 });
await page.waitForFunction(() => window.__ready, null, { timeout: 60000 });
let ok = true;
for (const id of names.length ? names : Object.keys(REAL)) {
  const r = await page.evaluate(async (id) => {
    const g = window.__game; g.frozen = true;
    const spec = window.__vehicles[id]; if (!spec) return null;
    // An endless flat plane, high above the level.
    const { world } = g.physics, v = new g.vehicle.constructor(g.physics.world, spec, () => 'paved'), H = 500, S = { throttle: 0, brake: 0, steer: 0, drift: false };
    if (!window.plane) { const d = window.__rapier.ColliderDesc.cuboid(4000, 1, 4000).setTranslation(0, H - 1, 0); window.plane = world.createCollider(d); world.step(); }
    const tick = () => { v.step(1 / 60, S); world.step(); }, fresh = () => { v.reset(v.position.clone().set(0, H, 0), 0); Object.assign(S, { throttle: 0, brake: 0, steer: 0, drift: false }); for (let i = 0; i < 40; i++) tick(); };
    const out = {};
    fresh(); S.throttle = 1; let t = 0, top = 0; while (t < 60) { tick(); t += 1 / 60; if (!out.to50 && v.kmh >= 50) out.to50 = +t.toFixed(2); if (!out.to100 && v.kmh >= 100) out.to100 = +t.toFixed(2); top = Math.max(top, v.kmh); } out.top = Math.round(top);
    fresh(); S.throttle = 1; while (v.kmh < 50) tick(); S.throttle = 0; S.brake = 1; let z = v.position.z; t = 0; while (v.speed > 0.4 && t < 9) { tick(); t += 1 / 60; } out.stop = +(v.position.z - z).toFixed(1);
    // Off the throttle: how long it rolls.
    fresh(); S.throttle = 1; while (v.kmh < 50) tick(); S.throttle = 0; t = 0; while (v.kmh > 30 && t < 30) { tick(); t += 1 / 60; } out.coast = +t.toFixed(1);
    const turn = (before) => { fresh(); before(); const x0 = v.position.x, yaw0 = 0; let turned = 0; t = 0; let far = 0; while (turned < Math.PI && t < 15) { tick(); t += 1 / 60; turned += Math.abs(v.yawRate) / 60; far = Math.max(far, Math.abs(v.position.x - x0)); } return [+far.toFixed(1), +t.toFixed(1), Math.round(v.kmh), Math.round((turned * 180) / Math.PI)]; };
    [out.uturn, out.usecs, out.ukmh] = turn(() => { S.throttle = 1; while (v.kmh < 12) tick(); S.steer = 1; });
    // Braking from 50 and turning in, as at a crossing.
    [out.braketurn, out.bsecs] = turn(() => { S.throttle = 1; while (v.kmh < 50) tick(); S.throttle = 0; S.brake = 1; while (v.kmh > 24) tick(); S.brake = 0; S.steer = 1; });
    [, , , out.handbrake] = turn(() => { S.throttle = 1; while (v.kmh < 55) tick(); S.throttle = 0; S.steer = 1; S.drift = true; });
    // Full steering at 50, then full brakes: the line may not snap inwards.
    fresh(); S.throttle = 1; while (v.kmh < 50) tick(); S.throttle = 0.3; S.steer = 1; for (let i = 0; i < 50; i++) tick(); const y0 = Math.abs(v.yawRate); let peak = 0; S.throttle = 0; S.brake = 1; while (v.kmh > 25) { tick(); peak = Math.max(peak, Math.abs(v.yawRate)); } out.snap = +(peak / y0).toFixed(2);
    // Hands off at speed after a jerk: it settles.
    fresh(); S.throttle = 1; t = 0; while (v.kmh < 80 && t < 30) { tick(); t += 1 / 60; } S.throttle = 0.4; S.steer = 1; for (let i = 0; i < 24; i++) tick(); S.steer = -1; for (let i = 0; i < 24; i++) tick(); S.steer = 0; for (let i = 0; i < 90; i++) tick(); out.settled = +Math.abs(v.yawRate).toFixed(3); out.side = +v.slip.toFixed(2);
    world.removeRigidBody(v.body);
    return out;
  }, id);
  if (!r) { console.log('--', id, 'is not in the game yet'); continue; }
  const bad = Object.entries(REAL[id]).filter(([k, [a, b]]) => !(r[k] >= a && r[k] <= b)).map(([k, [a, b]]) => `${k} ${r[k]} not ${a}–${b}`);
  if (r.snap > 1.7) bad.push(`snaps inwards when braking, ${r.snap}`);
  if (r.settled > 0.05 || r.side > 0.5) bad.push('does not settle after a jerk');
  ok &&= !bad.length;
  console.log(bad.length ? 'FAILED' : 'ok', id, JSON.stringify(r), bad.join('; '));
}
if (errors.length) { ok = false; console.log('FAILED console', errors.slice(0, 3)); }
await close();
process.exit(ok ? 0 : 1);
