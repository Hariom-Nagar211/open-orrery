/* =====================================================================
   A PATCH OF THE RINGS IN MOTION. One step of the simulation covers a few minutes and is worked out in small portions,
   while the picture glides from the last finished step to the next.
   ===================================================================== */
import { STEPS, openPatch, slide, stepping } from '../astro/ring-patch.js';

export const FASTEST = 600; // seconds of the simulation per second: ten minutes, more would fall behind

export class Motion {
  constructor(place, stored) {
    const s = (this.s = openPatch(place, stored)),
      n = s.n;
    this.dt = (2 * Math.PI) / s.W / STEPS;
    this.from = new Float32Array(4 * n); // place and radius
    this.to = new Float32Array(3 * n);
    this.was = [s.x.slice(), s.y.slice(), s.z.slice()];
    this.t = s.t; // time at `from`
    this.mix = 0;
    this.fresh = true; // tells the drawing to send the numbers again
    this.work = stepping(s, this.dt);
    this.next();
  }
  // The step being worked out becomes the one the picture glides to.
  next() {
    const { s, from, to, was } = this;
    while (!this.work.next().done);
    const back = slide(s),
      L = s.L;
    for (let i = 0; i < s.n; i++) {
      const x = was[0][i],
        y = was[1][i],
        k = Math.round((x - s.x[i]) / L);
      from[4 * i] = x;
      from[4 * i + 1] = y;
      from[4 * i + 2] = was[2][i];
      from[4 * i + 3] = s.r[i];
      // A piece that has left through one side came in on the other: keep it where it went.
      let Y = s.y[i] - k * back;
      Y += L * Math.round((y - Y) / L);
      to[3 * i] = s.x[i] + k * L;
      to[3 * i + 1] = Y;
      to[3 * i + 2] = s.z[i];
    }
    was[0].set(s.x);
    was[1].set(s.y);
    was[2].set(s.z);
    this.t = s.t - this.dt;
    this.work = stepping(s, this.dt);
    this.fresh = true;
  }
  advance(seconds) {
    this.mix += seconds / this.dt;
    while (this.mix >= 1) {
      this.mix -= 1;
      this.next();
    }
  }
  // Works for so many milliseconds on the next step.
  spend(ms) {
    const end = performance.now() + ms;
    while (performance.now() < end) if (this.work.next().done) return;
  }
  get now() {
    return this.t + this.mix * this.dt;
  }
  // How far the next copy outside has fallen behind.
  get back() {
    return slide({ ...this.s, t: this.now });
  }
}
