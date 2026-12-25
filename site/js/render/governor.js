/* =====================================================================
   WHEN TO CHANGE THE PICTURE QUALITY
   Watches how long frames take and picks a level: 0 is the best, higher numbers are quicker to draw.
   It lowers the level only after two slow seconds in a row, raises it only after a calm while, and
   waits longer before the next try each time raising turned out to be too much. So a device settles
   on one level instead of swinging between two.
   ===================================================================== */
const SPAN = 1000, // frames are judged a second at a time
  PAUSE = 1200, // a longer gap means the page was hidden, not slow
  LONGEST = 600000;

export class Governor {
  constructor({ levels, level = 0, slow = 45, fast = 54, patience = 8000 }) {
    Object.assign(this, { levels, level, slow, fast, patience });
    this.frames = [];
    this.last = null;
    this.slowSpans = 0;
    this.calmSince = null; // when the current run of quick seconds began
    this.raisedAt = -Infinity;
    this.start = null; // { level, fps, steps } where a run of lowering began
    this.restUntil = 0;
    this.rest = 60000;
  }
  // Call once per frame with the time in ms. Returns the level to use.
  frame(now) {
    const dt = now - (this.last ?? now);
    this.last = now;
    if (dt > PAUSE) {
      this.#newSpan();
      this.calmSince = null;
      this.slowSpans = 0;
      return this.level;
    }
    if (dt > 0) this.frames.push(dt);
    this.sum = (this.sum || 0) + dt;
    if (this.sum >= SPAN) {
      // The middle value ignores single hitches, such as a map arriving.
      const fps = 1000 / this.frames.sort((a, b) => a - b)[this.frames.length >> 1];
      this.#newSpan();
      this.#judge(fps, now);
    }
    return this.level;
  }
  // The view changed, which may be easier to draw, and nobody notices a change of quality now.
  newView() {
    this.patience = Math.min(this.patience, 30000);
  }
  #newSpan() {
    this.frames.length = 0;
    this.sum = 0;
  }
  #set(level) {
    this.level = level;
    this.slowSpans = 0;
    this.calmSince = null;
    this.settling = true; // skip the second in which the change itself happens
  }
  #judge(fps, now) {
    if (this.settling) {
      this.settling = false;
      return;
    }
    if (fps >= this.slow) {
      this.slowSpans = 0;
      this.start = null;
      this.calmSince = fps >= this.fast ? (this.calmSince ?? now) : null;
      if (this.level > 0 && this.calmSince !== null && now - this.calmSince >= this.patience) {
        this.raisedAt = now;
        this.#set(this.level - 1);
      }
      return;
    }
    this.calmSince = null;
    if (++this.slowSpans < 2 || now < this.restUntil) return;
    if (now - this.raisedAt < 12000) this.patience = Math.min(LONGEST, this.patience * 2);
    this.start ||= { level: this.level, fps, steps: 0 };
    if (this.start.steps >= 2 && fps < this.start.fps * 1.1) {
      // Two steps down and no quicker: something else sets the pace, such as a battery saver. Keep the better picture.
      this.#set(this.start.level);
      this.start = null;
      this.restUntil = now + this.rest;
      this.rest = Math.min(LONGEST, this.rest * 2);
      return;
    }
    if (this.level < this.levels - 1) {
      this.start.steps++;
      this.#set(this.level + 1);
    }
  }
}
