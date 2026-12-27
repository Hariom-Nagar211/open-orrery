/* =====================================================================
   THE SUN, EVERY FRAME: spots, field, corona, and the choice between what telescopes and what eyes see
   ===================================================================== */
import * as THREE from 'three';
import { hidden } from '../astro/ground.js';
import { DEG, clamp, smooth } from '../core/constants.js';
import { app, bodies, state } from '../core/state.js';
import { pixelRadius } from '../view/labels.js';
import { camera, renderer } from '../render/renderer.js';
import { sunEye, updateSpots } from '../render/sun.js';
import { updateCorona } from './corona.js';
import { updateFlares } from './flares.js';
import { updateMagnet } from './magnet.js';

const _s = new THREE.Vector3(),
  _b = new THREE.Vector3();
// How much of the Sun is hidden by a moon or planet, from where the camera is.
function covered() {
  _s.copy(app.sun.pos).sub(camera.position);
  const wide = Math.asin(Math.min(1, app.sun.R / _s.length()));
  let most = 0;
  for (const b of bodies) {
    if (b === app.sun || !b.R) continue;
    const far = _b.copy(b.pos).sub(camera.position).length();
    if (far > b.R * 1.02 && far < _s.length())
      most = Math.max(most, hidden(wide, Math.asin(b.R / far), _b.angleTo(_s)));
  }
  return most;
}

let eyes = null,
  last = 0;
export function updateSun(t) {
  const { sun } = app,
    dt = clamp(t - last, 0, 0.1),
    near = pixelRadius(sun) > 14,
    want = state.show.eyes ? 1 : 0;
  last = t;
  eyes = eyes === null ? want : eyes + clamp(want - eyes, -dt * 1.2, dt * 1.2);
  sun.mat.uniforms.uEyes.value = app.scope ? 1 : eyes;
  updateSpots(app.selected === sun || pixelRadius(sun) > 30);
  const eye = sunEye().clone(),
    pixel = (2 * Math.tan((camera.fov * DEG) / 2)) / renderer.domElement.height;
  // A picture that shows the bright disk large is exposed shorter.
  const exposure = 1.15 - 0.72 * smooth(0.12, 0.75, (2 * pixelRadius(sun)) / window.innerHeight / 1.6);
  updateMagnet(t, near, app.scope ? 1 : eyes, eye, pixel);
  updateFlares(t, dt, near, app.scope ? 1 : eyes, pixel);
  // From the ground and through a telescope the Sun looks as it does to eyes: the corona comes out when the disk is hidden.
  const out = app.scope ? smooth(0.99, 1, covered()) : 0;
  updateCorona(t, dt, {
    eyes: app.scope ? 1 - out : eyes,
    pearl: app.scope ? 1 : 0,
    eye,
    half: sun.corona.scale.x / 2 / sun.R,
    exposure,
  });
}
