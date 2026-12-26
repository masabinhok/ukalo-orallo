import * as THREE from 'three';
import { loadModel } from '../core/models.js';

const DOWN = new THREE.Vector3(0, -1, 0);
const UPPER_ARM = 0.3, FOREARM = 0.27; // must match rider() in scripts/blender/vehicles.py

/** Draws a vehicle from its controller state: pose, lean, suspension, steering, wheel spin, rider. */
export class VehicleVisual {
  static async load(env, id, tuning) {
    return new VehicleVisual(env, (await loadModel(id)).clone(true), tuning);
  }

  constructor(env, model, tuning) {
    this.t = tuning;
    this.root = new THREE.Group();
    this.leaner = new THREE.Group(); // rolls around the tyre contact line
    this.chassis = model;
    this.root.add(this.leaner);
    this.leaner.add(model);
    // Each level has its own environment, so the shared materials are cloned before patching.
    const own = new Map();
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      if (!own.has(o.material)) own.set(o.material, env.patch(o.material.clone()));
      o.material = own.get(o.material);
    });
    this.materials = [...own.values()];
    const node = (name) => model.getObjectByName(name);
    this.steering = node('Steering');
    this.front = node('WheelFront');
    this.rear = node('WheelRear');
    this.rider = node('Rider');
    this.headNode = node('Head');
    this.arms = ['L', 'R'].map((s) => ({ side: s === 'L' ? 1 : -1, upper: node(`Arm${s}`), fore: node(`Forearm${s}`), grip: node(`Grip${s}`) }));
    this.brakeLight = this.materials.find((m) => m.name === 'TailLight');
    this.head = new THREE.Vector3();
    this.heave = this.dive = 0;
    this.v = Array.from({ length: 4 }, () => new THREE.Vector3());
  }

  update(vehicle, alpha, dt) {
    vehicle.interpolate(alpha, this.root.position, this.root.quaternion);
    this.leaner.rotation.z = -vehicle.lean;
    this.leaner.position.y = Math.max(0, Math.abs(vehicle.lean) - 0.95) * 0.5; // lying on its side, it rests on the bars
    const k = 1 - Math.exp(-18 * dt);
    const [f, r] = vehicle.wheels;
    this.heave += ((f.compression + r.compression) * -0.3 - this.heave) * k;
    this.dive += (-vehicle.accel * 0.006 + (f.compression - r.compression) * 0.25 - this.dive) * k;
    const lift = THREE.MathUtils.clamp((Math.abs(vehicle.accel) - 7.2) * 0.06, 0, 0.16) * Math.sign(vehicle.accel) * (Math.abs(vehicle.lean) < 0.25 && vehicle.grounded ? 1 : 0), half = this.t.wheelBase / 2;
    this.lift = (this.lift ?? 0) + (lift * (lift < 0 ? 0.35 : 1) - (this.lift ?? 0)) * (1 - Math.exp(-5 * dt));
    this.leaner.rotation.x = -this.lift;
    this.leaner.position.y += Math.abs(Math.sin(this.lift)) * half; // it turns about the wheel that stays down
    this.chassis.position.y = this.heave;
    this.chassis.rotation.x = this.dive;
    const speed = Math.abs(vehicle.speed);
    // At walking pace the bars turn; faster, a bike is steered by leaning.
    this.steering.rotation.y = (vehicle.steer * 0.62) / (1 + speed * 0.2);
    this.front.rotation.x = f.spin;
    this.rear.rotation.x = r.spin;
    // Riders keep their eyes level and look into the corner.
    this.headNode.rotation.set(-this.dive, vehicle.steer * 0.3, vehicle.lean * 0.55);
    if (this.brakeLight) this.brakeLight.emissiveIntensity = vehicle.braking ? 6 : 0.8;
    this.root.updateMatrixWorld(true);
    for (const arm of this.arms) this.#pose(arm);
    this.head.set(0, 0.05, -0.14).applyMatrix4(this.headNode.matrixWorld);
  }

  /** Two-bone reach: shoulder to handlebar grip, elbow out and down. */
  #pose({ side, upper, fore, grip }) {
    const [target, dir, pole, elbow] = this.v;
    this.rider.worldToLocal(target.setFromMatrixPosition(grip.matrixWorld));
    dir.subVectors(target, upper.position);
    const reach = Math.min(dir.length(), (UPPER_ARM + FOREARM) * 0.995);
    dir.normalize();
    pole.set(side * 0.75, -0.6, -0.35);
    pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const along = (UPPER_ARM ** 2 - FOREARM ** 2 + reach ** 2) / (2 * reach);
    const out = Math.sqrt(Math.max(UPPER_ARM ** 2 - along ** 2, 0));
    elbow.copy(upper.position).addScaledVector(dir, along).addScaledVector(pole, out);
    upper.quaternion.setFromUnitVectors(DOWN, dir.subVectors(elbow, upper.position).normalize());
    fore.position.copy(elbow);
    fore.quaternion.setFromUnitVectors(DOWN, dir.subVectors(target, elbow).normalize());
    upper.updateMatrixWorld(true);
    fore.updateMatrixWorld(true);
  }

  setPaint(rgb) { this.materials.find((m) => m.name === 'Paint')?.color.setRGB(...rgb); }

  /** Without a rider the vehicle is parked. */
  setRider(on) { this.rider.visible = on; const hands = this.chassis.getObjectByName('Hands'); if (hands) hands.visible = on; }

  setHelmetView(on) { this.headNode.visible = !on; }

  dispose() {
    for (const m of this.materials) m.dispose();
  }
}
