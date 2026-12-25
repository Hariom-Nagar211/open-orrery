/* =====================================================================
   SKY FROM YOUR PLACE: standing on the ground anywhere on Earth
   ===================================================================== */
import * as THREE from 'three';
import { app } from '../core/state.js';

export const mySky = {
  place: null,
  az: 180,
  alt: 24,
  track: null,
  daylight: true,
  lines: true,
  names: true,
  lights: 0.5,
  limit: 6.5,
  up: new THREE.Vector3(),
  north: new THREE.Vector3(),
  east: new THREE.Vector3(),
  night: null,
  waiting: null, // what a link wants to show as soon as a place is picked, see enterSky
  eclipses: null,
};
export const SKY_EVENT = { id: 'my-sky', start: '1900-01-01T00:00', stop: '9999-01-01T00:00' };
try {
  Object.assign(mySky, JSON.parse(localStorage.getItem('solar-system-sky') || '{}'));
} catch {
  /* private window: nothing is remembered */
}
// A place from a link or from the tour is only borrowed: it is never remembered, and the visitor's own comes back.
let own = null; // { place, borrowed }
export function borrowPlace(p) {
  own = { place: own ? own.place : mySky.place, borrowed: p };
  mySky.place = p;
}
export function ownPlace() {
  if (own && mySky.place === own.borrowed) mySky.place = own.place;
  own = null;
}
export function rememberSky() {
  const { daylight, lines, names, lights } = mySky;
  try {
    const place = own && mySky.place === own.borrowed ? own.place : mySky.place;
    localStorage.setItem('solar-system-sky', JSON.stringify({ place, daylight, lines, names, lights }));
  } catch {
    /* fine */
  }
}
export const inSky = () => !!(app.scope && app.scope.sky);
