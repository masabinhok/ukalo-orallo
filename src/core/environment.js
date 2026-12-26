import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { CSM } from 'three/addons/csm/CSM.js';
import { BACKDROP_SCALE } from './engine.js';

const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
white.needsUpdate = true;

/**
 * Sky, sun, cascaded shadows and aerial perspective for one level.
 *
 * Every lit material must go through `patch()`: it connects the material to the
 * shadow cascades, the baked terrain light (sun and sky visibility) and the haze.
 */
export class Environment {
  /**
   * @param {object} o
   * @param {string} o.hdri         equirectangular sky without ground
   * @param {number} o.sunAzimuth   wanted sun direction, radians from +X towards +Z
   * @param {number} o.shadowLayers most shadow cascades; a street needs fewer than a wide valley
   * @param {number} o.shadowReach  share of the preset's shadow distance
   * @param {number[]} o.shade      tint of the light in the shade
   * @param {number[]} o.ground     average ground albedo, used as bounce light
   */
  static async load(engine, o) {
    const tex = await new HDRLoader().setDataType(THREE.FloatType).loadAsync(o.hdri);
    return new Environment(engine, tex, o);
  }

  constructor(engine, sky, o) {
    this.engine = engine;
    this.lamps = !!o.lamps;
    this.#prepareSky(sky, o);

    const { quality, scene, camera } = engine;
    engine.exposure = o.exposure ?? 1;
    this.csm = new CSM({
      parent: scene, camera, cascades: Math.min(quality.cascades, o.shadowLayers ?? 3), maxFar: quality.shadowFar * (o.shadowReach ?? 1), mode: 'practical',
      shadowMapSize: quality.shadowMap, lightDirection: this.sunDirection.clone().negate(),
      lightIntensity: o.sunIntensity ?? 4, lightNear: 1, lightFar: 900, lightMargin: 220, shadowBias: -0.00025,
    });
    this.csm.fade = true;
    for (const l of this.csm.lights) {
      l.color.set(o.sunColor ?? 0xfff0dc);
      l.shadow.normalBias = 0.03;
      l.shadow.radius = 1.6;
    }
    this.csm.updateFrustums();
    this.fov = camera.fov;

    this.uniforms = {
      uSunDir: { value: this.sunDirection },
      uHazeColor: { value: this.hazeColor },
      uHazeSun: { value: this.hazeColor.clone().lerp(new THREE.Color(1.5, 1.25, 0.95), 0.55) },
      // density per metre, height falloff per metre, reference height
      uHaze: { value: new THREE.Vector3(o.haze?.density ?? 0.00012, o.haze?.falloff ?? 0.0007, o.haze?.base ?? 0) },
      uTerrainLight: { value: white },
      uTerrainRect: { value: new THREE.Vector4(0, 0, 1, 1) },
      uTime: { value: 0 },
      // Colour of the shade: in a city the light from sunlit walls warms the blue of the sky.
      uShade: { value: new THREE.Vector3(...(o.shade ?? [1, 1, 1])) },
      // Night, only in levels made with `lamps`: how dark it is, street lamps, and the player's headlight.
      uNight: { value: 0 }, uLamps: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4()) }, uHead: { value: new THREE.Vector4() }, uHeadDir: { value: new THREE.Vector3(0, 0, 1) },
    };
  }

  #prepareSky(tex, o) {
    const { width: w, height: h } = tex.image;
    const src = tex.image.data;
    let best = -1, sunX = 0, sunY = 0;
    for (let i = 0; i < w * h; i++) {
      const l = src[i * 4] + src[i * 4 + 1] + src[i * 4 + 2];
      if (l > best) { best = l; sunX = i % w; sunY = Math.floor(i / w); }
    }
    // Roll the columns so the sun sits at the wanted azimuth, instead of rotating the map.
    const wantX = Math.round(((o.sunAzimuth / (2 * Math.PI)) + 0.5) * w);
    const shift = ((sunX - wantX) % w + w) % w;
    const elevation = Math.PI * (0.5 - (sunY + 0.5) / h);
    this.sunDirection = new THREE.Vector3(
      Math.cos(elevation) * Math.cos(o.sunAzimuth), Math.sin(elevation), Math.cos(elevation) * Math.sin(o.sunAzimuth),
    ).normalize();

    const horizon = [0, 0, 0], band = Math.round(h * 0.03);
    for (let y = h / 2 - band; y < h / 2; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
      horizon[c] += Math.min(src[(y * w + x) * 4 + c], 4) / (band * w);
    }
    this.hazeColor = new THREE.Color(horizon[0] * 0.62, horizon[1] * 0.76, horizon[2] * 0.98);

    const env = new Float32Array(src.length), bg = new Float32Array(src.length);
    const g = o.ground ?? [0.4, 0.32, 0.24];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const d = (y * w + x) * 4;
      const s = (y * w + ((x + shift) % w)) * 4;
      for (let c = 0; c < 3; c++) {
        // The directional light replaces the sun, so its peak is clamped in the reflections.
        const below = y >= h / 2;
        env[d + c] = below ? g[c] * 1.7 : Math.min(src[s + c], 9);
        bg[d + c] = below ? this.hazeColor.toArray()[c] : Math.min(src[s + c], 40);
      }
      env[d + 3] = bg[d + 3] = 1;
    }
    const make = (data) => {
      const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType, THREE.EquirectangularReflectionMapping);
      t.flipY = tex.flipY;
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.colorSpace = THREE.LinearSRGBColorSpace;
      t.needsUpdate = true;
      return t;
    };
    const pmrem = new THREE.PMREMGenerator(this.engine.renderer);
    const envTex = make(env);
    this.envTarget = pmrem.fromEquirectangular(envTex);
    envTex.dispose();
    pmrem.dispose();
    tex.dispose();
    this.background = make(bg);
    const { scene, backdrop } = this.engine;
    scene.environment = backdrop.environment = this.envTarget.texture;
    scene.environmentIntensity = backdrop.environmentIntensity = o.skyIntensity ?? 1;
    backdrop.background = this.background;
  }

  /** Terrain light map: R = sun visibility, G = sky visibility, over a world-space rectangle. */
  setTerrainLight(texture, minX, minZ, sizeX, sizeZ) {
    this.uniforms.uTerrainLight.value = texture;
    this.uniforms.uTerrainRect.value.set(minX, minZ, 1 / sizeX, 1 / sizeZ);
  }

  /**
   * @param {THREE.Material} material
   * @param {object} [o]
   * @param {(shader) => void} [o.extend]  extra shader edits; runs before the shared ones
   * @param {string} [o.key]               program cache key; needed with `extend`
   * @param {boolean} [o.matt]             very rough surface: its sky reflection is taken from the ambient light
   * @param {boolean} [o.backdrop]         material lives in the 1:20 backdrop scene
   */
  patch(material, { extend, key = 'std', backdrop = false, matt = backdrop } = {}) {
    if (material.userData.patched) return material;
    material.userData.patched = true;
    const lit = !!material.isMeshStandardMaterial, lamps = this.lamps && lit && !backdrop;
    if (lit && !backdrop) this.csm.setupMaterial(material);
    const base = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      base?.call(material, shader, renderer);
      Object.assign(shader.uniforms, this.uniforms);
      extend?.(shader);
      const scale = backdrop ? BACKDROP_SCALE.toFixed(1) : '1.0';
      shader.vertexShader = shader.vertexShader
        .replace('#include <fog_pars_vertex>', 'varying vec3 vWorld;')
        .replace('#include <fog_vertex>', 'vWorld = mvPosition.xyz * mat3( viewMatrix ) + cameraPosition;');
      let f = shader.fragmentShader
        .replace('#include <fog_pars_fragment>', HAZE_PARS)
        .replace('#include <fog_fragment>', `gl_FragColor.rgb = applyHaze( gl_FragColor.rgb, vWorld, cameraPosition, ${scale} );`);
      if (lit) {
        const lights = THREE.ShaderChunk.lights_fragment_begin.replaceAll(
          /getDirectionalLightInfo\((.*?)directLight \);/g, '$& directLight.color *= terrainLight.r;',
        );
        // Two texture lookups per pixel less; at this roughness both give the same soft light.
        if (matt) f = f.replace('#include <lights_fragment_maps>', MATT_MAPS);
        f = f
          .replace('#include <lights_fragment_begin>', `
            vec2 terrainLight = ${backdrop ? 'vec2( 1.0 )' : 'sampleTerrainLight( vWorld )'};
            ${lights}`)
          .replace('#include <aomap_fragment>', `#include <aomap_fragment>
            reflectedLight.indirectDiffuse *= terrainLight.g * uShade;
            reflectedLight.indirectSpecular *= terrainLight.g;
            ${lamps ? 'if ( uNight > 0.02 ) reflectedLight.indirectDiffuse += diffuseColor.rgb * lampLight( vWorld, normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz ) );' : ''}`);
        if (lamps) f = f.replace('void main() {', `${LAMP_PARS}\nvoid main() {`);
      }
      shader.fragmentShader = f;
    };
    material.customProgramCacheKey = () => `ukalo-${key}-${backdrop}-${matt}-${lamps}`;
    return material;
  }

  patchTree(root) {
    root.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) this.patch(m);
    });
    return root;
  }

  update(dt) {
    this.uniforms.uTime.value += dt;
    const { camera } = this.engine;
    // Rebuilding the cascades is only needed when the field of view really changed.
    if (Math.abs(camera.fov - this.fov) > 0.6) this.refresh();
    camera.updateMatrixWorld();
    this.csm.update();
    // Far cascades change slowly on screen: redraw the second every 2nd frame, the third every 3rd.
    this.tick = (this.tick ?? 0) + 1;
    const jumped = !this.lastEye || this.lastEye.distanceTo(camera.position) > 8;
    (this.lastEye ??= new THREE.Vector3()).copy(camera.position);
    this.csm.lights.forEach((l, i) => {
      l.shadow.autoUpdate = false;
      if (i === 0 || jumped || !l.shadow.map || this.tick % (i + 1) === 0) l.shadow.needsUpdate = true;
    });
  }

  refresh() {
    this.fov = this.engine.camera.fov;
    this.csm.updateFrustums();
  }

  dispose() {
    this.csm.remove();
    this.csm.dispose();
    for (const l of this.csm.lights) l.dispose();
    this.envTarget.dispose();
    this.background.dispose();
  }
}

