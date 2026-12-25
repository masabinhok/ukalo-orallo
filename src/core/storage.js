const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode: keep playing */ }
};
const bestKey = (level, vehicle) => `ukalo.best.${level}.${vehicle}`;

export const getBest = (level, vehicle) => read(bestKey(level, vehicle), null);
export const saveBest = (level, vehicle, run) => write(bestKey(level, vehicle), run);

const DEFAULTS = { quality: 'medium', volume: 0.7, vehicle: 'motorbike', level: 'mustang' };
export const loadSettings = () => ({ ...DEFAULTS, ...read('ukalo.settings', {}) });
export const saveSettings = (s) => write('ukalo.settings', s);
