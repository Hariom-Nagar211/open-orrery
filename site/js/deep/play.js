/* =====================================================================
   PLAY: the journey by itself, from station to station to the edge of what can be seen, and the fall back home
   It uses the same flights as the buttons of the stations. Any touch, turn of the wheel or key hands over the controls.
   ===================================================================== */
import * as THREE from 'three';
import { app, byId, state } from '../core/state.js';
import { camera, controls } from '../render/renderer.js';
import { throughBlack } from '../ui/events.js';
import { focusOn } from '../view/camera.js';
import { journey, prepare, travelTo } from './journey.js';
import { stationsAt } from './stations.js';

const FLIGHT = 6500, // ms from one station to the next
  FALL = 20000, // ms from anywhere back home
  STAY = 4.2, // seconds at each station
  READ = 7, // the same without flights in between
  PATIENCE = 12, // seconds to wait for data that is still loading
  TURN = 0.012; // radians per second while staying
const calm = matchMedia('(prefers-reduced-motion: reduce)'),
  UP = new THREE.Vector3(0, 1, 0),
  _off = new THREE.Vector3();
const gentle = (t) => t * t * (3 - 2 * t);

export const ride = { on: false, home: false, stay: 0, flight: null, pace: 1 }; // pace: the tests are in a hurry

const next = () => stationsAt(state.days).find((s) => s.km * s.view > journey.km * 1.05);
export const atTheEnd = () => !next();

export function startRide() {
  Object.assign(ride, { on: true, home: false, stay: 0, flight: null });
  document.body.classList.add('on-ride');
  prepare();
}
export function stopRide() {
  if (!ride.on) return;
  if (ride.flight && app.camAnim === ride.flight) {
    app.camAnim = null; // stay where the flight has come to
    controls.enabled = true;
  }
  Object.assign(ride, { on: false, home: false, flight: null });
  document.body.classList.remove('on-ride');
}

// Every frame. dt: seconds.
export function updateRide(dt) {
  if (!ride.on) return;
  // Something else has begun, for example through a link.
  if (app.activeEvent || (app.camAnim && app.camAnim !== ride.flight)) return stopRide();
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
  if (station.needs && !journey[station.needs] && ride.stay > -PATIENCE) return;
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

// These do not take the controls: hiding the interface, the music, and moving on to a button.
const KEEPS = ['Tab', 'Shift', 'Control', 'Alt', 'Meta', 'h', 'H', 'm', 'M'];
function handOver(e) {
  if (!ride.on || e.target.closest?.('#journey-play')) return;
  if (e.type === 'keydown' && KEEPS.includes(e.key)) return;
  stopRide();
  if (e.key === 'Escape') e.stopImmediatePropagation(); // it only ends the ride
}
export function wireRide(button) {
  button.addEventListener('click', () => (ride.on ? stopRide() : startRide()));
  for (const type of ['pointerdown', 'wheel', 'keydown'])
    window.addEventListener(type, handOver, { capture: true, passive: true });
}
