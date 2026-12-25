import { defaultKeys } from './input.js';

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
const DEFAULTS = { volume: 0.7, engineVolume: 0.7, worldVolume: 0.9, steadyFps: true, steering: 1, lookSpeed: 1, cameraMotion: true, vehicle: 'motorbike', level: 'mustang' };
export const loadSettings = () => {
  const saved = read('ukalo.settings', {});
  // Settings from before the keys could be changed hold a quality nobody chose: pick again.
  if (!saved.keys) delete saved.quality;
  return { ...DEFAULTS, ...saved, keys: { ...defaultKeys(), ...saved.keys } };
};
export const saveSettings = (s) => write('ukalo.settings', s);
