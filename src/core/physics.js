import RAPIER from '@dimforge/rapier3d-compat';

export const FIXED_DT = 1 / 60;
let ready;

/** Rapier world with a fixed time step and an accumulator. */
export class Physics {
  static async create() {
    ready ??= RAPIER.init();
    await ready;
    return new Physics();
  }

  constructor() {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = FIXED_DT;
    this.accumulator = 0;
  }

  /** Runs `step` once per fixed tick and returns the interpolation factor. */
  advance(dt, step) {
    this.accumulator = Math.min(this.accumulator + dt, FIXED_DT * 6);
    while (this.accumulator >= FIXED_DT) {
      step(FIXED_DT);
      this.world.step();
      this.accumulator -= FIXED_DT;
    }
    return this.accumulator / FIXED_DT;
  }

  dispose() {
    this.world.free();
  }
}

export { RAPIER };
