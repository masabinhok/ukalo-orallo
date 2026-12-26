import { Game } from './core/game.js';
import { RAPIER } from './core/physics.js';
import { GameAudio } from './core/audio.js';
import { loadSettings, saveSettings } from './core/storage.js';
import { createAutopilot } from './race/autopilot.js';
import { keyName } from './core/input.js';
import { VEHICLES } from './vehicle/tuning.js';
import { QUALITY, suggestQuality } from './core/quality.js';
import { Shell } from './ui/shell.js';
import { WorldMap } from './ui/worldMap.js';
import { TouchControls, fillScreen } from './ui/touch.js';
import './ui/style.css';

// `?play` skips the menus; the automated checks use it together with `?autopilot`.
const query = new URLSearchParams(location.search);
const settings = loadSettings();
const LEVEL_IDS = ['kathmandu', 'mustang', 'bp-highway', 'nagarkot', 'thorong-la', 'practice'];
for (const [k, valid] of [['quality', Object.keys(QUALITY)], ['vehicle', Object.keys(VEHICLES)], ['level', LEVEL_IDS]]) {
  if (valid.includes(query.get(k))) settings[k] = query.get(k);
  if (!valid.includes(settings[k])) settings[k] = { quality: suggestQuality(), vehicle: 'motorbike', level: 'mustang' }[k];
}

// `?adaptive=0` keeps the full resolution, so automated screenshots are comparable.
if (query.get('adaptive') === '0') settings.steadyFps = false;

const ui = document.querySelector('#ui');
const audio = new GameAudio(settings);
let game, busy = false;

