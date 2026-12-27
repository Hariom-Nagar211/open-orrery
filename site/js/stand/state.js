// Standing on the Moon or Mars: where, and which way you look. Azimuth from north through east, in degrees.
import * as THREE from 'three';
import { app } from '../core/state.js';

export const stand = {
  ground: null, // what buildStand made for the stop you are at
  az: 0,
  alt: 5,
  track: null,
  at: null, // where the lander is, if this stop begins with a flight (astro/descent.js)
  ride: null, // [az, alt] as long as the view follows the flight
  rise: null, // 0 to 1: how far the view has risen to Earth at the end of the flight
  up: new THREE.Vector3(),
  north: new THREE.Vector3(),
  east: new THREE.Vector3(),
  sunAlt: 0,
  cover: 0, // how much of the Sun is hidden by something in front of it
  limit: 6.5,
};
export const STAND_EVENT = { id: 'stand', start: '1900-01-01T00:00', stop: '9999-01-01T00:00' };
export const standing = () => app.scope?.stand ?? null; // the stop
