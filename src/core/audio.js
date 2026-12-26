import { VEHICLES } from '../vehicle/tuning.js';

// Firing strokes per second of each engine recording. A four-stroke single fires every second turn,
// so 12/s is a 1,440 rpm idle and 75/s is 9,000 rpm.
const LAYERS = [12, 19, 30, 47, 72];

// Pitches of the horns; a pair a third apart sounds like a car.
const HORNS = {
  motorbike: { notes: [430, 436], wave: 'square', q: 0.8 }, scooter: { notes: [560, 568], wave: 'square', q: 1.1 },
  supercar: { notes: [440, 554], wave: 'sawtooth', q: 0.8 }, superbike: { notes: [523], wave: 'square', q: 1.6 },
  taxi: { notes: [392, 494], wave: 'sawtooth', q: 0.8 }, micro: { notes: [349, 440], wave: 'sawtooth', q: 0.8 }, jeep: { notes: [330, 415], wave: 'sawtooth', q: 0.7 },
  truck: { notes: [294, 370], wave: 'sawtooth', q: 0.6, tune: [1, 1.26, 1.5, 2, 1.5, 1.26] },
};

/** Band-pass resonance (RBJ biquad), run over a looped buffer until it has settled. */
function resonate(input, out, rate, hz, q, gain) {
  const w = (2 * Math.PI * hz) / rate, a = Math.sin(w) / (2 * q), k = 1 / (1 + a), c = -2 * Math.cos(w);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const n = input.length, warm = n >> 2;
  for (let i = -warm; i < n; i++) {
    const x = input[(i + n) % n], y = (a * x - a * x2 - c * y1 - (1 - a) * y2) * k;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    if (i >= 0) out[i] += y * gain;
  }
}

/** One seamless loop of exhaust strokes: a pressure pulse and its echo in the pipe, ringing in the exhaust and frame. */
function engineLoop(ctx, fires, tone, load) {
  const rate = ctx.sampleRate, strokes = Math.max(16, Math.round(fires * 1.6)), n = Math.round((strokes / fires) * rate);
  const pulses = new Float32Array(n), body = new Float32Array(n);
  for (let s = 0; s < strokes; s++) {
    const at = (s / fires) * rate + (Math.random() - 0.5) * 0.03 * (rate / fires);
    const force = 0.86 + Math.random() * 0.28, tau = rate * (load ? 0.0016 : 0.0024);
    for (const [delay, level] of [[0, 1], [0.0062 / tone, -0.55], [0.0131 / tone, 0.24]]) {
      const start = Math.round(at + delay * rate);
      for (let i = 0; i < tau * 9; i++) {
        const x = i / tau, hiss = load ? (Math.random() - 0.5) * 0.5 : (Math.random() - 0.5) * 0.15;
        pulses[(start + i + n) % n] += level * force * x * Math.exp(1 - x) * (1 + hiss);
      }
    }
  }
  for (const [hz, q, gain] of [[88, 1.4, 1.5], [172, 2.2, 1.1], [365, 2.6, load ? 0.8 : 0.4], [790, 2, load ? 0.45 : 0.12], [1650, 1.5, load ? 0.2 : 0.03]]) resonate(pulses, body, rate, hz * tone, q, gain);
  let power = 0;
  for (const v of body) power += v * v;
  const scale = 0.2 / Math.sqrt(power / n), buffer = ctx.createBuffer(1, n, rate), out = buffer.getChannelData(0);
  for (let i = 0; i < n; i++) out[i] = Math.tanh(body[i] * scale * 1.6) / 1.6;
  return buffer;
}

/** All sound is synthesised, so there are no audio files to load or credit. */
export class GameAudio {
  constructor(settings) {
    this.settings = settings; // volume, engineVolume, worldVolume: 0..1
    this.muted = false;
  }

