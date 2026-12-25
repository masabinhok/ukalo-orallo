import { mendKeys } from './input.js';

const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode: keep playing */ }
};
const bestKey = (level, vehicle) => `ukalo.best.${level}.${vehicle}`;

export const getBest = (level, vehicle) => read(bestKey(level, vehicle), null);
export const saveBest = (level, vehicle, run) => write(bestKey(level, vehicle), run);

// `quality` has no default: the first visit picks one that suits the graphics chip.
const DEFAULTS = { volume: 0.7, engineVolume: 0.7, worldVolume: 0.9, steadyFps: true, steering: 1, lookSpeed: 1, cameraMotion: true, rumble: true, aimHelp: true, vehicle: 'motorbike', level: 'mustang' };
export const loadSettings = () => {
  const saved = read('ukalo.settings', {});
  // Settings from before the keys could be changed hold a quality nobody chose: pick again.
  if (!saved.keys) delete saved.quality;
  return { ...DEFAULTS, ...saved, keys: mendKeys(saved.keys) };
};
/** Everything the open world keeps between visits. */
const NEW_WORLD = () => ({ money: 500, weapon: 'pistol', weapons: { fists: {}, pistol: { mag: 12, rounds: 36 } } });
export const loadWorld = () => ({ ...NEW_WORLD(), ...read('ukalo.world', {}) });
export const saveWorld = (w) => write('ukalo.world', w);
export const saveSettings = (s) => write('ukalo.settings', s);
