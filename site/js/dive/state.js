// Inside Saturn's rings: where, and which way you look. Azimuth from Saturn, clockwise as seen from above, in degrees.
import * as THREE from 'three';
import { app } from '../core/state.js';

export const dive = {
  pieces: null, // what buildPieces made for the place you are at
  eye: new THREE.Vector3(), // in the patch, meters: away from Saturn, ahead, north
  speed: new THREE.Vector3(), // meters per second, only from the keys
  up: 1, // 1 north, -1 south: the side the Sun shone on when you came
  az: 0,
  alt: 0,
  lon: 0, // degrees along the ring at the time `since`
  since: 0,
  fall: null, // the flight down
  shine: 1, // how much of the Sun can be seen past Saturn
  sunAlt: 0,
  track: null,
};
export const DIVE_EVENT = { id: 'dive', start: '1000-01-01T00:00', stop: '9999-01-01T00:00' };
export const diving = () => app.scope?.dive ?? null; // the place
