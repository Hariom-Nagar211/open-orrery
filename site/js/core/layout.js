/* =====================================================================
   LAYOUT: which arrangement of the page is on, and the sums behind it
   Wide: panels around the scene. Compact: phones, tablets and small windows, with the info panel as a sheet
   at the bottom, or in the right corner when the screen is wider than tall. style.css uses the same limits.
   Everything below the queries is plain arithmetic, so tests can run it.
   ===================================================================== */
const query = (text) => (typeof matchMedia === 'function' ? matchMedia(text) : { matches: false });
const COMPACT = query('(max-width: 1180px)'),
  PHONE = query('(max-width: 760px), (max-width: 1180px) and (max-height: 500px)'),
  SIDE = query('(max-width: 1180px) and (min-width: 600px) and (min-aspect-ratio: 1/1)'),
  TOUCH = query('(pointer: coarse)');
export const compact = () => COMPACT.matches;
export const phone = () => PHONE.matches;
export const sideSheet = () => SIDE.matches;
export const touch = () => TOUCH.matches;

// Where a dragged sheet comes to rest when it is let go: closed, showing a peek, or full. `speed` is upward, in px/ms.
export function settle({ height, speed, peek, full }) {
  const goal = height + speed * 180; // where the push would carry it
  if (goal < peek * 0.55) return 'closed';
  return goal > (peek + full) / 2 ? 'full' : 'peek';
}

// How far to move the picture so that its center lies in the middle of the part no panel covers.
export const centerOffset = (free, w, h) => [
  w / 2 - (free.left + free.right) / 2,
  h / 2 - (free.top + free.bottom) / 2,
];

// On a tall, narrow screen a world has to be seen from farther away to fit. Distances are chosen for a view as
// wide as it is high; `fill` is how much of the free space it may take compared with that.
export const roomFactor = (w, h, screenHeight, fill) =>
  Math.max(1, (screenHeight / Math.max(1, Math.min(w, h))) * fill);

// Tells a tap from a drag, a pinch or a long press. A finger is less exact than a mouse, so it may slip further.
export class Taps {
  #down = new Set();
  #first = null;
  press(id, x, y, time, finger = false) {
    this.#first = this.#down.size ? null : { id, x, y, time, slip: finger ? 12 : 5 };
    this.#down.add(id);
  }
  move(id, x, y) {
    const f = this.#first;
    if (f?.id === id && Math.hypot(x - f.x, y - f.y) >= f.slip) this.#first = null;
  }
  // Returns where the tap was, or null if it was something else.
  lift(id, time) {
    const f = this.#first;
    this.#down.delete(id);
    this.#first = null;
    return f?.id === id && time - f.time < 500 ? { x: f.x, y: f.y } : null;
  }
  reset() {
    this.#down.clear();
    this.#first = null;
  }
}
