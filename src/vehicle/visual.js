import * as THREE from 'three';

/** Draws a vehicle from its controller state: pose, lean, suspension, steering, wheel spin. */
export class VehicleVisual {
  static async load(env, id, tuning) {
    return new VehicleVisual(env, placeholder(tuning), tuning);
  }

  constructor(env, model, tuning) {
    this.t = tuning;
    this.root = new THREE.Group();
    this.leaner = new THREE.Group(); // rolls around the tyre contact line
    this.chassis = model;
    this.root.add(this.leaner);
    this.leaner.add(model);
    env.patchTree(model);
    model.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    this.steering = model.getObjectByName('Steering');
    this.front = model.getObjectByName('WheelFront');
    this.rear = model.getObjectByName('WheelRear');
    this.head = new THREE.Vector3();
    this.heave = 0;
    this.dive = 0;
  }

  update(vehicle, alpha, dt) {
    vehicle.interpolate(alpha, this.root.position, this.root.quaternion);
    this.leaner.rotation.z = -vehicle.lean;
    const k = 1 - Math.exp(-18 * dt);
    const [f, r] = vehicle.wheels;
    this.heave += ((f.compression + r.compression) * -0.5 * 0.6 - this.heave) * k;
    this.dive += (-vehicle.accel * 0.006 + (f.compression - r.compression) * 0.25 - this.dive) * k;
    this.chassis.position.y = this.heave;
    this.chassis.rotation.x = this.dive;
    const speed = Math.abs(vehicle.speed);
    this.steering.rotation.y = vehicle.steer * 0.5 / (1 + speed * 0.22);
    this.front.rotation.x = f.spin;
    this.rear.rotation.x = r.spin;
    this.root.updateMatrixWorld(true);
    this.head.set(0, 1.62, 0.12).applyMatrix4(this.leaner.matrixWorld);
  }

  dispose() {
    this.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
  }
}

function placeholder(t) {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: 0x8c2f1e, roughness: 0.4 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.9 });
  const box = (w, h, d, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), paint); m.position.set(0, y, z); return m; };
  g.add(box(0.3, 0.45, 1.1, 0.7, 0), box(0.42, 0.75, 0.32, 1.3, -0.15));
  const wheel = (name, z, parent) => {
    const w = new THREE.Group();
    w.name = name;
    w.position.set(0, t.wheelRadius, z);
    w.add(new THREE.Mesh(new THREE.CylinderGeometry(t.wheelRadius, t.wheelRadius, 0.12, 24).rotateZ(Math.PI / 2), rubber));
    parent.add(w);
  };
  const steering = new THREE.Group();
  steering.name = 'Steering';
  steering.position.z = t.wheelBase / 2 - 0.1;
  steering.add(box(0.7, 0.05, 0.05, 1.05, -0.1));
  g.add(steering);
  wheel('WheelFront', 0.1, steering);
  wheel('WheelRear', -t.wheelBase / 2, g);
  return g;
}
