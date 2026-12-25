/* =====================================================================
   PICTURE QUALITY: as sharp as the device can draw smoothly
   ===================================================================== */
import { touch } from '../core/layout.js';
import { app } from '../core/state.js';
import { Governor } from './governor.js';
import { MAX_RATIO, bloom, composer, renderer, scene } from './renderer.js';

// Fewer pixels first. The glow around the Sun goes only when nothing else is left.
const steps = [1, 0.85, 0.72, 0.6, 0.5].map((k) => MAX_RATIO * k).filter((r, i) => !i || r >= (touch() ? 1 : 0.7));
const LEVELS = steps.map((ratio) => ({ ratio, glow: 1 }));
if (touch()) LEVELS.push({ ratio: Math.min(1, steps.at(-1)), glow: 0 }, { ratio: 0.8, glow: 0 });

// Phones begin one step down and work their way up. A computer changes only when it is really struggling.
const governor = new Governor(
  touch()
    ? { levels: LEVELS.length, level: Math.min(1, steps.length - 1) }
    : { levels: LEVELS.length, slow: 28, fast: 50 },
);
let shown = 0,
  watching = null,
  glow = 1;

function setRatio(ratio) {
  if (renderer.getPixelRatio() === ratio) return;
  renderer.setPixelRatio(ratio);
  composer.setPixelRatio(ratio);
  // Stars and asteroids are drawn in screen pixels, so they need to know.
  scene.traverse((o) => {
    if (o.isPoints && o.material.uniforms?.uPR) o.material.uniforms.uPR.value = ratio;
  });
}
// Call right before drawing, after bloom.strength has been set for this frame.
export function updateQuality(now) {
  const view = app.scope || app.focus;
  if (view !== watching) governor.newView();
  watching = view;
  const level = governor.frame(now);
  if (level !== shown) setRatio(LEVELS[(shown = level)].ratio);
  const want = LEVELS[level].glow;
  glow += Math.max(-0.02, Math.min(0.02, want - glow)); // fades over most of a second
  bloom.strength *= glow;
  bloom.enabled = glow > 0.01;
}
export const qualityNow = () => ({ level: shown, ratio: renderer.getPixelRatio(), glow: bloom.enabled });
