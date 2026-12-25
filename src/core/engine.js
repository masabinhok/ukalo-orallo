import * as THREE from 'three';
import {
  EffectComposer, RenderPass, EffectPass, SMAAEffect, SMAAPreset, BloomEffect,
  ToneMappingEffect, ToneMappingMode, VignetteEffect, HueSaturationEffect, BrightnessContrastEffect,
} from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { QUALITY } from './quality.js';

/**
 * Renderer, cameras and post chain.
 *
 * Two scenes are drawn: `backdrop` (sky and far mountains, up to 60 km away, drawn
 * at 1:BACKDROP_SCALE) and `scene` (the playable area). Depth is cleared between
 * them, so the play area keeps good depth precision.
 */
export const BACKDROP_SCALE = 20;

export class Engine {
  constructor(canvas, qualityName) {
    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: false, stencil: false, depth: false, powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping; // AgX runs at the end of the post chain
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false;

    this.scene = new THREE.Scene();
    this.backdrop = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.25, 7000);
    this.farCamera = new THREE.PerspectiveCamera(60, 1, 1, 6000);
    this.exposure = 1;
    this.setQuality(qualityName);
    addEventListener('resize', () => this.resize());
  }

  setQuality(name) {
    this.quality = { name, ...(QUALITY[name] ?? QUALITY.medium) };
    this.composer?.dispose();
    this.#buildComposer();
    this.resize();
  }

  #buildComposer() {
    const { scene, backdrop, camera, farCamera, quality } = this;
    const composer = new EffectComposer(this.renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
    composer.addPass(new RenderPass(backdrop, farCamera));
    const main = new RenderPass(scene, camera);
    main.clearPass.setClearFlags(false, true, false);
    main.ignoreBackground = true;
    composer.addPass(main);

    if (quality.ao) {
      const ao = new N8AOPostPass(scene, camera, innerWidth, innerHeight);
      Object.assign(ao.configuration, {
        aoRadius: 1.6, distanceFalloff: 1, intensity: 2.4, gammaCorrection: false,
        halfRes: quality.ao === 'half', depthAwareUpsampling: true, screenSpaceRadius: false,
      });
      ao.setQualityMode(quality.ao === 'half' ? 'Low' : 'Medium');
      composer.addPass(ao);
    }

    const effects = [];
    if (quality.bloom) effects.push(new BloomEffect({ intensity: 0.35, luminanceThreshold: 1.6, luminanceSmoothing: 0.6, mipmapBlur: true, radius: 0.7 }));
    effects.push(
      new ToneMappingEffect({ mode: ToneMappingMode.AGX }),
      new HueSaturationEffect({ saturation: 0.24 }),
      new BrightnessContrastEffect({ contrast: 0.2 }),
      new VignetteEffect({ offset: 0.28, darkness: 0.42 }),
    );
    composer.addPass(new EffectPass(camera, ...effects));
    composer.addPass(new EffectPass(camera, new SMAAEffect({ preset: SMAAPreset.HIGH })));
    this.composer = composer;
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio * (this.quality.name === 'low' ? 0.85 : 1), this.quality.pixelRatio));
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.onResize?.();
  }

  render(dt) {
    const { camera, farCamera } = this;
    camera.updateMatrixWorld();
    farCamera.position.copy(camera.position).divideScalar(BACKDROP_SCALE);
    farCamera.quaternion.copy(camera.quaternion);
    farCamera.fov = camera.fov;
    farCamera.aspect = camera.aspect;
    farCamera.updateProjectionMatrix();
    this.renderer.toneMappingExposure = this.exposure;
    this.renderer.info.reset();
    this.composer.render(dt);
  }
}
