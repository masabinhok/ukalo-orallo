import { getBest, saveBest } from '../core/storage.js';

export function formatTime(t) {
  if (t == null) return '–:––.––';
  const cs = Math.round(t * 100);
  return `${Math.floor(cs / 6000)}:${String(Math.floor(cs / 100) % 60).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
}

/**
 * Time trial over an ordered list of gates ({ x, z, yaw, width }).
 * Gate 0 is the start line. A route with `laps > 0` is a circuit that ends on
 * gate 0; otherwise it ends on the last gate.
 */
export class Race {
  constructor({ level, vehicle, gates, laps = 0 }) {
    Object.assign(this, { level, vehicle, gates, laps });
    this.total = laps ? gates.length * laps : gates.length - 1;
    this.best = getBest(level, vehicle);
    this.restart();
  }

  restart() {
    this.state = 'countdown';
    this.countdown = 3;
    this.time = 0;
    this.passed = 0; // gates passed after the start line
    this.splits = [];
    this.last = null;
  }

  get nextIndex() { return (this.passed + 1) % this.gates.length; }
  get next() { return this.gates[this.nextIndex]; }
  get lap() { return this.laps ? Math.min(Math.floor(this.passed / this.gates.length) + 1, this.laps) : 0; }

  /** Fixed tick. Returns 'go', 'checkpoint', 'finish' or null. */
  step(dt, position) {
    if (this.state === 'countdown') {
      this.countdown -= dt;
      if (this.countdown > 0) return null;
      this.state = 'running';
      this.last = { x: position.x, z: position.z };
      return 'go';
    }
    if (this.state !== 'running') return null;

    const from = this.last;
    this.last = { x: position.x, z: position.z };
    const crossed = crossing(this.next, from, this.last);
    if (crossed === null) { this.time += dt; return null; }
    // Count only the part of the tick before the line, so times do not depend on the tick phase.
    const at = this.time + dt * crossed;
    this.time += dt;
    this.passed++;
    this.splits.push(at);
    this.delta = this.best?.splits?.[this.passed - 1] != null ? at - this.best.splits[this.passed - 1] : null;
    if (this.passed < this.total) return 'checkpoint';
    this.time = at;
    this.state = 'finished';
    this.previousBest = this.best?.time ?? null;
    this.isBest = this.previousBest === null || at < this.previousBest;
    if (this.isBest) {
      this.best = { time: at, splits: this.splits.slice() };
      saveBest(this.level, this.vehicle, this.best);
    }
    return 'finish';
  }
}

/** Fraction of the move at which it crosses the gate line forwards, or null. */
export function crossing(gate, a, b) {
  const fx = Math.sin(gate.yaw), fz = Math.cos(gate.yaw);
  const da = (a.x - gate.x) * fx + (a.z - gate.z) * fz;
  const db = (b.x - gate.x) * fx + (b.z - gate.z) * fz;
  if (!(da < 0 && db >= 0)) return null;
  const k = da / (da - db);
  const side = (a.x + (b.x - a.x) * k - gate.x) * fz - (a.z + (b.z - a.z) * k - gate.z) * fx;
  return Math.abs(side) <= gate.width / 2 ? k : null;
}