const shell = new Shell(ui, settings, {
  sound: () => { audio.unlock(); audio.select(); },
  /** A setting that takes effect at once. */
  changed(name) {
    if (/volume/i.test(name)) audio.applyVolume();
    if (name === 'steadyFps') game.engine.steady = settings.steadyFps;
    saveSettings(settings);
  },
  level: () => game.level,
  chip: () => {
    const gl = game.engine.renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    return (/ANGLE \([^,]*, ([^,]*)/.exec(name)?.[1] ?? name).replace(/^ANGLE Metal Renderer: |\/PCIe.*|\(0x.*|Direct3D.*/g, '').trim();
  },
  isTrial: () => !!game.race,
  mission: () => game.open?.story.mission,
  giveUp: () => { game.open.story.fail('You gave up'); game.setState('riding'); },
  buy(key) { const { story } = game.open; story.buy(key); game.shop = story.goods(story.shop); shell.show('shop', game.shop, `[data-value="${key}"]`); },
  reload: () => location.reload(),
  async start(mode) {
    if (busy) return;
    fillScreen();
    if (mode !== 'open') { shell.hide(); game.start(mode); return; }
    busy = true;
    try {
      if (game.level.id !== 'kathmandu') {
        shell.show('loading', 'Loading Kathmandu');
        await new Promise((r) => setTimeout(r, 60));
        settings.level = 'kathmandu';
        saveSettings(settings);
        await game.loadLevel('kathmandu');
        await game.setVehicle(settings.vehicle);
      }
      shell.hide();
      await game.start('open');
    } catch (e) { fail(e); } finally { busy = false; }
  },
  resume: () => { fillScreen(); game.setState('riding'); },
  restart: () => { shell.hide(); game.start(game.mode); },
  async quit() {
    if (busy) return;
    busy = true;
    // The player may have come back in somebody else's taxi.
    try { game.leaveWorld(); await game.setVehicle(settings.vehicle); game.showcase(); shell.show('title'); } catch (e) { fail(e); } finally { busy = false; }
  },
  async choose(name, value) {
    if (busy) return;
    busy = true;
    settings[name] = value;
    saveSettings(settings);
    try {
      if (name === 'vehicle') await game.setVehicle(value);
      else {
        const from = shell.screen;
        shell.show('loading', name === 'level' ? 'Loading' : 'Changing the graphics');
        // Let the loading screen appear before the heavy work blocks the page.
        await new Promise((r) => setTimeout(r, 60));
        if (name === 'quality') await game.setQuality(value);
        else { await game.loadLevel(value); await game.setVehicle(settings.vehicle); }
        if (!game.riding) game.showcase();
        shell.show(from, null, `input[name="${name}"]:checked`);
      }
      if (!game.riding) game.showcase();
      shell.refreshSetup();
    } catch (e) { fail(e); } finally { busy = false; }
  },
});

const map = new WorldMap(ui, () => game.setState('riding'));

function fail(error) {
  console.error(error);
  shell.show('error', /webgl|context/i.test(error.message)
    ? 'Your browser could not start WebGL 2. Turn on hardware acceleration, or try a recent Chrome or Firefox.'
    : /could not load|fetch|network|loading/i.test(error.message)
      ? `Some game files did not load (${error.message}). Check your connection and try again.`
      : `Something in the game itself went wrong (${error.message}). Your saved game is kept.`);
}

/** Wind bells near chortens need the distance to the closest one. */
const shrineDistance = () => {
  const p = game.vehicle.position;
  return Math.min(Infinity, ...(game.level.landmarks?.chortens ?? []).map((c) => Math.hypot(c.x - p.x, c.z - p.z)));
};

try {
  shell.show('loading');
  await new Promise((r) => setTimeout(r, 30));
  game = new Game(document.querySelector('#view'), ui, settings);
  game.hud.keyOf = (action) => keyName(settings.keys[action]);
  const touch = new TouchControls(ui, game);
  ui.insertAdjacentHTML('beforeend', '<div class="turn" role="status"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M6 15h36v20H6zM37 25h.1M17 8a16 16 0 0 1 14 0M31 8l-1-5M31 8l-5 1"/></svg>Turn your phone sideways</div>');
  window.__game = game;
  window.__audio = audio;
  window.__rapier = RAPIER; window.__vehicles = VEHICLES;
  await game.loadLevel(settings.level);
  await game.setVehicle(settings.vehicle);

  let count = 0, near = Infinity, frames = 0;
  game.on('state', (state) => {
    audio.setRiding(state === 'riding');
    game.hud.visible = state === 'riding';
    if (query.has('play') && state === 'finished') return;
    if (state === 'paused') { if (game.mapOpen) { map.show(game); if (!settings.knowsMap) { settings.knowsMap = true; saveSettings(settings); } } else shell.show(game.shop ? 'shop' : 'pause', game.shop); }
    else map.hide();
    if (state === 'riding') shell.hide();
  });
  game.on('race', (event) => { if (event === 'go') audio.go(); else if (event === 'checkpoint') audio.checkpoint(); else audio.finish(); });
  game.on('finish', (race) => { setTimeout(() => { if (game.state === 'finished') shell.show('results', race); }, 1100); });
  game.on('cue', (c) => audio.cue(c));
  game.on('rumble', (k) => game.input.rumble(k, 90 + k * 260));
  game.on('mute', () => game.hud.toast(audio.toggleMute() ? 'Sound off' : 'Sound on'));
  game.on('menu', (a) => {
    if (map.open) { if (a === 'back') game.setState('riding'); else map.menu(a); return; }
    if (a === 'press') shell.press();
    else if (a === 'back') shell.back();
    else if (a === 'left' || a === 'right') shell.adjust(a === 'right' ? 1 : -1);
    else shell.move(a === 'down' ? 1 : -1);
  });
  game.on('frame', (dt) => {
    if (frames++ > 1) window.__ready = true;
    if (frames % 20 === 0) near = shrineDistance();
    audio.update(dt, game.vehicle, game.vehicleId, near);
    audio.horn(game.riding && game.honking && game.state === 'riding', game.vehicleId);
    map.update(dt);
    touch.update();
    if (game.level.birds && game.riding) audio.birds(dt, Math.abs(game.vehicle.speed));
    if (game.open && game.riding) audio.city(dt, game.open.day.dark, game.open.crowd.list.length); else if (audio.hum) audio.quietCity();
    const c = game.race?.state === 'countdown' && game.riding ? Math.ceil(game.race.countdown) : game.riding ? Math.max(0, Math.ceil(game.open?.story.race?.count ?? 0)) : 0;
    if (c && c !== count) audio.countdown();
    count = c;
  });

  if (query.has('autopilot')) game.input.script = createAutopilot(game);
  if (query.has('play')) { shell.hide(); game.start(query.get('mode') ?? 'free'); } else { game.showcase(); shell.show('title'); }
  game.run();
} catch (e) { fail(e); }