  /** Browsers only allow sound after a click or key press. */
  unlock() {
    if (this.ctx) { this.ctx.resume(); return; }
    if (!window.AudioContext) return;
    const ctx = (this.ctx = new AudioContext());
    const gain = (to, v = 1) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
    this.master = ctx.createGain();
    this.master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
    this.ride = gain(this.master, 0); // everything that stops while paused
    this.engineBus = gain(this.ride);
    this.world = gain(this.ride);
    // The exhaust is behind and below: soften it, and let a little ring off the valley walls.
    this.muffler = ctx.createBiquadFilter();
    this.muffler.type = 'lowpass';
    this.muffler.Q.value = 0.5;
    this.muffler.connect(this.engineBus);
    const echo = ctx.createDelay(1), feed = gain(echo, 0.16), dull = ctx.createBiquadFilter();
    echo.delayTime.value = 0.27;
    dull.type = 'lowpass';
    dull.frequency.value = 700;
    this.muffler.connect(feed);
    echo.connect(dull).connect(this.engineBus);
    this.wind = this.#noise('lowpass', 420, 0.4);
    this.gusts = this.#noise('bandpass', 240, 0.8);
    this.tyres = this.#noise('bandpass', 300, 0.5);
    this.skid = this.#noise('bandpass', 900, 0.6);
    this.bellTimer = 2;
    this.birdTimer = 1;
    this.applyVolume();
    if (this.riding) this.setRiding(true);
  }

