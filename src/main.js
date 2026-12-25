import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Engine } from './core/engine.js';
import { Physics, RAPIER } from './core/physics.js';
import './ui/style.css';

const engine = new Engine(document.querySelector('#view'), 'medium');
const physics = await Physics.create();

engine.backdrop.background = new THREE.Color(0x8fb4d8);
engine.scene.add(new THREE.HemisphereLight(0xcfe2ff, 0x8a7358, 1.5));
const sun = new THREE.DirectionalLight(0xfff1dc, 3);
sun.position.set(20, 30, 10);
sun.castShadow = true;
engine.scene.add(sun);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0xa08a6c, roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
engine.scene.add(ground, new THREE.GridHelper(200, 40, 0x6d5c47, 0x8a765c));
physics.world.createCollider(RAPIER.ColliderDesc.cuboid(100, 0.5, 100).setTranslation(0, -0.5, 0));

const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x9c3b26 }));
box.castShadow = true;
engine.scene.add(box);
const body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 4, 0).setRotation({ x: 0.3, y: 0.1, z: 0.2, w: 0.92 }));
physics.world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5), body);

engine.camera.position.set(6, 4, 9);
const orbit = new OrbitControls(engine.camera, engine.renderer.domElement);
let last = performance.now();
engine.renderer.setAnimationLoop((now) => {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  physics.advance(dt, () => {});
  box.position.copy(body.translation());
  box.quaternion.copy(body.rotation());
  orbit.update();
  engine.render(dt);
  window.__ready = true;
});
