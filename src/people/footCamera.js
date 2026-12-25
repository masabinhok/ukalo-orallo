import * as THREE from 'three';

const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

/** Over-the-shoulder camera, turned with the mouse or the right stick. */
export class FootCamera {
  constructor(camera) {
    Object.assign(this, { camera, yaw: 0, pitch: -0.08, aim: 0, kick: 0, reach: 1 });
    this.direction = new THREE.Vector3();
    this.anchor = new THREE.Vector3();
    this.eye = new THREE.Vector3();
  }

  look(dx, dy) {
    this.yaw -= dx;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy, -1.1, 0.95);
  }

  /** `free(from, to)` returns how much of the way is clear, 0..1. */
  update(dt, position, { aiming = false, crouch = 0, speed = 0, land = 0 }, free, first = false) {
    const { camera, yaw } = this;
    this.aim += ((aiming ? 1 : 0) - this.aim) * damp(11, dt);
    this.kick *= Math.exp(-9 * dt);
    const pitch = this.pitch + this.kick, cp = Math.cos(pitch);
    this.direction.set(Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp);
    this.dip = (this.dip ?? 0) + (land * 0.3 - (this.dip ?? 0)) * damp(16, dt);
    const height = 1.52 - 0.42 * crouch - this.dip;
    this.height = first ? position.y : (this.height ?? position.y) + (position.y - (this.height ?? position.y)) * damp(14, dt);
    this.pace = (this.pace ?? 0) + (Math.min(speed, 6) - (this.pace ?? 0)) * damp(4, dt);
    const side = 0.36 + 0.16 * this.aim, back = 2.75 + 0.07 * this.pace - 1.55 * this.aim;
    // First to the shoulder, then back: the head never stands in the line of fire.
    this.anchor.set(position.x, this.height + height, position.z);
    const shoulder = this.eye.set(position.x - Math.cos(yaw) * side, this.height + height + 0.08, position.z + Math.sin(yaw) * side);
    shoulder.lerpVectors(this.anchor, shoulder, Math.max(0.1, free(this.anchor, shoulder) - 0.12));
    this.anchor.copy(shoulder);
    this.eye.copy(shoulder).addScaledVector(this.direction, -back);
    const open = Math.max(0.12, free(this.anchor, this.eye) - 0.08);
    this.reach = open < this.reach || first ? open : this.reach + (open - this.reach) * damp(5, dt); // in at once, out gently
    camera.position.lerpVectors(this.anchor, this.eye, this.reach);
    camera.up.set(0, 1, 0);
    camera.lookAt(this.anchor.addScaledVector(this.direction, 20));
    camera.fov += (62 + this.pace * 0.9 - 16 * this.aim - camera.fov) * (first ? 1 : damp(9, dt));
    camera.updateProjectionMatrix();
  }
}
