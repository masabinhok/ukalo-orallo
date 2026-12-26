import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadModel } from '../core/models.js';
import { unpacked } from '../people/bodies.js';

export const FLEET = {
  motorbike: { length: 2, width: 0.7, height: 1.1, two: true }, motorbike_rider: { length: 2, width: 0.7, height: 1.7, two: true },
  scooter: { length: 1.8, width: 0.7, height: 1.1, two: true }, scooter_rider: { length: 1.8, width: 0.7, height: 1.7, two: true },
  taxi: { length: 3.4, width: 1.5, height: 1.45 }, micro: { length: 4.7, width: 1.75, height: 1.95 }, truck: { length: 5.5, width: 2.05, height: 2.2 },
  superbike: { length: 2.05, width: 0.7, height: 1.1, two: true }, superbike_rider: { length: 2.05, width: 0.7, height: 1.6, two: true }, supercar: { length: 4.5, width: 1.98, height: 1.18 },
  jeep: { length: 3.85, width: 1.76, height: 1.75 }, police: { length: 3.85, width: 1.76, height: 1.8 },
};
const CAPACITY = 40;

/** One geometry with colour, gloss and lamp numbers at every vertex, so a vehicle is a single draw call. */
export function vehicleGeometry(node, skip) {
  const parts = [], walk = (o) => {
    if (skip?.test(o.name)) return;
    if (o.isMesh) {
      const g = unpacked(o.geometry, o.matrixWorld), n = g.attributes.position.count, { color: c, roughness, metalness, name } = o.material;
      const lamp = /^Paint/.test(name) ? 1 : /^(HeadLamp|Lens)/.test(name) ? 2 : /^Tail/.test(name) ? 3 : /^BeaconRed/.test(name) ? 4 : /^BeaconBlue/.test(name) ? 5 : 0;
      g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3));
      g.setAttribute('aFinish', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [roughness, metalness, lamp][i % 3]), 3));
      g.setIndex([...o.geometry.index.array]);
      parts.push(g);
    }
    o.children.forEach(walk);
  };
  walk(node);
  return mergeGeometries(parts);
}

/** `lacquer`: a clear coat over the paint and the glass, for the car close to the camera. */
export function vehicleMaterial(env, lacquer = false) {
  const brake = { value: 0 };
  const material = env.patch(lacquer ? new THREE.MeshPhysicalMaterial({ vertexColors: true, clearcoat: 1, clearcoatRoughness: 0.03 }) : new THREE.MeshStandardMaterial({ vertexColors: true }), {
    key: lacquer ? 'fleet-lacquer' : 'fleet',
    extend: (shader) => {
      shader.uniforms.uBrake = brake;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aFinish; attribute vec4 aDent; varying vec3 vFinish;')
        // One dent: the sheet metal around the blow moves towards the middle of the car.
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat bent = max( aDent.w, 0.0 ) * smoothstep( 0.95, 0.1, distance( transformed, aDent.xyz ) ) * smoothstep( 0.34, 0.46, transformed.y ) * smoothstep( 0.9, 0.74, transformed.y );\ntransformed += normalize( vec3( 0.0, 0.7, 0.0 ) - aDent.xyz + 1e-4 ) * bent * ( 0.6 + 0.4 * sin( transformed.y * 31.0 + transformed.z * 23.0 ) );')
        .replace('#include <color_vertex>', 'vColor = vec4( color.rgb, 1.0 ); vFinish = aFinish;\n#ifdef USE_INSTANCING_COLOR\nif ( aFinish.z > 0.5 && aFinish.z < 1.5 ) vColor = vec4( instanceColor.rgb, 1.0 );\n#endif');
      shader.fragmentShader = shader.fragmentShader.replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\nvarying vec3 vFinish; uniform float uBrake;${env.lamps ? '' : ' uniform float uNight;'}`)
        .replace('#include <emissivemap_fragment>', `if ( vFinish.z > 3.5 ) totalEmissiveRadiance += step( 0.5, fract( uTime * 2.2 + ( vFinish.z > 4.5 ? 0.5 : 0.0 ) ) ) * ( vFinish.z > 4.5 ? vec3( 0.1, 0.5, 5.0 ) : vec3( 5.0, 0.12, 0.06 ) );
          else if ( vFinish.z > 1.5 ) totalEmissiveRadiance += vFinish.z > 2.5 ? vec3( 1.0, 0.03, 0.015 ) * ( uNight + uBrake * 2.2 ) : uNight * vec3( 5.0, 4.4, 3.4 );`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFinish.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.y;')
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>${lacquer ? '\nmaterial.clearcoat *= max( step( 0.5, vFinish.z ), 0.0 );' : ''}`);
    },
  });
  material.userData.brake = brake;
  return material;
}