  #setEngine(id) {
    for (const l of this.layers ?? []) { l.src.stop(); l.src.disconnect(); l.gain.disconnect(); }
    this.engineId = id;
    this.layers = LAYERS.flatMap((fires) => [true, false].map((load) => {
      const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
      src.buffer = engineLoop(this.ctx, fires, VEHICLES[id].tone, load);
      src.loop = true;
      gain.gain.value = 0;
      src.connect(gain).connect(this.muffler);
      src.start();
      return { src, gain, fires, load };
    }));
  }

  #noise(type, frequency, q) {
    const { ctx } = this;
    if (!this.noiseBuffer) {
      this.noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
      const d = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(this.world);
    src.start(0, Math.random() * 2);
    return { filter, gain };
  }

  applyVolume() {
    if (!this.ctx) return;
    const { volume, engineVolume, worldVolume } = this.settings, t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.muted ? 0 : volume, t, 0.03);
    this.engineBus.gain.setTargetAtTime(engineVolume, t, 0.03);
    this.world.gain.setTargetAtTime(worldVolume, t, 0.03);
  }
  toggleMute() { this.muted = !this.muted; this.applyVolume(); return this.muted; }

  setRiding(on) { this.riding = on; this.ride?.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.12); }

  update(dt, vehicle, vehicleId, shrineDistance) {
    if (!this.ctx) return;
    if (this.engineId !== vehicleId) this.#setEngine(vehicleId);
    const now = this.ctx.currentTime, t = VEHICLES[vehicleId], set = (p, v, k = 0.05) => p.setTargetAtTime(v, now, k);
    const fires = t.idleHz + (t.revHz - t.idleHz) * vehicle.rev, load = Math.min(1, vehicle.throttle * 1.1);
    // Blend the two recordings around the present speed, each bent to the exact pitch.
    const at = Math.log(fires);
    for (const l of this.layers) {
      const i = LAYERS.indexOf(l.fires), c = Math.log(l.fires);
      const lo = i ? Math.log(LAYERS[i - 1]) : -Infinity, hi = i < LAYERS.length - 1 ? Math.log(LAYERS[i + 1]) : Infinity;
      const w = at < c ? (lo === -Infinity ? 1 : Math.max(0, (at - lo) / (c - lo))) : hi === Infinity ? 1 : Math.max(0, (hi - at) / (hi - c));
      set(l.gain.gain, Math.sqrt(w) * Math.sqrt(l.load ? load : 1 - load), 0.04);
      set(l.src.playbackRate, fires / l.fires, 0.03);
    }
    set(this.muffler.frequency, 520 + 700 * vehicle.rev + 1500 * load);
    set(this.engineBus.gain, this.settings.engineVolume * (0.42 + 0.2 * vehicle.rev + 0.3 * load));

    const s = Math.abs(vehicle.speed) / 28;
    set(this.wind.gain.gain, 0.5 * s ** 1.7);
    set(this.wind.filter.frequency, 260 + 900 * s);
    set(this.gusts.gain.gain, 0.035 + 0.025 * Math.sin(now * 0.43) * Math.sin(now * 0.17), 0.3);
    const rough = { paved: 0.4, road: 0.7, dirt: 1, gravel: 1.5, water: 1.6, packed: 0.55, snow: 0.8, ice: 0.25, air: 0 }[vehicle.surface];
    set(this.tyres.gain.gain, Math.min(s * 2, 1) * 0.34 * rough);
    set(this.tyres.filter.frequency, vehicle.surface === 'water' ? 1300 : 220 + 420 * s);
    set(this.skid.gain.gain, vehicle.grounded ? Math.min(vehicle.slip / 5, 1) * 0.3 : 0);
    if (vehicle.landing > 0.15) this.#thud(vehicle.landing * 0.6);
    else if (vehicle.impact > 2.5) this.#thud(Math.min(vehicle.impact / 14, 1));
    // Small wind bells hang on every chorten.
    this.bellTimer -= dt;
    if (this.bellTimer < 0) {
      if (shrineDistance < 60) this.tone([1568, 1760, 2093, 2349][Math.floor(Math.random() * 4)], 2.4, 0.03 * (1 - shrineDistance / 60), 'sine', this.world);
      this.bellTimer = 0.6 + Math.random() * 2.2;
    }
  }

  /** Birdsong for forest levels. Birds fall silent as the vehicle rushes past. */
  birds(dt, speed) {
    if (!this.ctx) return;
    this.birdTimer -= dt;
    if (this.birdTimer > 0) return;
    this.birdTimer = 0.7 + Math.random() * 2.6;
    const { ctx } = this, start = ctx.currentTime, level = (0.012 + 0.03 * Math.random()) * Math.max(0.25, 1 - speed / 22);
    const out = ctx.createStereoPanner();
    out.pan.value = Math.random() * 1.6 - 0.8;
    out.connect(this.world);
    /** One whistle that glides from f0 to f1. */
    const note = (at, f0, f1, length, k = 1) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = start + at;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f1, t + length);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(level * k, t + length * 0.25);
      g.gain.linearRampToValueAtTime(0, t + length);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + length);
    };
    const kind = Math.random(), f = 2600 + Math.random() * 1700;
    if (kind < 0.16) for (let i = 0; i < 5; i++) { note(i * 0.62, 900 + i * 45, 1000 + i * 55, 0.13, 1.1); note(i * 0.62 + 0.16, 1080 + i * 55, 1480 + i * 70, 0.26, 1.3); } // koel: rising calls
    else if (kind < 0.5) for (let i = 0; i < 3 + Math.random() * 5; i++) note(i * 0.115, f, f * (0.72 + Math.random() * 0.2), 0.075);
    else if (kind < 0.8) { note(0, f * 0.8, f, 0.16); note(0.2, f * 1.05, f * 0.86, 0.2); if (kind > 0.65) note(0.46, f * 0.8, f * 0.98, 0.24); }
    else for (let i = 0; i < 11; i++) note(i * 0.052, f * 1.15, f * 1.02, 0.04, 0.7);
  }

  tone(hz, seconds, level, type = 'sine', to = this.master, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = hz;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    o.connect(g).connect(to);
    o.start(t);
    o.stop(t + seconds);
  }

  /** The murmur of a city: far traffic, a horn now and then, a dog at night. */
  city(dt, dark, crowd) {
    if (!this.ctx) return;
    this.hum ??= this.#noise('lowpass', 210, 0.3);
    this.voicesBed ??= this.#noise('bandpass', 520, 1.1);
    const now = this.ctx.currentTime;
    this.hum.gain.gain.setTargetAtTime(0.16 * (1 - 0.55 * dark), now, 0.6);
    this.voicesBed.gain.gain.setTargetAtTime(Math.min(1, crowd / 25) * 0.028 * (1 + 0.5 * Math.sin(now * 1.7) * Math.sin(now * 0.61)) * (1 - 0.5 * dark), now, 0.25);
    if ((this.cityTimer = (this.cityTimer ?? 3) - dt) > 0) return;
    this.cityTimer = 2.5 + Math.random() * 7 * (1 + dark);
    this.cue({ kind: dark > 0.5 && Math.random() < 0.5 ? 'dog' : 'horn', distance: 45 + Math.random() * 60, pan: Math.random() * 1.6 - 0.8, pitch: 0.8 + Math.random() * 0.5 });
  }
  quietCity() { for (const n of [this.hum, this.voicesBed]) n?.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3); }

  /** The rider's own horn, for as long as the key is held. */
  horn(on, id) {
    if (!this.ctx || on === !!this.honk) return;
    const { ctx } = this, now = ctx.currentTime;
    if (!on) { const { gain, voices } = this.honk; this.honk = null; gain.gain.cancelScheduledValues(now); gain.gain.setTargetAtTime(0, now + 0.05, 0.018); for (const v of voices) v.stop(now + 0.25); return; }
    const { notes, wave, q, tune } = HORNS[id] ?? HORNS.motorbike, gain = ctx.createGain(), body = ctx.createBiquadFilter();
    body.type = 'bandpass'; body.frequency.value = notes[0] * 3.2; body.Q.value = q;
    gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(0.2, now + 0.012);
    const voices = notes.map((f) => {
      const o = ctx.createOscillator();
      o.type = wave; o.frequency.value = f;
      // Hill trucks play a little tune over and over.
      if (tune) for (let i = 0; i < 160; i++) o.frequency.setValueAtTime(f * tune[i % tune.length], now + i * 0.13);
      o.connect(body); o.start(now);
      return o;
    });
    body.connect(gain).connect(this.world);
    this.honk = { gain, voices };
  }

  /** One short sound in the street: shots, blows, voices, horns. */
  cue({ kind, distance, pan, pitch }) {
    if (!this.ctx) return;
    const { ctx } = this, now = ctx.currentTime, near = 1 / (1 + distance / 11), out = ctx.createStereoPanner(), dull = ctx.createBiquadFilter();
    if (near < 0.05 || (this.voices ?? 0) > 22) return;
    this.voices = (this.voices ?? 0) + 1;
    setTimeout(() => { this.voices--; out.disconnect(); }, 2600);
    out.pan.value = pan; dull.type = 'lowpass'; dull.frequency.value = 900 + 15000 * near ** 1.5;
    dull.connect(out).connect(this.world);
    const burst = (level, f0, f1, length, type = 'lowpass', q = 0.7, at = 0) => {
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = now + at;
      s.buffer = this.noiseBuffer; f.type = type; f.Q.value = q;
      f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + length);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level * near, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0004, t + length);
      s.connect(f).connect(g).connect(dull); s.start(t, Math.random() * 2); s.stop(t + length);
    };
    const note = (level, f0, f1, length, type = 'sine', at = 0) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = now + at;
      o.type = type; o.frequency.setValueAtTime(f0 * pitch, t); o.frequency.exponentialRampToValueAtTime(f1 * pitch, t + length);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level * near, t + Math.min(0.02, length / 4)); g.gain.setValueAtTime(level * near, t + length * 0.6); g.gain.exponentialRampToValueAtTime(0.0004, t + length);
      o.connect(g).connect(dull); o.start(t); o.stop(t + length);
    };
    const shot = (k, low, length) => { burst(0.75 * k, 7000, 500, length * 0.35); burst(0.4 * k, 1500, 160, length); note(0.7 * k, low, 42, 0.13); burst(0.09 * k, 900, 200, 0.7, 'lowpass', 0.5, 0.16); };
    if (kind === 'pistol') shot(0.75, 170, 0.24);
    else if (kind === 'shotgun') shot(1, 120, 0.42);
    else if (kind === 'rifle') shot(0.85, 150, 0.28);
    else if (kind === 'punch') { burst(0.5, 900, 160, 0.09); note(0.45, 130, 60, 0.1); }
    else if (kind === 'tick') burst(0.11, 2600, 1900, 0.03, 'bandpass', 4);
    else if (kind === 'felled') { burst(0.14, 1500, 900, 0.05, 'bandpass', 4); note(0.12, 240, 150, 0.12); }
    else if (kind === 'swing') burst(0.13, 700, 1500, 0.12, 'bandpass', 1.2);
    else if (kind === 'crash') { burst(0.8, 2600, 220, 0.3); note(0.6, 105, 38, 0.2); for (const [at, f] of [[0.02, 1900], [0.07, 2900], [0.13, 1500], [0.24, 3400]]) burst(0.2, f, f * 0.55, 0.12, 'bandpass', 5, at); burst(0.1, 6500, 3800, 0.5, 'highpass', 0.6, 0.09); }
    else if (kind === 'bump') { burst(0.35, 1100, 200, 0.12); note(0.35, 120, 55, 0.1); }
    else if (kind === 'door') for (const at of [0, 0.42]) { burst(0.3, 700, 160, 0.09, 'lowpass', 0.8, at); note(0.3, 110, 60, 0.09, 'sine', at); }
    else if (kind === 'fall') { note(0.5, 90, 40, 0.16); burst(0.22, 500, 120, 0.2); }
    else if (kind === 'step') burst(0.09, 700 + Math.random() * 500, 220, 0.07);
    else if (kind === 'empty') burst(0.2, 3500, 2500, 0.03, 'bandpass', 3);
    else if (kind === 'reload') for (const [at, f] of [[0.1, 2200], [0.55, 1600], [0.95, 2800]]) burst(0.22, f, f * 0.7, 0.05, 'bandpass', 3, at);
    else if (kind === 'pick') { note(0.09, 880, 880, 0.12); note(0.09, 1320, 1320, 0.2, 'sine', 0.08); }
    else if (kind === 'horn') { note(0.07, 410, 405, 0.28, 'triangle'); note(0.06, 515, 510, 0.28, 'triangle'); }
    else if (kind === 'scream') { note(0.05, 520, 760, 0.18, 'triangle'); note(0.05, 760, 430, 0.4, 'triangle', 0.18); }
    else if (kind === 'moo') { note(0.09, 118, 152, 0.35, 'sawtooth'); note(0.09, 150, 96, 0.85, 'sawtooth', 0.32); note(0.05, 236, 190, 0.9, 'triangle', 0.25); }
    else if (kind === 'dog' || kind === 'bark') for (let i = 0; i < 2; i++) { note(0.5, 430, 260, 0.13, 'triangle', i * 0.32); burst(0.25, 900, 500, 0.12, 'bandpass', 1.5, i * 0.32); }
    else if (kind === 'siren') for (let i = 0; i < 2; i++) { note(0.05, 640, 1150, 0.55, 'sine', i * 1.1); note(0.05, 1150, 640, 0.55, 'sine', 0.55 + i * 1.1); }
  }

  #thud(level) {
    const now = this.ctx.currentTime;
    if (now - (this.lastThud ?? -1) < 0.25) return;
    this.lastThud = now;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.setValueAtTime(95, now);
    o.frequency.exponentialRampToValueAtTime(38, now + 0.18);
    g.gain.setValueAtTime(level * 0.8, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    o.connect(g).connect(this.world);
    o.start(now);
    o.stop(now + 0.25);
  }

  select() { this.tone(520, 0.07, 0.05, 'sine'); }
  countdown() { this.tone(392, 0.16, 0.12); }
  go() { this.tone(784, 0.5, 0.15); }
  checkpoint() { this.tone(659, 0.4, 0.1); this.tone(988, 0.7, 0.1, 'sine', this.master, 0.09); }
  finish() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 1.1, 0.1, 'sine', this.master, i * 0.12)); }
}
