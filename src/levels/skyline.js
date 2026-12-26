import * as THREE from 'three';
import { BACKDROP_SCALE } from '../core/engine.js';

// As written by scripts/build-skyline.mjs: degrees from north, and degrees above the horizon.
const FROM = -105, TO = 105, HIGH = 8.2, RISE = 1.45; // drawn higher than in reality, the way they look to the eye

/** The snow mountains beyond the hills, painted on a wide band that stays far away. */
export async function createSkyline(env) {
  const map = await new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}assets/kathmandu/skyline.webp`);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const radius = 58000 / BACKDROP_SCALE, high = Math.tan((HIGH * Math.PI) / 180) * RISE * radius, rad = Math.PI / 180;
  const pos = [], uv = [], index = [], steps = 72;
  for (let i = 0; i <= steps; i++) {
    const a = (FROM + ((TO - FROM) * i) / steps) * rad, x = Math.sin(a) * radius, z = -Math.cos(a) * radius;
    pos.push(x, 0, z, x, high, z); uv.push(i / steps, 0, i / steps, 1);
    if (i < steps) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  }
  const g = new THREE.BufferGeometry().setIndex(index);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const was = env.hazeColor.clone(), light = { value: new THREE.Color(1, 1, 1) };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, light }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: `uniform sampler2D map; uniform vec3 light; varying vec2 u;
      void main() { vec4 c = texture2D( map, u ); gl_FragColor = vec4( c.rgb * light * 1.15, c.a * smoothstep( 0.0, 0.10, u.y ) ); }`,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 5;
  // The band follows the camera; its light follows the haze through the day.
  mesh.onBeforeRender = (_, __, camera) => { light.value.setRGB(env.hazeColor.r / was.r, env.hazeColor.g / was.g, env.hazeColor.b / was.b); mesh.position.set(camera.position.x, 0, camera.position.z); mesh.updateMatrixWorld(); mesh.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld); };
  return mesh;
}
