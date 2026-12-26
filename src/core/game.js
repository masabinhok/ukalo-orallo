import * as THREE from 'three';
import { Engine } from './engine.js';
import { Physics, FIXED_DT, RAPIER } from './physics.js';
import { Input } from './input.js';
import { ChaseCamera } from './chaseCamera.js';
import { VEHICLES } from '../vehicle/tuning.js';
import { VehicleController } from '../vehicle/controller.js';
import { VehicleVisual } from '../vehicle/visual.js';
import { CarVisual } from '../vehicle/carVisual.js';
import { Dust } from '../vehicle/dust.js';
import { Race } from '../race/race.js';
import { GateMarkers } from '../race/gates.js';
import { Hud } from '../ui/hud.js';
import { OpenWorld } from '../world/openWorld.js';
import { createPracticeLevel } from '../levels/practice.js';
import { createMustangLevel } from '../levels/mustang.js';
import { createHighwayLevel } from '../levels/bpHighway.js';
import { createNagarkotLevel } from '../levels/nagarkot.js';
import { createThorongLevel } from '../levels/thorongLa.js';
import { createKathmanduLevel } from '../levels/kathmandu.js';

const LEVELS = { mustang: createMustangLevel, practice: createPracticeLevel, 'bp-highway': createHighwayLevel, nagarkot: createNagarkotLevel, 'thorong-la': createThorongLevel, kathmandu: createKathmanduLevel };

