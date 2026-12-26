import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();

/** Loads public/assets/models/<name>.glb once and returns the shared scene. */
export function loadModel(name) {
  if (!cache.has(name)) {
    cache.set(name, loader.loadAsync(`${import.meta.env.BASE_URL}assets/models/${name}.glb?v=${__BUILD__}`).then((g) => g.scene));
  }
  return cache.get(name);
}
