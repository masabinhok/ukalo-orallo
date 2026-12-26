import * as THREE from 'three';
import { hash2 } from '../levels/fields.js';

export const MORNING = 9.6; // the hour whose sun is in the sky picture
const MOON = new THREE.Vector3(-0.45, 0.72, 0.5).normalize();
const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Soft noise that repeats, for the clouds. */
function cloudNoise(size = 256) {
  const data = new Uint8Array(size * size), smooth = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let v = 0, sum = 0;
    for (let cells = 4, k = 1; cells <= 64; cells *= 2, k *= 0.55) {
      const u = (x / size) * cells, w = (y / size) * cells, a = Math.floor(u), b = Math.floor(w), h = (i, j) => hash2((a + i) % cells, (b + j) % cells, cells), fx = smooth(u - a), fy = smooth(w - b);
      v += k * ((h(0, 0) * (1 - fx) + h(1, 0) * fx) * (1 - fy) + (h(0, 1) * (1 - fx) + h(1, 1) * fx) * fy); sum += k;
    }
    data[y * size + x] = (v / sum) * 255;
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

const ORANGE = new THREE.Color(1, 0.42, 0.14); // low sun

/** Moves the sun: one hour of the city is one minute. Dusk, stars, street lamps and lit windows follow. */
export class Day {
  constructor(game, hour = MORNING) {
    const { env, farSun } = game.level, { scene, backdrop } = game.engine;
    Object.assign(this, { game, env, farSun, hour, timer: 0, lampTimer: 0 });
    this.base = { sun: env.sunDirection.clone(), haze: env.hazeColor.clone(), hazeSun: env.uniforms.uHazeSun.value.clone(), exposure: game.engine.exposure, light: env.csm.lights[0].intensity, color: env.csm.lights[0].color.clone(), sky: scene.environmentIntensity, far: farSun.intensity };
    this.azimuth = Math.atan2(this.base.sun.z, this.base.sun.x);
    this.u = { uSky: { value: env.background }, uTurn: { value: 0 }, uSunNow: { value: new THREE.Vector3() }, uSunWas: { value: this.base.sun.clone() }, uMoon: { value: MOON }, uDay: { value: 1 }, uDusk: { value: 0 }, uDark: { value: 0 }, uHorizon: { value: env.hazeColor }, uCloud: { value: cloudNoise() }, uDrift: { value: 0 } };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({
      uniforms: this.u, side: THREE.BackSide, depthWrite: false, depthTest: false,
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = ( projectionMatrix * vec4( mat3( modelViewMatrix ) * position, 1.0 ) ).xyww; }',
      fragmentShader: /* glsl */`
        uniform sampler2D uSky; uniform float uTurn, uDay, uDusk, uDark; uniform sampler2D uCloud; uniform float uDrift; uniform vec3 uSunNow, uSunWas, uMoon, uHorizon; varying vec3 d;
        float h3( vec3 p ) { return fract( sin( dot( p, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 ); }
        void main() {
          vec3 v = normalize( d );
          float c = cos( uTurn ), s = sin( uTurn );
          vec3 q = vec3( v.x * c + v.z * s, v.y, - v.x * s + v.z * c ); // back to where the picture was taken
          vec2 at = vec2( atan( q.z, q.x ) * 0.15915494 + 0.5, asin( clamp( q.y, -1.0, 1.0 ) ) * 0.31830989 + 0.5 );
          vec3 sky = min( textureLod( uSky, at, 0.0 ).rgb, vec3( 2.2 ) ); // the sun in the picture is replaced
          float toSun = max( dot( v, uSunNow ), 0.0 ), up = max( v.y, 0.0 );
          vec3 color = sky * uDay;
          color += uDusk * ( vec3( 0.9, 0.3, 0.09 ) * exp( - up * 6.0 ) * ( 0.35 + 0.9 * pow( toSun, 3.0 ) ) + vec3( 0.12, 0.09, 0.2 ) * exp( - up * 1.6 ) );
          color += uDark * mix( vec3( 0.02, 0.026, 0.05 ), vec3( 0.004, 0.007, 0.018 ), smoothstep( 0.0, 0.6, up ) );
          vec3 cell = floor( v * 190.0 );
          float star = h3( cell );
          color += uDark * step( 0.9975, star ) * smoothstep( 0.05, 0.3, v.y ) * smoothstep( 0.5, 0.1, length( fract( v * 190.0 ) - 0.5 ) ) * ( 0.3 + 1.2 * fract( star * 9173.0 ) );
          color += vec3( 38.0, 27.0, 15.0 ) * smoothstep( 0.99985, 0.99995, toSun ) * step( - 0.02, uSunNow.y ) + vec3( 1.2, 0.85, 0.5 ) * pow( toSun, 700.0 ) * uDay;
          float moon = dot( v, uMoon );
          color += uDark * ( vec3( 1.7, 1.75, 1.8 ) * smoothstep( 0.99988, 0.99993, moon ) + vec3( 0.03, 0.035, 0.05 ) * pow( max( moon, 0.0 ), 180.0 ) );
          if ( v.y > 0.015 ) {
            // Fair-weather clouds on a flat layer: thick ones far off, thin veils overhead.
            vec2 p = v.xz / ( v.y + 0.09 ) * 0.052 + vec2( uDrift, uDrift * 0.4 ), toLight = uSunNow.xz * 0.012;
            float big = texture2D( uCloud, p * 0.6 ).r, fine = texture2D( uCloud, p * 2.3 + 0.37 ).r, thread = texture2D( uCloud, p * 7.9 ).r;
            float body = big * 0.62 + fine * 0.27 + thread * 0.11, behind = texture2D( uCloud, ( p + toLight ) * 0.6 ).r * 0.62 + fine * 0.27 + 0.055;
            float cover = smoothstep( 0.515, 0.66, body ) * smoothstep( 0.015, 0.11, v.y ) * mix( 0.92, 0.5, smoothstep( 0.2, 0.75, v.y ) );
            float lit = clamp( 0.62 + ( body - behind ) * 5.0, 0.0, 1.0 );
            vec3 white = uDay * mix( vec3( 0.50, 0.56, 0.66 ), vec3( 1.42, 1.36, 1.26 ), lit ) + uDusk * mix( vec3( 0.10, 0.07, 0.10 ), vec3( 0.95, 0.40, 0.16 ), lit * ( 0.4 + 0.6 * toSun ) ) + uDark * vec3( 0.014, 0.017, 0.028 );
            white += vec3( 1.0, 0.85, 0.6 ) * pow( toSun, 24.0 ) * uDay * 0.6;
            color = mix( color, white, cover );
          }
          gl_FragColor = vec4( mix( uHorizon, color, smoothstep( -0.02, 0.03, v.y ) ), 1.0 );
        }`,
    }));
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;
    backdrop.background = null;
    backdrop.add(this.dome);
    this.apply();
  }

  /** 0 by day, 1 at night. */
  get dark() { return this.u.uDark.value; }

  apply() {
    const { env, base, u, farSun, game } = this, { scene, backdrop } = game.engine;
    const arc = ((this.hour - 6) / 12) * Math.PI, height = Math.sin(arc), low = height < 0 ? Math.max(-0.5, height) : height;
    // The path goes through the sun of the picture, from east by south to west.
    const el = low * 1.18, az = this.azimuth + ((this.hour - MORNING) / 12) * Math.PI, sun = u.uSunNow.value.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
    const day = step(-0.1, 0.32, height), dusk = step(-0.28, 0.0, height) * (1 - step(0.02, 0.42, height)), dark = 1 - step(-0.22, 0.06, height);
    u.uTurn.value = az - this.azimuth;
    u.uDay.value = day; u.uDusk.value = dusk; u.uDark.value = dark;
    const night = height < -0.05, warm = 1 - step(0.03, 0.5, height);
    const strength = night ? 0.13 * step(0.05, 0.2, -height) : step(-0.03, 0.22, height), color = (this.color ??= new THREE.Color()).copy(base.color);
    if (night) color.setRGB(0.5, 0.68, 1); else color.lerp(ORANGE, warm * 0.85);
    const from = night ? MOON : sun;
    env.sunDirection.copy(from);
    if (from.y < 0.06) env.sunDirection.setY(0.06).normalize(); // shadows of endless length help nobody
    env.csm.lightDirection.copy(env.sunDirection).negate();
    for (const l of env.csm.lights) { l.intensity = base.light * strength; l.color.copy(color); }
    farSun.intensity = base.far * strength; farSun.color.copy(color); farSun.position.copy(env.sunDirection);
    scene.environmentIntensity = backdrop.environmentIntensity = base.sky * (0.07 + 0.93 * day + 0.2 * dusk);
    scene.environmentRotation.y = backdrop.environmentRotation.y = -u.uTurn.value;
    env.hazeColor.copy(base.haze).multiplyScalar(day * 0.97);
    env.hazeColor.r += 0.26 * dusk + 0.012 * dark; env.hazeColor.g += 0.12 * dusk + 0.017 * dark; env.hazeColor.b += 0.1 * dusk + 0.034 * dark;
    env.uniforms.uHazeSun.value.copy(base.hazeSun).multiplyScalar(day).lerp(ORANGE, dusk * 0.6).lerp(env.hazeColor, dark);
    env.uniforms.uNight.value = dark;
    game.engine.exposure = base.exposure * (1 + 0.75 * dark);
  }

  /** The closest street lamps; they hang on the poles, see CityBuildings. */
  #lamps(p) {
    const found = [];
    for (const n of this.game.level.streets.around(p.x, p.z, 85)) {
      const { points, half: w, paving } = n.street, i = points.indexOf(n);
      if (i < 2 || (i - 2) % 5 || w < 1.7 || (paving === 0 && w < 2) || hash2(n.id, 3, 5) < 0.15) continue;
      const a = points[i - 1], l = Math.hypot(n.x - a.x, n.z - a.z) || 1, k = w - 0.6, x = n.x - ((n.z - a.z) / l) * k, z = n.z + ((n.x - a.x) / l) * k;
      found.push([Math.hypot(x - p.x, z - p.z), x, this.game.level.terrain.heightAt(x, z), z]);
    }
    found.sort((a, b) => a[0] - b[0]);
    this.env.uniforms.uLamps.value.forEach((v, i) => { const f = found[i]; if (f) v.set(f[1], f[2], f[3], 1 - step(60, 82, f[0])); else v.w = 0; });
  }

  update(dt, position, riding) {
    this.hour = (this.hour + dt / 60) % 24;
    this.u.uDrift.value += dt * 0.0006;
    if ((this.timer -= dt) < 0) { this.timer = 1; this.apply(); }
    const { uHead, uHeadDir } = this.env.uniforms;
    uHead.value.set(position.x, position.y + 0.9, position.z, this.dark > 0.02 && riding ? 1 : 0);
    if (riding) uHeadDir.value.set(Math.sin(this.game.vehicleYaw), -0.06, Math.cos(this.game.vehicleYaw)).normalize();
    if (this.dark > 0.02 && (this.lampTimer -= dt) < 0) { this.lampTimer = 0.5; this.#lamps(position); }
  }

  /** Back to the light the level was made with. */
  dispose() {
    this.hour = MORNING; this.apply();
    const { scene, backdrop } = this.game.engine, { env, base } = this;
    env.sunDirection.copy(base.sun); env.csm.lightDirection.copy(base.sun).negate(); this.farSun.position.copy(base.sun);
    env.hazeColor.copy(base.haze); env.uniforms.uHazeSun.value.copy(base.hazeSun); env.uniforms.uNight.value = 0;
    for (const l of env.csm.lights) { l.intensity = base.light; l.color.copy(base.color); }
    this.farSun.intensity = base.far; this.farSun.color.copy(base.color);
    scene.environmentIntensity = backdrop.environmentIntensity = base.sky;
    scene.environmentRotation.y = backdrop.environmentRotation.y = 0;
    this.game.engine.exposure = base.exposure;
    backdrop.remove(this.dome); backdrop.background = env.background;
    this.u.uCloud.value.dispose(); this.dome.geometry.dispose(); this.dome.material.dispose();
  }
}