/** Owns the current level, vehicle and mode, and runs the loop. */
export class Game {
  constructor(canvas, ui, settings) {
    this.settings = settings;
    this.engine = new Engine(canvas, settings.quality);
    this.engine.onResize = () => this.level?.env.refresh();
    this.input = new Input(settings);
    this.engine.steady = settings.steadyFps;
    this.hud = new Hud(ui);
    this.hud.visible = false;
    this.camera = new ChaseCamera(this.engine.camera);
    this.state = 'idle'; // idle | riding | paused | finished
    this.pose = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() };
    this.events = new EventTarget();
    this.input.onAction((a) => this.#action(a));
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'riding' && !this.input.script) this.setState('paused'); });
  }

  emit(name, detail) { this.events.dispatchEvent(new CustomEvent(name, { detail })); }
  on(name, fn) { this.events.addEventListener(name, (e) => fn(e.detail)); }

  /** The place the game is about: the vehicle, or the player on foot. */
  get focus() { return this.open ? this.open.position : this.vehicle.position; }

  get riding() { return this.state === 'riding' || this.state === 'paused'; }

  async loadLevel(id, force = false) {
    if (this.level?.id === id && !force) return;
    this.unload();
    this.level = await LEVELS[id](this.engine);
    this.physics = await Physics.create();
    this.level.addColliders(this.physics.world);
    this.physics.world.step(); // builds the query structures before the first raycast
    this.gates = new GateMarkers(this.level.env, this.level.terrain, this.level.gates);
    this.gates.show(null);
    this.dust = new Dust(this.level.env, this.engine);
    this.engine.scene.add(this.gates.group, this.dust.points);
    this.hud.setLevel(this.level);
  }

  unload() {
    if (!this.level) return;
    this.leaveWorld();
    this.#removeVehicle();
    this.engine.scene.remove(this.gates.group, this.dust.points);
    this.dust.dispose();
    this.level.dispose();
    this.physics.dispose();
    this.level = null;
  }

  #removeVehicle() {
    if (!this.visual) return;
    this.engine.scene.remove(this.visual.root);
    this.visual.dispose();
    this.physics.world.removeRigidBody(this.vehicle.body);
    this.visual = this.vehicle = null;
  }

  async setVehicle(id) {
    if (this.vehicleId === id && this.vehicle) return;
    const visual = await (VEHICLES[id].cabin ? CarVisual : VehicleVisual).load(this.level.env, id, VEHICLES[id]);
    this.#removeVehicle();
    this.vehicleId = id;
    this.visual = visual;
    this.vehicle = new VehicleController(this.physics.world, VEHICLES[id], (x, z) => this.level.terrain.surfaceAt(x, z));
    this.camera.view = VEHICLES[id].view;
    this.engine.scene.add(visual.root);
    this.respawn(this.level.spawn);
  }

  /** Rebuilds the level with new graphics settings and puts the rider back where they were. */
  async setQuality(name) {
    const world = this.open?.save();
    const { position, rotation } = this.vehicle, race = this.race;
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(rotation);
    const pose = { x: position.x, z: position.z, yaw: Math.atan2(f.x, f.z) };
    const { id } = this.level;
    this.unload();
    this.engine.setQuality(name);
    await this.loadLevel(id);
    await this.setVehicle(this.vehicleId);
    this.respawn(pose);
    this.gates.show(race);
    if (world) {
      this.open = await OpenWorld.create(this);
      this.input.captures = true;
      this.hud.setOpen(this.open);
      this.open.restore(world);
    }
  }

  leaveWorld() {
    this.open?.dispose();
    this.open = null;
    this.input.captures = false;
    this.input.release();
    this.hud.setOpen(null);
  }

  /** Parks the vehicle at a good spot and lets the camera drift around it, behind the menus. */
  showcase() {
    this.leaveWorld();
    this.race = null;
    this.gates.show(null);
    this.hud.visible = false;
    this.respawn(this.level.showcase ?? this.level.spawn);
    this.state = 'idle';
    this.emit('state', this.state);
    let t = 0;
    const eye = new THREE.Vector3(), side = new THREE.Vector3();
    this.cinematic = (cam, dt, game) => {
      t += dt;
      const p = game.pose.position, yaw = game.vehicleYaw + (this.level.showcase?.view ?? 2.5) + Math.sin(t * 0.12) * 0.4;
      const cabin = this.vehicle.t.cabin, d = cabin ? 7.4 : 5.2;
      eye.set(p.x + Math.sin(yaw) * d, 0, p.z + Math.cos(yaw) * d);
      eye.y = Math.max(p.y + 1.25 + Math.sin(t * 0.07) * 0.2, game.level.terrain.heightAt(eye.x, eye.z) + 0.5);
      cam.position.copy(eye);
      cam.up.set(0, 1, 0);
      // Aim left of the vehicle, so it stands clear of the menu panel.
      const wide = Math.min(1, innerWidth / innerHeight - 0.6);
      side.set(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(-(cabin ? 1.8 : 1.35) * Math.max(wide, 0));
      cam.lookAt(p.x + side.x, p.y + 1.15, p.z + side.z);
      cam.fov = 48;
      cam.updateProjectionMatrix();
    };
  }

  get vehicleYaw() {
    const f = (this.yawTmp ??= new THREE.Vector3()).set(0, 0, 1).applyQuaternion(this.pose.quaternion);
    return Math.atan2(f.x, f.z);
  }

  respawn({ x, z, yaw }) {
    this.level.tick?.({ x, z });
    this.vehicle.reset(new THREE.Vector3(x, this.level.terrain.heightAt(x, z), z), yaw);
    this.camera.snap(this.vehicle.position, yaw);
    this.stuck = 0;
  }

  /** mode: 'free', 'trial' or, in Kathmandu, 'open' */
  async start(mode) {
    this.leaveWorld();
    const open = mode === 'open' ? await OpenWorld.create(this) : null;
    this.mode = mode;
    this.cinematic = null;
    this.camera.first = true;
    this.camera.sweep();
    this.race = mode === 'trial'
      ? new Race({ level: this.level.id, vehicle: this.vehicleId, gates: this.level.gates, laps: this.level.laps })
      : null;
    this.respawn(this.level.spawn);
    this.gates.show(this.race);
    if (open) {
      this.open = open;
      this.input.captures = true;
      this.hud.setOpen(open);
      open.start();
      this.input.capture();
    }
    this.hud.visible = true;
    this.input.enabled = true;
    this.state = 'riding';
    this.emit('state', this.state);
    if (!this.settings.knowsMap && mode !== 'trial' && !this.input.touch) this.hud.toast(`${this.hud.keyOf('map')}  Map      ${this.hud.keyOf('horn')}  Horn`, 6);
  }

  setState(state) {
    this.state = state;
    if (state !== 'paused') { this.shop = null; this.mapOpen = false; }
    this.input.enabled = state === 'riding';
    if (state === 'riding') this.input.capture(); else this.input.release();
    this.emit('state', state);
  }

  /** The street stands still while the player looks at the goods. */
  openShop(goods) { this.shop = goods; this.setState('paused'); }

  /** The full-screen map; the game stands still behind it. */
  toggleMap() {
    if (this.state === 'riding' && !this.open?.combat.dead) { this.mapOpen = true; this.setState('paused'); }
    else if (this.mapOpen) this.setState('riding');
  }

  /** Back on the road: at the last checkpoint in a race, at the nearest road point otherwise. */
  recover() {
    if (this.race?.state === 'countdown') return;
    let spot;
    if (this.open?.onFoot) return;
    if (this.race) spot = this.race.passed ? this.race.gates[this.race.passed % this.race.gates.length] : this.level.spawn;
    else spot = this.nearestRoad(this.vehicle.position);
    this.respawn(spot);
  }

  nearestRoad(p) {
    if (this.level.nearestRoad) return this.level.nearestRoad(p);
    const path = this.level.road ?? this.level.path;
    let best = 0, d = Infinity;
    path.forEach(([x, z], i) => { const q = (x - p.x) ** 2 + (z - p.z) ** 2; if (q < d) { d = q; best = i; } });
    const i = Math.min(best, path.length - 2);
    return { x: path[i][0], z: path[i][1], yaw: Math.atan2(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]) };
  }

  #action(name) {
    if (name === 'pause') {
      if (this.state === 'riding') this.setState('paused');
      else if (this.state === 'paused') this.setState('riding');
    }
    if (name === 'mute') this.emit('mute');
    if (name === 'map') return this.toggleMap();
    if (['up', 'down', 'left', 'right', 'press', 'back', 'zoomIn', 'zoomOut'].includes(name) && this.state !== 'riding') this.emit('menu', name);
    if (this.state !== 'riding') return;
    if (this.open?.action(name)) return;
    if (name === 'camera') this.camera.toggle();
    if (name === 'reset') this.recover();
  }

  /** Parked before the start and behind the menus; braking to a stop after the finish. */
  #waitingInput() {
    return { throttle: 0, brake: this.vehicle.speed > 0.5 ? 0.6 : 0, steer: 0, drift: false, hold: Math.abs(this.vehicle.speed) < 0.6 };
  }

  tick(dt) {
    const input = this.input.poll();
    const waiting = this.race?.state === 'countdown' || this.state !== 'riding';
    const v = this.vehicle, walking = this.open?.onFoot;
    if (input.walk) { input.throttle = Math.max(walking ? 0 : input.throttle, walking ? input.walk : 0); if (walking) input.brake = Math.max(0, -input.walk); }
    v.response = this.settings.steering;
    this.level.tick?.(this.focus);
    if (this.open && !walking) this.camera.orbit(input.lookX, input.lookY);
    v.step(dt, waiting || walking || this.open?.transit || this.open?.story.race?.held ? this.#waitingInput() : input);
    this.honking = this.state === 'riding' && !walking && input.horn;
    if (this.state === 'riding') this.open?.tick(dt, input);
    if (waiting && this.race?.state === 'countdown') v.rev = Math.max(v.rev, input.throttle * 0.6);
    if (this.state === 'riding' && this.race) {
      const event = this.race.step(dt, v.position);
      if (event) {
        this.gates.show(this.race);
        this.emit('race', event);
        if (event === 'finish') { this.setState('finished'); this.emit('finish', this.race); }
      }
    }
    // Leaving the map or falling through it puts the rider back on the road.
    const p = this.focus, b = this.level.bound;
    if (Math.abs(p.x) > b || Math.abs(p.z) > b || p.y < this.level.terrain.heightAt(p.x, p.z) - 3) {
      this.hud.toast('Edge of the map');
      if (walking) this.open.turnBack(); else this.recover();
    }
  }

  frame(dt) {
    if (!this.level || !this.vehicle) return;
    const { engine, level, vehicle, visual, camera } = this;
    let alpha = 1;
    if (this.state !== 'paused') {
      alpha = this.physics.advance(dt, (h) => this.tick(h));
      this.alpha = alpha;
    } else {
      this.input.poll(); // keeps gamepad menus alive while the physics stands still
      alpha = this.alpha ?? 1;
    }
    camera.motion = this.settings.cameraMotion ? 1 : 0;
    visual.update(vehicle, alpha, dt);
    this.pose.position.copy(visual.root.position);
    this.pose.quaternion.copy(visual.root.quaternion);
    if (this.trueFov) { engine.camera.fov = this.trueFov; this.trueFov = 0; } // the flight only borrowed it
    if (this.state !== 'paused') this.open?.frame(dt, alpha);
    if (this.cinematic) this.cinematic(engine.camera, dt, this);
    else if (!this.open?.onFoot) {
      camera.update(dt, { ...this.pose, speed: vehicle.speed, lean: vehicle.lean, accel: vehicle.accel, head: visual.head, impact: vehicle.impact, surface: vehicle.surface },
        (x, z) => level.terrain.heightAt(x, z), (from, to) => this.#freePath(from, to));
    }
    if (this.state !== 'paused') this.#fly(dt); 
    visual.setHelmetView?.(camera.mode === 'helmet' && !this.cinematic && !this.open?.onFoot);
    if (this.state !== 'paused') this.dust.update(dt, vehicle, visual);
    level.update(dt, engine.camera, vehicle);
    level.env.update(dt);
    if (this.hud.el.hidden === false) this.hud.update({ vehicle, race: this.race, open: this.open, position: this.focus, yaw: this.open?.onFoot ? this.open.camera.yaw : this.vehicleYaw });
    this.emit('frame', dt);
    engine.keepPace(dt);
    engine.render(dt);
  }

  /** The next change of camera is a short flight instead of a cut. */
  glide(seconds = 0.45) {
    const { camera } = this.engine;
    this.flight = { from: camera.position.clone(), turn: camera.quaternion.clone(), fov: camera.fov, t: 0, seconds };
  }
  #fly(dt) {
    const { flight: f } = this, { camera } = this.engine;
    if (!f) return;
    f.t += dt / f.seconds;
    if (f.t >= 1 || f.from.distanceTo(camera.position) > 14) { this.flight = null; return; }
    const k = f.t * f.t * (3 - 2 * f.t), to = camera.fov;
    camera.position.lerpVectors(f.from, camera.position, k);
    camera.quaternion.slerpQuaternions(f.turn, camera.quaternion.clone(), k);
    camera.fov = f.fov + (to - f.fov) * k;
    camera.updateProjectionMatrix();
    this.trueFov = to;
  }

  #freePath(from, to) {
    const d = new THREE.Vector3().subVectors(to, from);
    const hit = this.physics.world.castRay(new RAPIER.Ray(from, d), 1, true, undefined, undefined, undefined, this.vehicle.body);
    return hit ? hit.timeOfImpact : 1;
  }

  /** Runs `seconds` of game time without drawing. Used by the automated play-through. */
  simulate(seconds, until) {
    for (let i = 0; i < seconds / FIXED_DT; i++) {
      this.pose.position.copy(this.vehicle.position); this.pose.quaternion.copy(this.vehicle.rotation);
      this.tick(FIXED_DT);
      this.physics.world.step();
      if (until?.(this)) return (i + 1) * FIXED_DT;
    }
    return seconds;
  }

  run() {
    let last = performance.now();
    this.engine.renderer.setAnimationLoop((now) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      if (!this.frozen) this.frame(dt);
    });
  }
}
