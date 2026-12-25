import * as THREE from 'three';

const MAX = 220;
// Particles per second at full effort, colour, and lift per surface.
const KINDS = {
  road: { rate: 85, color: [0.78, 0.64, 0.47], size: 0.55 }, dirt: { rate: 100, color: [0.72, 0.57, 0.41], size: 0.6 },
  gravel: { rate: 40, color: [0.62, 0.58, 0.53], size: 0.42 }, water: { rate: 90, color: [0.75, 0.82, 0.86], size: 0.3 },
  packed: { rate: 60, color: [0.9, 0.93, 0.98], size: 0.36 }, snow: { rate: 120, color: [0.95, 0.97, 1.0], size: 0.55 },
};

/** Dust (or spray) thrown up by the rear wheel. */
export class Dust {
  constructor(env, engine) {
    this.engine = engine;
    this.env = env;
    this.next = this.debt = 0;
    this.life = new Float32Array(MAX).fill(1);
    this.span = new Float32Array(MAX).fill(1);
    this.velocity = new Float32Array(MAX * 3);
    const g = (this.geometry = new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
    g.setAttribute('aState', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3)); // size, alpha, seed
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uScale: { value: 500 }, uLight: { value: new THREE.Color() }, uTerrainLight: env.uniforms.uTerrainLight, uTerrainRect: env.uniforms.uTerrainRect },
      vertexShader: /* glsl */`
        attribute vec3 aColor; attribute vec3 aState;
        varying vec3 vColor; varying vec2 vState;
        uniform float uScale; uniform vec3 uLight; uniform sampler2D uTerrainLight; uniform vec4 uTerrainRect;
        void main() {
          vec2 l = texture2D( uTerrainLight, ( position.xz - uTerrainRect.xy ) * uTerrainRect.zw ).rg;
          vColor = aColor * uLight * ( 0.3 * l.g + 0.7 * l.r );
          vState = aState.yz;
          vec4 mv = viewMatrix * vec4( position, 1.0 );
          gl_Position = projectionMatrix * mv;
          gl_PointSize = min( aState.x * uScale / max( - mv.z, 0.4 ), 420.0 );
        }`,
      fragmentShader: /* glsl */`
        varying vec3 vColor; varying vec2 vState;
        float hash( vec2 p ) { return fract( sin( dot( p, vec2( 12.99, 78.23 ) ) ) * 43758.5 ); }
        float noise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
          return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + 1.0 ), f.x ), f.y ); }
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float puff = noise( p * 1.8 + vState.y * 40.0 ) * 0.65 + noise( p * 4.5 - vState.y * 23.0 ) * 0.35;
          float a = smoothstep( 1.0, 0.1, length( p ) ) * smoothstep( 0.15, 0.85, puff ) * vState.x;
          if ( a < 0.004 ) discard;
          gl_FragColor = vec4( vColor, a );
        }`,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.p = new THREE.Vector3();
    this.f = new THREE.Vector3();
  }

  update(dt, vehicle, visual) {
    const { position, aColor, aState } = this.geometry.attributes, { life, span, velocity } = this;
    const { camera, renderer } = this.engine;
    this.material.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    this.material.uniforms.uLight.value.setRGB(1.35, 1.22, 1.06);

    const kind = KINDS[vehicle.surface], speed = Math.abs(vehicle.speed);
    if (kind && vehicle.wheels[1].grounded) {
      const effort = Math.min(1, speed / 24) ** 1.5 + Math.min(1, vehicle.slip / 4) * 0.9 + (vehicle.throttle > 0.7 && speed < 7 && speed > 0.5 ? 0.35 : 0) + vehicle.landing * 6;
      this.debt += kind.rate * effort * dt;
      this.f.set(0, 0, 1).applyQuaternion(visual.root.quaternion);
      while (this.debt >= 1) {
        this.p.setFromMatrixPosition((visual.rears ? visual.rears[this.next % 2] : visual.rear).matrixWorld);
        this.debt--;
        const i = (this.next = (this.next + 1) % MAX), r = () => Math.random() - 0.5, back = Math.random() * speed * dt;
        position.setXYZ(i, this.p.x + r() * 0.22 - this.f.x * (0.2 + back), this.p.y - vehicle.t.wheelRadius + 0.1, this.p.z + r() * 0.22 - this.f.z * (0.2 + back));
        velocity.set([this.f.x * speed * 0.38 + r() * 1.5, 0.45 + Math.random() * 1.1, this.f.z * speed * 0.38 + r() * 1.5], i * 3);
        aColor.setXYZ(i, ...kind.color);
        aState.setZ(i, Math.random());
        life[i] = 0;
        span[i] = (vehicle.surface === 'water' ? 0.5 : 1.3) + Math.random() * 1.1;
        aState.setX(i, kind.size);
      }
    } else this.debt = 0;

    for (let i = 0; i < MAX; i++) {
      if (life[i] >= 1) { aState.setY(i, 0); continue; }
      life[i] = Math.min(1, life[i] + dt / span[i]);
      const drag = Math.exp(-1.7 * dt), k = i * 3;
      // Mustang's afternoon wind blows up the valley.
      velocity[k] = velocity[k] * drag + 0.5 * dt;
      velocity[k + 1] *= drag;
      velocity[k + 2] = velocity[k + 2] * drag - 1.3 * dt;
      position.setXYZ(i, position.getX(i) + velocity[k] * dt, position.getY(i) + velocity[k + 1] * dt, position.getZ(i) + velocity[k + 2] * dt);
      aState.setX(i, aState.getX(i) + dt * 1.35 * (1 - life[i] * 0.5));
      aState.setY(i, 0.5 * Math.min(1, life[i] * 12) * (1 - life[i]) ** 1.4);
    }
    position.needsUpdate = aColor.needsUpdate = aState.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