/** Draws all traffic: one instanced mesh per kind, tinted for each vehicle. */
export class Fleet {
  static async load(env) { return new Fleet(env, await loadModel('traffic')); }

  constructor(env, model) {
    this.items = new Set();
    this.group = new THREE.Group();
    this.material = vehicleMaterial(env);
    model.updateMatrixWorld(true);
    this.meshes = Object.fromEntries(Object.keys(FLEET).map((kind) => {
      const mesh = new THREE.InstancedMesh(vehicleGeometry(model.getObjectByName(kind)), this.material, CAPACITY);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 3), 3);
      mesh.dents = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4);
      mesh.geometry.setAttribute('aDent', mesh.dents);
      Object.assign(mesh, { count: 0, frustumCulled: false, castShadow: true, receiveShadow: true });
      this.group.add(mesh);
      return [kind, mesh];
    }));
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.one = new THREE.Vector3(1, 1, 1); this.at = new THREE.Vector3(); this.turn = new THREE.Quaternion();
    this.frustum = new THREE.Frustum(); this.sphere = new THREE.Sphere(new THREE.Vector3(), 3.5);
  }

  /** item: { kind, position, yaw, pitch, lean, color } */
  update(camera, alpha = 1) {
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const m of Object.values(this.meshes)) m.count = 0;
    for (const i of this.items) {
      const mesh = this.meshes[i.kind], d = i.position.distanceTo(camera.position);
      if (d > 260 || mesh.count >= CAPACITY) continue;
      this.sphere.center.copy(i.position);
      if (d > 20 && !this.frustum.intersectsSphere(this.sphere)) continue;
      // Between the last two steps of the game, so that the picture is as smooth as the screen.
      const now = i.quaternion ?? this.q.setFromEuler(this.e.set(i.pitch, i.yaw, -i.lean, 'YXZ')), was = i.was;
      if (was && was.position.distanceToSquared(i.position) < 4) { this.at.lerpVectors(was.position, i.position, alpha); this.turn.slerpQuaternions(was.quaternion, now, alpha); } else { this.at.copy(i.position); this.turn.copy(now); }
      mesh.setMatrixAt(mesh.count, this.m.compose(this.at, this.turn, this.one));
      if (i.dent) mesh.dents.setXYZW(mesh.count, ...i.dent); else mesh.dents.setW(mesh.count, 0);
      mesh.instanceColor.setXYZ(mesh.count++, ...i.color);
    }
    for (const m of Object.values(this.meshes)) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = m.dents.needsUpdate = true; }
  }

  /** Keeps where everything stands before the next step. */
  remember() {
    for (const i of this.items) {
      i.was ??= { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() };
      i.was.position.copy(i.position);
      if (i.quaternion) i.was.quaternion.copy(i.quaternion); else i.was.quaternion.setFromEuler(this.e.set(i.pitch, i.yaw, -i.lean, 'YXZ'));
    }
  }

  dispose() { for (const m of Object.values(this.meshes)) { m.geometry.dispose(); m.dispose(); } this.material.dispose(); }
}
