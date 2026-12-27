/* =====================================================================
   THE NAME OF A DOT in the asteroid belt, and flying to it
   Which dot is meant is worked out only when the mouse rests or a finger taps: that takes a moment for 64,000 asteroids.
   The mouse shows the name and a click flies there. A finger first brings up the name, and a tap on it flies.
   ===================================================================== */
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { allAt, asteroidAt, belt } from '../astro/asteroids.js';
import { toTDB } from '../astro/orbits.js';
import { AU_TRUE, COMP_K, geo } from '../core/constants.js';
import { app, state } from '../core/state.js';
import { camera, renderer, scene } from '../render/renderer.js';
import { asteroid, guest, nameOf, sizeOf } from '../scene/asteroid.js';
import { fmtSize } from '../ui/asteroid-card.js';
import { focusOn } from './camera.js';
import { planetDistScale } from './update.js';

let named = -1, // the asteroid whose name shows
  tag = null,
  timer = 0,
  places = null;
const _m = new THREE.Matrix4();
export const dotNamed = () => named >= 0;

// The dot at a point of the screen: bright ones may be a little farther off than faint ones.
function dotAt(x, y, reach) {
  const main = app.belts?.main;
  if (!main?.visible || app.scope || main.material.uniforms.uOpacity.value < 0.5) return -1;
  camera.updateMatrixWorld();
  const e = _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements,
    c = camera.position,
    at = allAt(belt, toTDB(state.days), (places ||= new Float32Array(3 * belt.count))),
    w = window.innerWidth / 2,
    h = window.innerHeight / 2,
    exposure = main.material.uniforms.uExposure.value,
    skip = guest()?.rock ?? -1;
  let best = -1,
    least = reach;
  for (let i = 0; i < belt.count; i++) {
    const a = belt.a[i],
      s = state.scaleT ? geo(COMP_K / Math.sqrt(a), AU_TRUE, state.scaleT) : COMP_K / Math.sqrt(a),
      X = at[3 * i] * s,
      Y = at[3 * i + 2] * s,
      Z = -at[3 * i + 1] * s,
      depth = e[3] * X + e[7] * Y + e[11] * Z + e[15];
    if (depth <= 0) continue;
    const off = Math.hypot(
      w + ((e[0] * X + e[4] * Y + e[8] * Z + e[12]) / depth) * w - x,
      h - ((e[1] * X + e[5] * Y + e[9] * Z + e[13]) / depth) * h - y,
    );
    if (off > reach || i === skip) continue;
    // As bright as BELT_VS draws it, apart from the direction of the light.
    const far = Math.hypot(X - c.x, Y - c.y, Z - c.z) / s,
      mag = belt.H[i] + 5 * Math.log10(Math.hypot(at[3 * i], at[3 * i + 1], at[3 * i + 2]) * far),
      light = Math.min(0.5 * (exposure - mag), 2.4);
    if (light < -3) continue; // too faint to be meant
    const score = off - 1.5 * light;
    if (score < least) {
      least = score;
      best = i;
    }
  }
  return best;
}

function show(i) {
  named = i;
  if (!tag) {
    const el = document.createElement('div');
    el.className = 'label dot-name';
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      fly(named);
    });
    tag = new CSS2DObject(el);
    tag.center.set(0.5, 1.6);
    scene.add(tag);
  }
  if (i >= 0) tag.element.textContent = `${nameOf(i)} · ${fmtSize(i)}`;
  renderer.domElement.style.cursor = i >= 0 ? 'pointer' : 'grab';
  updateDotName();
}
function fly(i) {
  if (i < 0) return;
  show(-1);
  focusOn(asteroid(i));
}
// The name keeps to its dot while time runs.
export function updateDotName() {
  if (!tag) return;
  if (named >= 0 && (app.scope || !app.belts.main.visible || guest()?.rock === named)) named = -1;
  tag.visible = named >= 0;
  if (named < 0) return;
  const at = asteroidAt(belt, named, toTDB(state.days)),
    s = planetDistScale(belt.a[named]);
  tag.position.set(at[0] * s, at[2] * s, -at[1] * s);
}

// `free()`: is nothing larger under the mouse? A pressed button means that the view is being turned.
export function hoverDot(e, free) {
  clearTimeout(timer);
  if (e.buttons) return;
  const { clientX: x, clientY: y } = e;
  timer = setTimeout(() => {
    const i = free() ? dotAt(x, y, 9) : -1;
    if (i !== named) show(i);
  }, 90);
}
renderer.domElement.addEventListener('pointerleave', () => clearTimeout(timer));

// True if the tap was meant for a dot.
export function tapDot(x, y, finger) {
  const i = dotAt(x, y, finger ? 22 : 9);
  if (finger) show(i);
  else fly(i);
  return i >= 0;
}
