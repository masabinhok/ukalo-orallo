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
    this.steady = true;
    this.scale = 1;
    this.pace = { time: 0, frames: 0, calm: 0, ceiling: 1, wait: 8 };
    this.setQuality(qualityName);
    addEventListener('resize', () => this.resize());
  }

  setQuality(name) {
    this.quality = { name, ...(QUALITY[name] ?? QUALITY.medium) };
    this.composer?.dispose();
    this.scale = 1;
    this.pace.ceiling = 1;
    this.pace.wait = 8;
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
    composer.addPass(new EffectPass(camera, new SMAAEffect({ preset: SMAAPreset[quality.smaa] })));
    this.composer = composer;
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio * (this.quality.name === 'low' ? 0.85 : 1), this.quality.pixelRatio) * this.scale);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.onResize?.();
  }

  /**
   * Holds the frame rate by drawing fewer pixels when the graphics chip falls behind. Steps are
   * coarse and rare because each one reallocates the buffers.
   */
  keepPace(dt) {
    const p = this.pace;
    if (!this.steady) { if (this.scale !== 1) { this.scale = 1; this.resize(); } return; }
    if (dt > 0.09) return; // a hitch or a hidden tab says nothing about the chip
    p.time += dt;
    p.frames++;
    if (p.time < 1) return;
    const ms = (p.time / p.frames) * 1000;
    p.time = p.frames = 0;
    if (ms > 18.5 && this.scale > 0.6) {
      p.ceiling = this.scale - 0.1; // do not climb back to a size that was too slow
      this.scale = Math.max(0.6, this.scale - (ms > 25 ? 0.2 : 0.1));
      p.calm = 0;
      if (p.tried) p.wait = Math.min(120, p.wait * 2); // the larger size was too much: wait longer before the next attempt
      p.tried = false;
      this.resize();
    } else if (ms < 17.2 && this.scale + 0.1 <= p.ceiling + 1e-3 && ++p.calm > 5) {
      this.scale += 0.1;
      p.calm = 0;
      this.resize();
    } else if (ms < 17.2 && p.ceiling < 1 && this.scale + 0.1 > p.ceiling + 1e-3 && ++p.calm > p.wait) {
      // One slow second, such as while loading, must not keep the picture coarse for the whole ride.
      p.ceiling = Math.min(1, p.ceiling + 0.1);
      p.tried = true;
    }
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
