/* =====================================================================
   FINGERS AND MOUSE ON THE SCENE
   Turning, panning and pinching around a world is done by OrbitControls. This file adds what it does not know:
   telling taps from drags, the telescope and the sky, and which way of pointing is in use.
   ===================================================================== */
import { Taps, compact } from '../core/layout.js';
import { app } from '../core/state.js';
import { inSky } from '../ground/state.js';
import { standing } from '../stand/state.js';
import { controls } from '../render/renderer.js';
import { closeDrawers } from '../ui/sheet.js';
import { ride } from '../deep/play.js';
import { tapAt } from './labels.js';
import { turnScope, zoomScope } from './telescope.js';

export const fingers = { used: false }; // was the scene last touched with a finger?
const stage = document.getElementById('scene');
const down = new Map(); // pointer id → last position
const taps = new Taps();

const spread = () => {
  const [a, b] = [...down.values()];
  return Math.hypot(a.x - b.x, a.y - b.y);
};
// While the camera flies, OrbitControls is off and misses fingers that come down. If it then noticed only the next one,
// the view would jump, so it hears nothing more until every finger is up.
let deaf = false;

stage.addEventListener(
  'pointerdown',
  (e) => {
    fingers.used = e.pointerType === 'touch';
    if (e.isPrimary) {
      down.clear();
      taps.reset();
      deaf = false;
    }
    taps.press(e.pointerId, e.clientX, e.clientY, e.timeStamp, fingers.used);
    down.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // On small screens this tap only puts the drawer away. It may also only take the controls.
    if ((compact() && closeDrawers()) || ride.endedBy === e) taps.reset();
    if (fingers.used && !app.scope && !controls.enabled) deaf = true;
    if (deaf) e.stopPropagation();
  },
  true,
);
stage.addEventListener(
  'pointermove',
  (e) => {
    const was = down.get(e.pointerId);
    if (deaf && fingers.used) e.stopPropagation();
    if (!was) return;
    taps.move(e.pointerId, e.clientX, e.clientY);
    const before = app.scope && down.size === 2 ? spread() : 0;
    down.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!app.scope || down.size > 2) return;
    if (before > 10) zoomScope(before / Math.max(spread(), 10));
    // Look around: with one finger or the mouse, or with two, whose middle moves half as far as each.
    if (fingers.used || inSky() || standing() || app.scope.dive)
      turnScope((e.clientX - was.x) / down.size, (e.clientY - was.y) / down.size);
  },
  true,
);
stage.addEventListener(
  'pointerup',
  (e) => {
    down.delete(e.pointerId);
    const at = taps.lift(e.pointerId, e.timeStamp);
    if (at && e.button === 0) tapAt(at.x, at.y, e.pointerType === 'touch');
  },
  true,
);
stage.addEventListener(
  'pointercancel',
  (e) => {
    down.delete(e.pointerId);
    taps.reset();
  },
  true,
);