const SKY_REFLECTION = 'vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );';
if (!THREE.ShaderChunk.lights_fragment_maps.includes(SKY_REFLECTION)) throw new Error('This three.js version words the sky reflection differently.');
const MATT_MAPS = THREE.ShaderChunk.lights_fragment_maps.replace(SKY_REFLECTION, 'vec3 iblRadiance = irradiance * RECIPROCAL_PI;');

const LAMPS = 8;
const LAMP_PARS = /* glsl */`
  uniform float uNight; uniform vec4 uLamps[ ${LAMPS} ]; uniform vec4 uHead; uniform vec3 uHeadDir;
  vec3 lampLight( vec3 p, vec3 n ) {
    float sum = 0.0;
    for ( int i = 0; i < ${LAMPS}; i ++ ) {
      vec3 to = uLamps[ i ].xyz + vec3( 0.0, 6.6, 0.0 ) - p;
      float d2 = dot( to, to );
      if ( d2 < 420.0 ) sum += uLamps[ i ].w * ( 0.25 + 0.75 * max( dot( n, to ) * inversesqrt( d2 ), 0.0 ) ) * smoothstep( 420.0, 40.0, d2 ) * 26.0 / ( 14.0 + d2 );
    }
    // Between the lamps the glow of the city is enough to see people and walls.
    vec3 light = vec3( 1.0, 0.62, 0.3 ) * sum * 0.62 + vec3( 0.05, 0.062, 0.095 ) * ( 0.5 + 0.5 * max( n.y, 0.0 ) );
    if ( uHead.w > 0.0 ) {
      vec3 to = p - uHead.xyz;
      float d = length( to ), cone = dot( to / max( d, 0.01 ), uHeadDir );
      light += vec3( 1.0, 0.93, 0.8 ) * uHead.w * smoothstep( 0.86, 0.985, cone ) * smoothstep( 0.6, 2.0, d ) * ( 0.35 + 0.65 * max( - dot( n, to / max( d, 0.01 ) ), 0.0 ) ) * 60.0 / ( 30.0 + d * d );
    }
    return light * uNight;
  }`;

