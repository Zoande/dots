/** Sparse server samples drive the same monotonic movement clock on both renderers. */
export class ReplicaClock {
  private sample = 0;
  private previous = 0;
  private displayed = 0;
  private target = 0;
  private rate = 1;
  private frozen = true;
  constructor(private monotonic = () => performance.now()) {}
  sync(simulation: number, rate: number, reset: boolean) {
    const now = this.monotonic();
    if (reset || this.frozen) this.displayed = simulation;
    else this.read();
    this.target = simulation;
    this.sample = this.previous = now;
    this.rate = rate;
    this.frozen = false;
  }
  read() {
    if (this.frozen) return this.displayed;
    const now = Math.min(this.monotonic(), this.sample + 1500);
    const step = Math.max(0, now - this.previous) * this.rate;
    const predicted = this.displayed + step;
    const drift = this.target + (now - this.sample) * this.rate - predicted;
    this.displayed = predicted + Math.min(step * 0.1, Math.max(-step * 0.1, drift));
    this.previous = now;
    return this.displayed;
  }
  freeze() {
    this.read();
    this.frozen = true;
  }
}
