/* =====================================================================
   THE SUN, EVERY FRAME: spots, field, corona, and the choice between what telescopes and what eyes see
   ===================================================================== */
import { DEG, clamp, smooth } from '../core/constants.js';
import { app, state } from '../core/state.js';
import { pixelRadius } from '../view/labels.js';
import { camera, renderer } from '../render/renderer.js';
import { sunEye, updateSpots } from '../render/sun.js';
import { updateCorona } from './corona.js';
import { updateFlares } from './flares.js';
import { updateMagnet } from './magnet.js';

let eyes = null,
  last = 0;
export function updateSun(t) {
  const { sun } = app,
    dt = clamp(t - last, 0, 0.1),
    near = pixelRadius(sun) > 14,
    // At an eclipse, seen from the ground or through a telescope, the corona is there for everyone.
    want = state.show.eyes && !app.scope ? 1 : 0;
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
  updateCorona(t, dt, { eyes, pearl: app.scope ? 1 : 0, eye, half: sun.corona.scale.x / 2 / sun.R, exposure });
}
