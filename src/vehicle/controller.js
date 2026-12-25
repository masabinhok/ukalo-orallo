import * as THREE from 'three';
import { RAPIER } from '../core/physics.js';
import { SURFACE_DRAG } from './tuning.js';

const G = 9.81;
const UP = new THREE.Vector3(0, 1, 0);
const clamp = THREE.MathUtils.clamp;
const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));

/**
 * Arcade vehicle. Rapier moves the body and resolves collisions; two raycast wheels
 * carry a bike, four a car. Heading and pitch are steered directly through the angular
 * velocity, so the bike can never fall over. Lean is only a value for the visuals.
 *
 * Local axes: +Z forward, +Y up, +X left. The body origin is on the ground
 * between the wheels when the suspension is at rest.
 */
export class VehicleController {
  constructor(world, tuning, surfaceAt) {
    this.world = world;
    this.response = 1; // steering response chosen in the settings
    this.fit = 1; // 1 sound, less when damaged
    this.before = new THREE.Vector3(); // velocity before the last blow
    this.t = tuning;
    this.surfaceAt = surfaceAt;
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setCanSleep(false).setCcdEnabled(true).setAngularDamping(0).setLinearDamping(0),
    );
    // The box floats above the wheels' travel, so it only touches obstacles.
    const half = tuning.length ? tuning.length / 2 : tuning.wheelBase / 2 + tuning.wheelRadius * 0.75, tall = tuning.height ? tuning.height - 0.46 : 0.8;
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.roundCuboid(tuning.halfWidth - 0.1, tall / 2 - 0.1, half - 0.1, 0.1)
        .setTranslation(0, 0.42 + tall / 2, 0).setMass(tuning.mass ?? 180).setFriction(0.05).setRestitution(0.12)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min),
      this.body,
    );

    this.position = new THREE.Vector3();
    this.rotation = new THREE.Quaternion();
    this.prevPosition = new THREE.Vector3();
    this.prevRotation = new THREE.Quaternion();
    this.velocity = new THREE.Vector3();
    // Front and rear, for a car first on the left and then on the right.
    this.wheels = (tuning.track ? [[1, 1], [-1, 1], [1, -1], [-1, -1]] : [[1, 0], [-1, 0]]).map(([end, side]) => ({
      z: (end * tuning.wheelBase) / 2, x: (side * (tuning.track ?? 0)) / 2, compression: 0, grounded: false, spin: 0,
      point: new THREE.Vector3(), normal: new THREE.Vector3(0, 1, 0),
    }));
    this.v = { up: new THREE.Vector3(), fwd: new THREE.Vector3(), left: new THREE.Vector3(), side: new THREE.Vector3(), n: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3(), q: new THREE.Quaternion() };
    this.reset(this.position, 0);
  }

  reset(position, yaw) {
    this.body.setTranslation({ x: position.x, y: position.y + 0.12, z: position.z }, true);
    this.body.setRotation(new THREE.Quaternion().setFromAxisAngle(UP, yaw), true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    Object.assign(this, { steer: 0, speed: 0, slip: 0, lean: 0, yawRate: 0, throttle: 0, airTime: 0, impact: 0, landing: 0, surface: 'road', gear: 0, rev: 0, accel: 0, brake: 0, pull: 0, curvature: 0, shift: 0, bump: 0, bumpX: 0, bumpZ: 0, wobble: 0, down: 0 });
    this.velocity.set(0, 0, 0);
    this.sync();
    this.prevPosition.copy(this.position);
    this.prevRotation.copy(this.rotation);
  }

  sync() {
    this.position.copy(this.body.translation());
    this.rotation.copy(this.body.rotation());
  }

  get grounded() { return this.wheels.some((w) => w.grounded); }
  get kmh() { return Math.abs(this.speed) * 3.6; }

  /** One fixed tick, before world.step(). Input: throttle 0..1, brake 0..1, steer -1..1 (left +), drift bool, hold bool (parked). */
  step(dt, input) {
    const { t, body, v } = this;
    this.prevPosition.copy(this.position);
    this.prevRotation.copy(this.rotation);
    this.sync();

    const vel = v.a.copy(body.linvel());
    // A sudden change that this controller did not cause is a collision.
    this.impact = Math.max(0, vel.distanceTo(this.velocity) - 1.2);
    // The level part of it, and its direction: what was hit.
    const bx = this.velocity.x - vel.x, bz = this.velocity.z - vel.z;
    this.bump = Math.hypot(bx, bz);
    if (this.bump > 1) { this.bumpX = bx / this.bump; this.bumpZ = bz / this.bump; this.before.copy(this.velocity); }

    v.up.set(0, 1, 0).applyQuaternion(this.rotation);
    v.fwd.set(0, 0, 1).applyQuaternion(this.rotation);

    // --- Raycast wheels -----------------------------------------------------
    const reach = t.suspension.rest + t.wheelRadius;
    const lift = 0.35; // start the ray higher, so a wheel pushed underground still finds the surface
    const share = 1 / this.wheels.length;
    let load = 0, contacts = 0;
    v.n.set(0, 0, 0);
    v.side.set(1, 0, 0).applyQuaternion(this.rotation);
    for (const w of this.wheels) {
      const o = v.b.copy(this.position).addScaledVector(v.fwd, w.z).addScaledVector(v.side, w.x).addScaledVector(v.up, reach + lift);
      const ray = new RAPIER.Ray(o, { x: -v.up.x, y: -v.up.y, z: -v.up.z });
      const hit = this.world.castRayAndGetNormal(ray, reach + lift + t.suspension.rest * 0.55, true, undefined, undefined, this.collider);
      const was = w.compression;
      w.grounded = !!hit;
      if (hit) {
        w.compression = clamp(reach + lift - hit.timeOfImpact, -t.suspension.rest * 0.55, 0.5);
        w.point.copy(o).addScaledVector(v.up, -hit.timeOfImpact);
        w.normal.copy(hit.normal);
        if (w.normal.y < 0) w.normal.negate();
        const rate = clamp((w.compression - was) / dt, -6, 6);
        load += Math.max(0, (G + t.suspension.stiffness * w.compression + t.suspension.damping * rate) * share);
        v.n.add(w.normal);
        contacts++;
      } else {
        w.compression = damp(w.compression, -t.suspension.rest * 0.5, 14, dt);
        w.normal.copy(UP);
      }
    }
    const grounded = contacts > 0;
    this.landing = grounded && this.airTime > 0.25 ? clamp(-vel.y / 7, 0, 1) : 0;
    this.airTime = grounded ? 0 : this.airTime + dt;

    // --- Ground frame ---------------------------------------------------------
    const target = v.n;
    if (contacts === 4) {
      // A car lies in the plane of its four wheels.
      const [fl, rl, fr, rr] = this.wheels, along = v.b.copy(fl.point).add(fr.point).sub(rl.point).sub(rr.point), across = v.left.copy(fl.point).add(rl.point).sub(fr.point).sub(rr.point);
      target.crossVectors(along, across).normalize();
    } else if (contacts === 2 && !t.track) {
      // Pitch follows the line between the contact points, roll follows the surface a little.
      const along = v.b.subVectors(this.wheels[0].point, this.wheels[1].point).normalize();
      target.normalize().lerp(UP, 0.55).addScaledVector(along, -target.dot(along)).normalize();
    } else if (contacts) target.normalize().lerp(UP, 0.5).normalize();
    else target.copy(UP);

    this.surface = grounded ? this.surfaceAt(this.position.x, this.position.z) : 'air';
    const grip = (t.grip[this.surface] ?? 0) * (input.drift ? t.driftGrip : 1);

    // Keys are on or off; hands are not. Ease the levers in, let them go quickly.
    this.pull = damp(this.pull, input.throttle, input.throttle > this.pull ? 7 : 16, dt);
    this.brake = damp(this.brake, input.brake, input.brake > this.brake ? 6 : 18, dt);
    this.shift = Math.max(0, this.shift - dt);

    // --- Forces along the ground ----------------------------------------------
    const fwd = v.fwd.addScaledVector(target, -v.fwd.dot(target)).normalize();
    const left = v.left.crossVectors(target, fwd).normalize();
    let vf = vel.dot(fwd), vl = vel.dot(left);
    const before = vf;
    const normalLoad = clamp(load / G, 0, 2.2);

    if (grounded) {
      const throttle = input.throttle && this.pull * (this.shift > 0 ? 0.15 : 1);
      if (throttle > 0) {
        // Constant pull off the line, then constant power, fading out at the top speed.
        const pull = Math.min(t.launch, t.power / Math.max(Math.abs(vf), 1)) * (1 - (Math.max(vf, 0) / t.topSpeed) ** 4);
        vf += Math.max(pull, 0) * this.fit * throttle * Math.min(1, 0.45 + grip * 0.65) * dt;
      }
      if (input.brake > 0) {
        // Tyres share their grip between turning and stopping, so a leaning bike brakes more gently.
        const turning = clamp(Math.abs(this.yawRate * vf) / (grip * G + 0.1), 0, 1);
        if (vf > 0.4) vf = Math.max(0, vf - t.brake * this.brake * Math.min(1, 0.35 + grip * 0.7) * (1 - 0.4 * turning * turning) * dt);
        else if (!throttle) vf = Math.max(vf - 3 * dt, -t.reverse);
      }
      if (input.drift && vf > 0) vf = Math.max(0, vf - 3.4 * dt);
      const drag = SURFACE_DRAG[this.surface] + (throttle || input.brake > 0 || Math.abs(vf) > 1.2 ? 0 : 5) + (throttle ? 0 : 0.9); // engine braking
      const over = this.surface === 'water' ? Math.max(0, Math.abs(vf) - 6) * 0.6 : 0;
      vf -= Math.sign(vf) * Math.min(Math.abs(vf), (drag * (throttle ? 0.35 : 1) + over) * dt);
      // Help on climbs: keep a third of the slope force, or the hills stop a 110 cc engine dead.
      vf += G * fwd.y * (throttle ? 0.62 : vf > 0.5 ? 0.2 : 1) * dt;

      if (input.hold) vf = 0;

      // Tyres remove sideways speed as fast as the grip allows; the rest is a slide.
      const hold = grip * G * 1.25 * Math.max(normalLoad, 0.5) * dt;
      vl -= clamp(vl, -hold, hold);
    }
    this.accel = damp(this.accel, clamp((vf - before) / dt, -12, 12), 10, dt);

    // --- Steering ---------------------------------------------------------------
    const speed = Math.abs(vf);
    // Slower hands at speed: small taps correct the line, holding the key commits to the turn.
    const hands = t.steerSpeed * this.response * (1 - 0.45 * Math.min(speed / 25, 1));
    this.steer = damp(this.steer, input.steer, Math.abs(input.steer) > 0.01 ? hands : hands * 1.7, dt);
    const cornering = Math.max(grip, input.drift ? 0.95 : 0) * G * t.highSpeedSteer;
    const curvature = Math.min(1 / t.minRadius, cornering / Math.max(speed * speed, 0.1));
    // The tightest possible turn grows with 1/v². Without a limit, braking in a corner snaps the
    // bike inwards, so the line may only tighten slowly while the brake is on.
    const tighten = (1.6 - (1.52 - 2 / (speed * speed + 4)) * this.brake * Math.min(speed / 5, 1)) * dt;
    this.curvature = Math.min(curvature, this.curvature + tighten);
    let yawTarget = this.steer * this.curvature * vf;
    if (input.drift) yawTarget *= 1.35;
    // Handlebars flutter for a moment after a knock.
    if (this.wobble > 0.01) { this.wobble *= Math.exp(-3.2 * dt); this.flutter = (this.flutter ?? 0) + dt; yawTarget += Math.sin(this.flutter * 21) * this.wobble * 1.5; }
    this.yawRate = grounded ? damp(this.yawRate, yawTarget, 11, dt) : damp(this.yawRate, this.steer * 0.8, 1.2, dt);

    // --- Write back ---------------------------------------------------------------
    const vn = vel.dot(target);
    const next = v.b.copy(fwd).multiplyScalar(vf).addScaledVector(left, vl).addScaledVector(target, vn);
    if (grounded) next.addScaledVector(target, load * dt);
    this.velocity.copy(next);
    this.velocity.y -= G * dt;
    body.setLinvel(next, true);

    // Align the body with the ground frame (or level it out slowly in the air).
    const axis = v.a.crossVectors(v.up, target);
    const angle = Math.asin(clamp(axis.length(), 0, 1));
    if (angle > 1e-4) axis.setLength(angle * (grounded ? 13 : 1.6)); else axis.set(0, 0, 0);
    axis.addScaledVector(v.up, this.yawRate);
    body.setAngvel(axis, true);

    // --- Values for visuals, sound and HUD ----------------------------------------
    this.speed = vf;
    this.slip = grounded ? Math.abs(vl) : 0;
    this.throttle = damp(this.throttle, input.throttle, 9, dt);
    this.braking = input.brake > 0 && vf > 0.4;
    const leanTarget = clamp(Math.atan((this.yawRate * vf) / G) * 1.15, -t.maxLean, t.maxLean);
    this.lean = damp(this.lean, this.down ? this.down * 1.36 : grounded || t.cabin ? leanTarget : this.steer * 0.25, this.down ? 5 : 7, dt);
    for (const w of this.wheels) w.spin += ((w.z < 0 && input.drift ? 0.15 : 1) * vf * dt) / t.wheelRadius;
    this.#updateGearbox(dt);
  }

  #updateGearbox(dt) {
    const { gears } = this.t;
    const s = Math.abs(this.speed);
    if (s > gears[this.gear] * 0.95 && this.gear < gears.length - 1) { this.gear++; this.shift = 0.14; }
    else if (this.gear > 0 && s < gears[this.gear - 1] * 0.62) this.gear--;
    const free = this.grounded ? 0 : 0.35;
    // A scooter's belt drive holds the revs while the speed catches up; a gearbox ties them together.
    const target = gears.length === 1
      ? (s / gears[0]) * 0.45 + this.throttle * (0.34 + free) + Math.min(s / 6, 1) * 0.08
      : clamp(s / gears[this.gear], 0, 1) * 0.85 + this.throttle * (0.15 + free);
    this.rev = damp(this.rev, clamp(target, 0, 1), 9, dt);
  }

  /** Smoothed pose between the last two physics ticks. */
  interpolate(alpha, outPosition, outRotation) {
    const now = this.body.translation(), rot = this.body.rotation();
    outPosition.copy(this.position).lerp(this.v.b.copy(now), alpha);
    outRotation.copy(this.rotation).slerp(this.v.q.copy(rot), alpha);
  }
}
