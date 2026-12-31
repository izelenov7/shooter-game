/** Fixed-timestep simulation clock with render interpolation factor. */
export class FixedTimestepClock {
  private accumulator = 0;
  private elapsed = 0;

  constructor(
    readonly step: number,
    private readonly maxStepsPerFrame = 5,
  ) {}

  /**
   * Feeds a raw frame delta and reports how many fixed steps must run.
   * Large deltas (tab switch, breakpoint) are clamped so the simulation cannot spiral.
   */
  update(rawDelta: number): number {
    const clamped = Math.min(Math.max(rawDelta, 0), this.step * this.maxStepsPerFrame);
    this.accumulator += clamped;
    this.elapsed += clamped;

    let steps = 0;
    while (this.accumulator >= this.step) {
      this.accumulator -= this.step;
      steps += 1;
    }
    return steps;
  }

  /** Fraction of a step already simulated, used to interpolate rendered transforms. */
  get alpha(): number {
    return this.accumulator / this.step;
  }

  get time(): number {
    return this.elapsed;
  }

  reset(): void {
    this.accumulator = 0;
    this.elapsed = 0;
  }
}
