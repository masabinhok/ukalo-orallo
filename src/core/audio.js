import { VEHICLES } from '../vehicle/tuning.js';

/** All sound is synthesised with Web Audio, so there are no audio files to load or credit. */
export class GameAudio {
  constructor(volume) {
    this.volume = volume;
    this.muted = false;
  }

  /** Browsers only allow sound after a click or key press. */
  unlock() {
    if (this.ctx) { this.ctx.resume(); return; }
    const Ctx = window.AudioContext;
    if (!Ctx) return;
    const ctx = (this.ctx = new Ctx());
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    const limiter = ctx.createDynamicsCompressor();
    this.master.connect(limiter).connect(ctx.destination);
    this.ride = ctx.createGain(); // everything that stops while paused
    this.ride.gain.value = 0;
    this.ride.connect(this.master);
    this.#engine();
    this.wind = this.#noise('bandpass', 420, 0.5);
    this.gusts = this.#noise('bandpass', 240, 0.8);
    this.tyres = this.#noise('lowpass', 520, 0.4);
    this.skid = this.#noise('bandpass', 1500, 0.7);
    this.bellTimer = 2;
  }

  /** One-cylinder engine: a low pulse train, shaped and filtered by the throttle. */
  #engine() {
    const { ctx } = this, mix = ctx.createGain();
    this.oscillators = [['sawtooth', 1, 0.5], ['square', 0.5, 0.34], ['sawtooth', 2.01, 0.16]].map(([type, ratio, level]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type;
      g.gain.value = level;
      o.connect(g).connect(mix);
      o.start();
      return { o, ratio };
    });
    // The beat of single firing strokes
    this.beat = ctx.createOscillator();
    const depth = ctx.createGain(), am = ctx.createGain();
    depth.gain.value = 0.45;
    am.gain.value = 0.6;
    this.beat.connect(depth).connect(am.gain);
    this.beat.start();
    const shaper = ctx.createWaveShaper();
    shaper.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 2.6));
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.Q.value = 1.1;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    mix.connect(am).connect(shaper).connect(this.engineFilter).connect(this.engineGain).connect(this.ride);
  }

  #noise(type, frequency, q) {
    const { ctx } = this;
    if (!this.noiseBuffer) {
      this.noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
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
    src.connect(filter).connect(gain).connect(this.ride);
    src.start(0, Math.random());
    return { filter, gain };
  }

  setVolume(v) { this.volume = v; this.#applyVolume(); }
  toggleMute() { this.muted = !this.muted; this.#applyVolume(); return this.muted; }
  #applyVolume() { this.master?.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03); }

  setRiding(on) { this.ride?.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.12); }

  update(dt, vehicle, vehicleId, shrineDistance) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime, t = VEHICLES[vehicleId], set = (p, v, k = 0.05) => p.setTargetAtTime(v, now, k);
    const hz = t.idleHz + (t.revHz - t.idleHz) * vehicle.rev;
    for (const { o, ratio } of this.oscillators) set(o.frequency, hz * ratio * t.tone);
    set(this.beat.frequency, hz * 0.5);
    set(this.engineFilter.frequency, 260 + 900 * vehicle.rev + 1300 * vehicle.throttle);
    set(this.engineGain.gain, 0.085 + 0.07 * vehicle.rev + 0.1 * vehicle.throttle);
    const s = Math.abs(vehicle.speed) / 28;
    set(this.wind.gain.gain, 0.32 * s * s);
    set(this.wind.filter.frequency, 380 + 700 * s);
    set(this.gusts.gain.gain, 0.035 + 0.025 * Math.sin(now * 0.43) * Math.sin(now * 0.17), 0.3);
    const rough = { road: 0.6, dirt: 0.9, gravel: 1.3, water: 1.5, air: 0 }[vehicle.surface];
    set(this.tyres.gain.gain, Math.min(s * 1.6, 1) * 0.2 * rough);
    set(this.tyres.filter.frequency, vehicle.surface === 'water' ? 1500 : 420 + 500 * s);
    set(this.skid.gain.gain, vehicle.grounded ? Math.min(vehicle.slip / 6, 1) * 0.16 : 0);
    if (vehicle.landing > 0.15) this.#thud(vehicle.landing * 0.6);
    else if (vehicle.impact > 2.5) this.#thud(Math.min(vehicle.impact / 14, 1));
    // Small wind bells hang on every chorten.
    this.bellTimer -= dt;
    if (this.bellTimer < 0) {
      if (shrineDistance < 60) this.tone([1568, 1760, 2093, 2349][Math.floor(Math.random() * 4)], 2.4, 0.05 * (1 - shrineDistance / 60), 'sine', this.ride);
      this.bellTimer = 0.35 + Math.random() * 1.6;
    }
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

  #thud(level) {
    const now = this.ctx.currentTime;
    if (now - (this.lastThud ?? -1) < 0.25) return;
    this.lastThud = now;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.setValueAtTime(95, now);
    o.frequency.exponentialRampToValueAtTime(38, now + 0.18);
    g.gain.setValueAtTime(level * 0.8, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    o.connect(g).connect(this.master);
    o.start(now);
    o.stop(now + 0.25);
  }

  countdown() { this.tone(440, 0.18, 0.2, 'triangle'); }
  go() { this.tone(880, 0.5, 0.24, 'triangle'); }
  checkpoint() { this.tone(659, 0.5, 0.16); this.tone(988, 0.8, 0.16, 'sine', this.master, 0.09); }
  finish() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 1.1, 0.15, 'triangle', this.master, i * 0.12)); }
}
