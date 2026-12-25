import { Game } from './core/game.js';
import { loadSettings } from './core/storage.js';
import { createAutopilot } from './race/autopilot.js';
import './ui/style.css';

const query = new URLSearchParams(location.search);
const settings = loadSettings();
for (const k of ['quality', 'vehicle', 'level']) if (query.has(k)) settings[k] = query.get(k);

const game = new Game(document.querySelector('#view'), document.querySelector('#ui'), settings);
window.__game = game;
await game.loadLevel(settings.level);
await game.setVehicle(settings.vehicle);
if (query.has('autopilot')) game.input.script = createAutopilot(game);
game.start(query.get('mode') ?? 'free');
game.on('frame', () => { window.__ready = true; });
game.run();
