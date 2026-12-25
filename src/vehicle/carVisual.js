import * as THREE from 'three';
import { loadModel } from '../core/models.js';
import { vehicleGeometry, vehicleMaterial } from '../world/fleet.js';

const CORNERS = ['FL', 'RL', 'FR', 'RR']; // the order of the controller's wheels
const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));

/** The car the player drives: a body on springs and four wheels, drawn like those of the traffic. */
export class CarVisual {
  static async load(env, id, tuning) { return new CarVisual(env, (await loadModel('traffic')).getObjectByName(id), id, tuning); }

  constructor(env, model, id, tuning) {
    this.t = tuning;
    this.root = new THREE.Group();
    this.sprung = new THREE.Group();
    this.root.add(this.sprung);
    this.material = vehicleMaterial(env);
    model.updateWorldMatrix(true, true);
    const one = (node, skip) => {
      const mesh = new THREE.InstancedMesh(vehicleGeometry(node, skip), this.material, 1);
      mesh.setMatrixAt(0, new THREE.Matrix4());
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
      mesh.dents = new THREE.InstancedBufferAttribute(new Float32Array(4), 4);
      mesh.geometry.setAttribute('aDent', mesh.dents);
      return Object.assign(mesh, { castShadow: true, receiveShadow: true, frustumCulled: false });
    };
    this.body = one(model, /_[FR][LR]$/);
    this.sprung.add(this.body);
    this.wheels = CORNERS.map((c) => {
      const node = model.getObjectByName(`${id}_${c}`), pivot = new THREE.Group(), wheel = one(node);
      pivot.position.setFromMatrixPosition(node.matrixWorld);
      wheel.geometry.translate(-pivot.position.x, -pivot.position.y, -pivot.position.z);
      pivot.userData.y = pivot.position.y;
      pivot.rotation.order = 'YXZ';
      pivot.add(wheel);
      this.root.add(pivot);
      return pivot;
    });
    this.rears = [this.wheels[1], this.wheels[3]];
    this.rear = this.rears[0];
    this.head = new THREE.Vector3();
    this.heave = this.dive = this.roll = 0;
    this.setPaint(tuning.paint);
  }

  update(vehicle, alpha, dt) {
    vehicle.interpolate(alpha, this.root.position, this.root.quaternion);
    const w = vehicle.wheels, mean = w.reduce((s, q) => s + q.compression, 0) / w.length, k = this.t.sway ?? 1;
    this.heave = damp(this.heave, mean * -0.35, 14, dt);
    this.dive = damp(this.dive, THREE.MathUtils.clamp(-vehicle.accel * 0.007, -0.06, 0.06) * k, 7, dt);
    this.roll = damp(this.roll, THREE.MathUtils.clamp(vehicle.yawRate * vehicle.speed * 0.011, -0.09, 0.09) * k, 6, dt);
    this.sprung.position.y = this.heave;
    this.sprung.rotation.set(this.dive, 0, this.roll);
    const steer = (vehicle.steer * 0.55) / (1 + Math.abs(vehicle.speed) * 0.07);
    this.wheels.forEach((p, i) => { p.position.y = p.userData.y + THREE.MathUtils.clamp(w[i].compression, -0.08, 0.08); p.rotation.set(w[i].spin, i % 2 ? 0 : steer, 0); });
    this.material.userData.brake.value = vehicle.braking ? 1 : 0;
    this.root.updateMatrixWorld(true);
    this.head.set(0, this.t.view.eye, this.t.view.front).applyMatrix4(this.sprung.matrixWorld);
  }

  setPaint(rgb) { for (const m of [this.body, ...this.wheels.map((p) => p.children[0])]) { m.instanceColor.setXYZ(0, ...rgb); m.instanceColor.needsUpdate = true; } }
  /** x, y, z in the car's own axes, and how deep. */
  setDent(d) { this.body.dents.setXYZW(0, ...(d ?? [0, 0, 0, 0])); this.body.dents.needsUpdate = true; }

  // The windows are dark, so nobody has to sit inside.
  setRider() {}
  setHelmetView() {}

  dispose() {
    for (const m of [this.body, ...this.wheels.map((p) => p.children[0])]) { m.geometry.dispose(); m.dispose(); }
    this.material.dispose();
  }
}
