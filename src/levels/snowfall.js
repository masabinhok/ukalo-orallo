import * as THREE from 'three';

const BOX = [46, 20, 46]; // metres around the camera

/** Fine snow in the wind. The flakes stay in a box that moves with the camera, so there are never many. */
export function createSnowfall(count, wind) {
  const at = new Float32Array(count * 3), g = new THREE.BufferGeometry();
  for (let i = 0; i < count * 3; i++) at[i] = Math.random();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uEye: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector3(...wind) }, uScale: { value: 500 } },
    vertexShader: /* glsl */`
      uniform float uTime, uScale; uniform vec3 uEye, uWind; varying float vSoft;
      void main() {
        const vec3 box = vec3( ${BOX.map((v) => v.toFixed(1)).join(', ')} );
        float own = 0.7 + 0.6 * fract( position.x * 91.7 );
        vec3 p = position * box + uWind * uTime * own + vec3( sin( uTime * 1.3 + position.z * 40.0 ), 0.0, cos( uTime * 1.1 + position.x * 40.0 ) ) * 0.35;
        vec3 off = mod( p - uEye, box ) - box * 0.5;
        vec4 v = viewMatrix * vec4( uEye + off, 1.0 );
        float d = - v.z;
        gl_Position = projectionMatrix * v;
        gl_PointSize = clamp( uScale * ( 0.018 + 0.016 * own ) / max( d, 0.5 ), 1.0, 7.0 );
        vSoft = smoothstep( 0.6, 2.0, d ) * smoothstep( 23.0, 12.0, d ) * 0.75;
      }`,
    fragmentShader: /* glsl */`
      varying float vSoft;
      void main() {
        float a = smoothstep( 0.5, 0.15, length( gl_PointCoord - 0.5 ) );
        gl_FragColor = vec4( vec3( 0.93, 0.95, 1.0 ), a * vSoft );
      }`,
  });
  const points = new THREE.Points(g, material);
  points.frustumCulled = false;
  points.renderOrder = 5;
  points.step = (dt, camera) => {
    material.uniforms.uTime.value += dt;
    material.uniforms.uEye.value.copy(camera.position);
    material.uniforms.uScale.value = innerHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
  };
  return points;
}
