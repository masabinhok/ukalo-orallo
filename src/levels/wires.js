import * as THREE from 'three';

/** Power lines from pairs of points. */
export function createWires(env, points) {
  return new THREE.LineSegments(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3)),
    env.patch(new THREE.LineBasicMaterial({ color: 0x15120f, transparent: true, depthWrite: false }), {
      key: 'wire',
      // Lines stay one pixel wide, so they have to fade out instead of getting thinner.
      extend: (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.a *= clamp( 14.0 / distance( vWorld, cameraPosition ), 0.0, 0.85 ) * smoothstep( 260.0, 120.0, distance( vWorld, cameraPosition ) );')
          .replace('#include <map_pars_fragment>', '');
      },
    }),
  );
}
