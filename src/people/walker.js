import * as THREE from 'three';
import { RAPIER } from '../core/physics.js';

const RADIUS = 0.27, HALF = 0.58; // capsule, 1.7 m tall
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Moves the player's body: a capsule that slides along walls, climbs steps and jumps. */
export class Walker {
  constructor(world, person) {
    this.world = world;
    this.person = person;
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    this.collider = world.createCollider(RAPIER.ColliderDesc.capsule(HALF, RADIUS), this.body);
    this.control = world.createCharacterController(0.03);
    this.control.enableAutostep(0.42, 0.15, false);
    this.control.enableSnapToGround(0.35);
    this.control.setMaxSlopeClimbAngle(0.95);
    this.position = new THREE.Vector3(); // of the feet
    this.previous = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.grounded = true;
    this.active = false;
  }

  place(x, y, z, yaw = this.person.yaw) {
    this.position.set(x, y, z);
    this.previous.copy(this.position);
    this.velocity.set(0, 0, 0);
    this.person.yaw = yaw;
    this.#write(true);
  }
  #write(now) {
    const p = { x: this.position.x, y: this.position.y + HALF + RADIUS, z: this.position.z };
    if (now) this.body.setTranslation(p, true); else this.body.setNextKinematicTranslation(p);
  }

  /** While riding, the capsule waits far below the city. */
  setActive(on) { this.active = on; this.collider.setEnabled(on); this.person.hidden = !on; }

  /** move: wanted velocity in world space (x, z); face: yaw to turn to, or null to look where one goes. */
  step(dt, move, { jump = false, face = null, turn = 12 } = {}) {
    const p = this.person, v = this.velocity;
    this.previous.copy(this.position);
    // Starting takes a moment, stopping is quicker, and a change of direction swings round.
    const wanted = Math.hypot(move.x, move.z), going = Math.hypot(v.x, v.z), rate = !this.grounded ? 2.2 : wanted < 0.1 ? 13 : wanted > going + 0.3 ? 6.5 : 10;
    const grip = 1 - Math.exp(-rate * dt);
    v.x += (move.x - v.x) * grip;
    v.z += (move.z - v.z) * grip;
    // A jump counts a moment before landing and just after an edge, as the eye expects it.
    this.edge = this.grounded ? 0.1 : (this.edge ?? 0) - dt;
    this.pressed = jump && !this.held ? 0.13 : (this.pressed ?? 0) - dt;
    this.held = jump;
    if (this.edge > 0 && this.pressed > 0) { v.y = 4.9; this.grounded = false; this.edge = this.pressed = 0; }
    v.y -= (v.y > 0 ? 12.5 : 17) * dt; // down faster than up, so it does not float
    this.control.computeColliderMovement(this.collider, { x: v.x * dt, y: v.y * dt, z: v.z * dt }, undefined, undefined, (c) => c.handle !== this.collider.handle);
    const d = this.control.computedMovement();
    const was = v.y;
    this.grounded = this.control.computedGrounded();
    this.landed = this.grounded && p.air > 0.35 ? -was : 0;
    if (this.grounded) v.y = Math.max(-1, Math.min(v.y, 0)); else if (d.y > v.y * dt + 0.02) v.y = Math.min(v.y, 0);
    p.air = this.grounded ? 0 : p.air + dt;
    // Against a wall the push is lost, so that the body slides on along it at once.
    if (this.grounded && going > 0.5) { const rx = d.x / dt, rz = d.z / dt; if (Math.hypot(rx, rz) < going * 0.75) { v.x += (rx - v.x) * 0.35; v.z += (rz - v.z) * 0.35; } }
    if (this.landed > 3) p.land = Math.min(0.75, (this.landed - 2) * 0.13);
    this.position.x += d.x; this.position.y += d.y; this.position.z += d.z;
    this.#write(false);
    const speed = (this.pace = (this.pace ?? 0) + (Math.hypot(d.x, d.z) / dt - (this.pace ?? 0)) * (1 - Math.exp(-14 * dt))), way = face ?? (Math.hypot(move.x, move.z) > 0.2 ? Math.atan2(v.x, v.z) : p.yaw);
    p.yaw += wrap(way - p.yaw) * (1 - Math.exp(-turn * dt));
    // Backwards when the body faces away from where it goes.
    p.speed = speed * (Math.cos(Math.atan2(v.x, v.z) - p.yaw) < -0.3 ? -1 : 1);
  }

  dispose() { this.world.removeCharacterController(this.control); this.world.removeRigidBody(this.body); }
}
