/* =====================================================================
   PLAY: the journey by itself, from station to station to the edge of what can be seen, and the fall back home
   It uses the same flights as the buttons of the stations. Any touch, turn of the wheel or key hands over the controls.
   ===================================================================== */
import * as THREE from 'three';
import { app, byId, state } from '../core/state.js';
import { camera, controls } from '../render/renderer.js';
import { forgetWait } from '../scene/spacecraft.js';
import { throughBlack, toast } from '../ui/events.js';
import { focusOn } from '../view/camera.js';
import { journey, prepare, stayOut, travelTo } from './journey.js';
import { stationsAt } from './stations.js';

const FLIGHT = 6500, // ms from one station to the next
  FALL = 20000, // ms from anywhere back home
  STAY = 4.2, // seconds at each station
  READ = 7, // the same without flights in between
  PATIENCE = 15, // seconds to wait for data that is still loading, before it goes home instead
  TURN = 0.012; // radians per second while staying
const calm = matchMedia('(prefers-reduced-motion: reduce)'),
  UP = new THREE.Vector3(0, 1, 0),
  _off = new THREE.Vector3();
const gentle = (t) => t * t * (3 - 2 * t);

// flight: the one under way or just finished. event: one that was running at the start; the first flight ends it.
// endedBy: the press that took the controls. pace: the tests are in a hurry.
export const ride = { on: false, home: false, stay: 0, flight: null, event: null, endedBy: null, pace: 1 };

const next = () => stationsAt(state.days).find((s) => s.km * s.view > journey.km * 1.05);
export const atTheEnd = () => !next();

export function startRide() {
  // A flight that is under way, for example the one to the first station, becomes part of the ride.
  Object.assign(ride, { on: true, home: false, stay: 0, flight: app.camAnim, event: app.activeEvent, endedBy: null });
  hidePanels(true);
  prepare();
}
export function stopRide() {
  if (!ride.on) return;
  forgetWait(); // a cut that is about to come
  if (ride.flight && app.camAnim === ride.flight) {
    app.camAnim = null; // stay where the flight has come to
    controls.enabled = true;
    if (ride.home) stayOut();
  }
  Object.assign(ride, { on: false, home: false, flight: null, event: null });
  hidePanels(false);
}
// Out of sight and out of reach, for the keyboard too.
function hidePanels(yes) {
  document.body.classList.toggle('on-ride', yes);
  for (const el of document.querySelectorAll('.panel:not(#journey)')) el.inert = yes;
}

// Every frame, before anything is placed relative to the camera. dt: seconds.
export function updateRide(dt) {
  if (!ride.on) return;
  // Something else has begun, for example through a link.
  if ((app.activeEvent && app.activeEvent !== ride.event) || (app.camAnim && app.camAnim !== ride.flight))
    return stopRide();
  if (app.camAnim) return;
  if (ride.home) {
    if (ride.flight) stopRide(); // arrived
    return;
  }
  ride.stay -= dt * ride.pace;
  if (ride.flight && !calm.matches) {
    _off
      .copy(camera.position)
      .sub(controls.target)
      .applyAxisAngle(UP, TURN * dt);
    camera.position.copy(controls.target).add(_off);
  }
  if (ride.stay > 0) return;
  const station = next();
  if (!station) return fallHome();
  if (station.needs && !journey[station.needs]) {
    if (ride.stay > -PATIENCE) return;
    toast('What lies ahead could not be loaded, so the way home begins here');
    return fallHome();
  }
  ride.stay = calm.matches ? READ : STAY;
  travelTo(station.id);
  ride.flight = app.camAnim; // none when it cuts instead
  if (ride.flight) ride.flight.dur = FLIGHT / ride.pace;
}
function fallHome() {
  ride.home = true;
  const fall = (ms) => {
    if (!ride.on) return;
    focusOn(byId.earth);
    ride.flight = Object.assign(app.camAnim, { dur: ms, ease: gentle });
  };
  if (calm.matches) throughBlack(() => fall(1));
  else fall(FALL / ride.pace);
}

// Keys that take the controls: those that write or move something. Not the ones that hide the interface or stop the music,
// and none that belong to the browser or the computer, such as Tab, F11 or the volume.
const takes = (e) =>
  !e.ctrlKey &&
  !e.metaKey &&
  !e.altKey &&
  !/^[hm]$/i.test(e.key) &&
  (e.key.length === 1 || /^(Escape|Enter|Arrow|Page|Home|End)/.test(e.key));
const ONLY_END = /^(Escape| |j)$/i; // these would do something else besides
function handOver(e) {
  if (!ride.on) return;
  const key = e.type === 'keydown';
  if (key && !takes(e)) return;
  // The button does this itself.
  if (e.target.closest?.('#journey-play') && (key ? /^(Enter| )$/.test(e.key) : e.type === 'pointerdown')) return;
  stopRide();
  ride.endedBy = e;
  if (key && ONLY_END.test(e.key)) e.stopImmediatePropagation();
}
export function wireRide(button) {
  button.addEventListener('click', (e) => {
    if (e.detail) button.blur(); // after a click with the mouse, the keys belong to the scene again
    if (ride.on) stopRide();
    else startRide();
  });
  for (const type of ['pointerdown', 'wheel', 'keydown'])
    window.addEventListener(type, handOver, { capture: true, passive: true });
}