const HAZE_PARS = /* glsl */`
  varying vec3 vWorld;
  uniform vec3 uSunDir;
  uniform vec3 uHazeColor;
  uniform vec3 uHazeSun;
  uniform vec3 uHaze;
  uniform sampler2D uTerrainLight;
  uniform vec4 uTerrainRect;
  uniform float uTime;
  uniform vec3 uShade;
  vec2 sampleTerrainLight( vec3 p ) {
    return texture2D( uTerrainLight, ( p.xz - uTerrainRect.xy ) * uTerrainRect.zw ).rg;
  }
  // Aerial perspective: exponential haze that thins out with height, brighter towards the sun.
  vec3 applyHaze( vec3 color, vec3 p, vec3 eye, float scale ) {
    vec3 ray = ( p - eye ) * scale;
    float dist = length( ray );
    vec3 dir = ray / max( dist, 0.001 );
    float slope = dir.y * uHaze.y;
    float optical = abs( slope ) < 1e-6 ? dist : ( 1.0 - exp( - slope * dist ) ) / slope;
    optical *= exp( - ( eye.y * scale - uHaze.z ) * uHaze.y );
    // Blue light scatters most: far slopes turn blue before they fade out.
    vec3 through = exp( - uHaze.x * optical * vec3( 0.72, 1.0, 1.45 ) );
    float towardsSun = pow( max( dot( dir, uSunDir ), 0.0 ), 6.0 );
    vec3 haze = mix( uHazeColor, uHazeSun, towardsSun * 0.6 );
    return color * through + haze * ( 1.0 - through );
  }
`;
