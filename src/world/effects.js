import * as THREE from 'three';

const LINES = 24, DOTS = 260;

/** Tracers, muzzle flashes, sparks and dust: two draw calls for all of them. */
export class Effects {
  constructor() {
    this.group = new THREE.Group();
    const line = new THREE.BufferGeometry();
    line.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LINES * 6), 3));
    line.setAttribute('color', new THREE.BufferAttribute(new Float32Array(LINES * 6), 3));
    this.lines = new THREE.LineSegments(line, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    const dot = new THREE.BufferGeometry();
    dot.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DOTS * 3), 3));
    dot.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(DOTS * 4), 4));
    dot.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(DOTS), 1));
    this.dots = new THREE.Points(dot, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uHeight: { value: 1000 } }, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'attribute vec4 aColor; attribute float aSize; uniform float uHeight; varying vec4 vColor; void main(){ vColor = aColor; vec4 p = modelViewMatrix * vec4( position, 1.0 ); gl_Position = projectionMatrix * p; gl_PointSize = aSize * uHeight * projectionMatrix[1][1] * 0.5 / max( 0.1, -p.z ); }',
      fragmentShader: 'varying vec4 vColor; void main(){ float r = length( gl_PointCoord - 0.5 ) * 2.0; float k = smoothstep( 1.0, 0.1, r ); gl_FragColor = vColor * k; }',
    }));
    for (const o of [this.lines, this.dots]) { o.frustumCulled = false; this.group.add(o); }
    this.trails = []; this.bits = [];
  }

  tracer(a, b) { this.trails.push({ a: { x: a.x, y: a.y, z: a.z }, b: { x: b.x, y: b.y, z: b.z }, life: 1 }); if (this.trails.length > LINES) this.trails.shift(); }
  #bit(p, v, size, grow, life, color, solid, fall) { this.bits.push({ x: p.x, y: p.y, z: p.z, v, size, grow, life, age: 0, color, solid, fall }); if (this.bits.length > DOTS) this.bits.shift(); }

  flash(p) { this.#bit(p, [0, 0, 0], 0.34, 0, 0.045, [9, 5.5, 2], 0, 0); this.#bit(p, [0, 0.5, 0], 0.12, 0.7, 0.5, [0.3, 0.3, 0.3], 0.22, 0); }
  /** A bullet in a wall: a puff of plaster and a few sparks. */
  impact(p, n) {
    const r = () => Math.random() - 0.5;
    for (let i = 0; i < 4; i++) this.#bit(p, [n.x * 1.2 + r(), n.y + 0.5 + r(), n.z * 1.2 + r()], 0.09, 0.8, 0.55, [0.42, 0.36, 0.3], 0.5, 1);
    for (let i = 0; i < 3; i++) this.#bit(p, [n.x * 3 + r() * 4, n.y * 3 + 1.5 + r() * 3, n.z * 3 + r() * 4], 0.025, 0, 0.3, [6, 3.2, 1], 0, 9);
  }
  /** Metal on metal. */
  sparks(p, n, count) { const r = () => Math.random() - 0.5; for (let i = 0; i < count; i++) this.#bit(p, [n.x * 3 + r() * 6, 1.5 + r() * 4, n.z * 3 + r() * 6], 0.03, 0, 0.35 + Math.random() * 0.25, [7, 3.6, 1.1], 0, 9); for (let i = 0; i < count / 3; i++) this.#bit(p, [r() * 3, 1 + r(), r() * 3], 0.06, 0.5, 0.6, [0.3, 0.3, 0.32], 0.35, 3); }
  /** From a damaged engine: thin and grey, darker when it is bad. */
  smoke(p, bad) { const r = () => Math.random() - 0.5, c = 0.34 - 0.2 * bad; this.#bit(p, [r() * 0.3, 1.1 + r() * 0.3, r() * 0.3], 0.16, 0.75, 1.5, [c, c, c], 0.22 + 0.16 * bad, -0.2); }
  /** A hit on a person shows as dust from the clothes, never as blood. */
  cloth(p) { const r = () => Math.random() - 0.5; for (let i = 0; i < 4; i++) this.#bit(p, [r() * 1.6, r(), r() * 1.6], 0.1, 0.6, 0.35, [0.5, 0.47, 0.42], 0.4, 0); }

  update(dt, height) {
    this.dots.material.uniforms.uHeight.value = height;
    const lp = this.lines.geometry.attributes.position, lc = this.lines.geometry.attributes.color;
    this.trails = this.trails.filter((t) => (t.life -= dt * 11) > 0);
    this.trails.forEach(({ a, b, life }, i) => { lp.setXYZ(i * 2, a.x, a.y, a.z); lp.setXYZ(i * 2 + 1, b.x, b.y, b.z); lc.setXYZ(i * 2, life * 0.4, life * 0.3, life * 0.15); lc.setXYZ(i * 2 + 1, life * 2.4, life * 1.7, life * 0.8); });
    this.lines.geometry.setDrawRange(0, this.trails.length * 2);
    this.lines.visible = this.trails.length > 0;
    lp.needsUpdate = lc.needsUpdate = true;
    const { position: p, aColor: c, aSize: s } = this.dots.geometry.attributes;
    this.bits = this.bits.filter((b) => (b.age += dt) < b.life);
    this.bits.forEach((b, i) => {
      b.v[1] -= b.fall * dt; b.x += b.v[0] * dt; b.y += b.v[1] * dt; b.z += b.v[2] * dt;
      const k = 1 - b.age / b.life, a = b.solid * k, m = b.solid ? a : k;
      p.setXYZ(i, b.x, b.y, b.z); c.setXYZW(i, b.color[0] * m, b.color[1] * m, b.color[2] * m, a); s.setX(i, b.size + b.grow * b.age);
    });
    this.dots.geometry.setDrawRange(0, this.bits.length);
    this.dots.visible = this.bits.length > 0;
    p.needsUpdate = c.needsUpdate = s.needsUpdate = true;
  }

  dispose() { for (const o of [this.lines, this.dots]) { o.geometry.dispose(); o.material.dispose(); } }
}
