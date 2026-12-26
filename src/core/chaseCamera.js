import * as THREE from 'three';

const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Third-person chase camera with speed-based field of view, plus a helmet camera. */
export class ChaseCamera {
  constructor(camera) {
    this.camera = camera;
    this.mode = 'chase';
    this.yaw = 0;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.shake = 0;
    this.motion = 1; // 0 turns camera vibration off
    this.tmp = new THREE.Vector3();
    this.fwd = new THREE.Vector3();
  }

  /** Opens a ride by swinging from the front of the vehicle round to the chase position. */
  sweep() { this.intro = 1; }

  snap(position, yaw) {
    this.yaw = yaw;
    this.height = position.y;
    this.first = true;
  }

  /** Looks around with the mouse; the view swings back behind the bike by itself. */
  orbit(dx, dy) {
    if (!dx && !dy) return;
    this.swing = wrap((this.swing ?? 0) - dx); this.tilt = Math.min(0.75, Math.max(-0.2, (this.tilt ?? 0) + dy * 0.8)); this.idle = 0;
  }

  toggle() { this.mode = this.mode === 'chase' ? 'helmet' : 'chase'; this.first = true; }

  /** `heightAt(x, z)` keeps the camera above ground; `blocked(from, to)` returns a free fraction 0..1. */
  update(dt, { position, quaternion, speed, lean, head, impact, surface, accel }, heightAt, blocked) {
    const { camera } = this;
    this.shake = Math.max(this.shake * Math.exp(-6 * dt), Math.min(impact * 0.05, 0.4));
    const fwd = this.fwd.set(0, 0, 1).applyQuaternion(quaternion);
    const yaw = Math.atan2(fwd.x, fwd.z);
    const s = Math.min(Math.abs(speed) / 28, 1), fast = Math.min(Math.max(Math.abs(speed) - 28, 0) / 50, 1); // beyond 100 km/h
    this.push = (this.push ?? 0) + (THREE.MathUtils.clamp(accel ?? 0, -11, 11) - (this.push ?? 0)) * damp(5, dt); // leaves the camera behind under power, brings it closer when braking

    if (this.mode === 'helmet') {
      camera.position.copy(head);
      this.look.copy(head).addScaledVector(fwd, 10);
      this.look.y -= this.view ? 1.4 : 3; // low enough to see the handlebars
      camera.up.set(Math.sin(-lean * 0.45) * Math.cos(yaw), 1, Math.sin(lean * 0.45) * Math.sin(yaw));
      camera.lookAt(this.look);
      camera.fov += (80 + s * 10 + fast * 10 - camera.fov) * (this.first ? 1 : damp(4, dt));
    } else {
      this.yaw += wrap(yaw - this.yaw) * (this.first ? 1 : damp(3.2 + s * 3, dt));
      // Follow height a little late, so bumps move the bike and not the whole picture.
      this.height = this.first ? position.y : this.height + (position.y - this.height) * damp(9, dt);
      const v = this.view, dist = (v?.back ?? 3.9) + s * 0.7 + this.motion * this.push * 0.055, up = (v?.up ?? 1.55) - s * 0.2, look = v?.look ?? 1.12; // lower and closer: the ground rushes past
      this.idle = (this.idle ?? 9) + dt;
      if (this.idle > 1.3) { const k = damp(1.2 + s * 3.2, dt); this.swing = (this.swing ?? 0) * (1 - k); this.tilt = (this.tilt ?? 0) * (1 - k); }
      const swing = (this.sway = (this.sway ?? 0) + wrap((this.swing ?? 0) - (this.sway ?? 0)) * damp(16, dt)), tilt = this.tilt ?? 0, ahead = Math.cos(swing);
      this.intro = Math.max(0, (this.intro ?? 0) - dt / 2.4);
      const turn = this.yaw + 2.5 * this.intro ** 3 + swing;
      const eye = this.tmp.set(position.x - Math.sin(turn) * dist, this.height + up + tilt * dist - fwd.y * dist * 0.75 * ahead, position.z - Math.cos(turn) * dist);
      this.look.set(position.x + fwd.x * 1.6 * ahead, this.height + look + fwd.y * 1.6 * ahead, position.z + fwd.z * 1.6 * ahead);
      const free = blocked(this.look, eye);
      if (free < 1) eye.lerpVectors(this.look, eye, Math.max(free - 0.06, 0.2));
      eye.y = Math.max(eye.y, heightAt(eye.x, eye.z) + 0.55);
      camera.position.copy(eye);
      camera.up.set(0, 1, 0);
      camera.lookAt(this.look);
      camera.rotateZ(lean * 0.1);
      camera.fov += (56 + s * 26 + fast * 14 - camera.fov) * (this.first ? 1 : damp(3, dt));
    }
    // Road buzz grows with speed; smooth noise, so it reads as vibration and not as jitter.
    const buzz = this.motion * (s * s + fast * 1.4) * (surface === 'paved' ? 0.004 : surface === 'road' ? 0.008 : 0.014);
    this.t = (this.t ?? 0) + dt;
    if (surface !== 'air') camera.position.y += buzz * (Math.sin(this.t * 61) + Math.sin(this.t * 43.7));
    if (this.shake > 0.002) {
      camera.position.x += (Math.random() - 0.5) * this.shake * 0.4;
      camera.position.y += (Math.random() - 0.5) * this.shake * 0.4;
    }
    camera.updateProjectionMatrix();
    this.first = false;
  }
}
