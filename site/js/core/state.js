/* =====================================================================
   SIMULATION STATE
   ===================================================================== */
import { DAY_MS, J2000_MS } from './constants.js';

export const SPEEDS = [
  { label: 'real time', v: 1 / 86400 },
  { label: '1 minute', v: 60 / 86400 },
  { label: '10 minutes', v: 600 / 86400 },
  { label: '1 hour', v: 1 / 24 },
  { label: '6 hours', v: 0.25 },
  { label: '1 day', v: 1 },
  { label: '1 week', v: 7 },
  { label: '1 month', v: 30.436875 },
  { label: '3 months', v: 91.310625 },
  { label: '1 year', v: 365.25 },
  { label: '5 years', v: 1826.25 },
];
export const state = {
  days: (Date.now() - J2000_MS) / DAY_MS,
  playing: true,
  dir: 1,
  speedIdx: 5,
  scaleT: 0,
  scaleFrom: 0,
  scaleTo: 0,
  scaleAnimStart: -1,
  show: {
    orbits: true,
    labels: true,
    places: true,
    axes: false,
    belt: true,
    kuiper: true,
    sky: true,
    clouds: true,
    craft: true,
    detail: true,
    eyes: false, // the Sun as eyes would see it
  },
};
export const bodies = []; // every clickable body
export const byId = {};

// Values that several files change. Everything else is private to its own file.
export const app = {
  sun: null,
  focus: null, // body the camera is locked to
  camAnim: null, // active camera flight
  selected: null, // body shown in the info panel
  belts: null,
  lastRef: null,
  lastWide: 0,
  activeEvent: null,
  eventStopped: false,
  scope: null,
  saved: null,
  rideDir: null,
};
