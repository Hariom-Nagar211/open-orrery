/* =====================================================================
   THE FACE OF THE SUN: boiling gas and dark spots
   The spots are real: every larger group stands where observers measured it that day, as large as they measured it
   (see data/sunspots.js). How a group divides into single spots was not recorded in the lists used here, so that is
   drawn the usual way: a leading spot ahead in the rotation and closer to the equator, smaller ones behind it.
   ===================================================================== */
import * as THREE from 'three';
import { DAY_MS, DEG, J2000_MS, mulberry32 } from '../core/constants.js';
import { app, state } from '../core/state.js';
import { N_LAT, N_LON } from '../astro/sunfield.js';
import { freshSunspots, groupsOn, loadSunspots } from '../data/sunspots.js';

// Where the field at the surface is strong, filled in by sun/magnet.js.
export function fieldTexture() {
  const t = new THREE.DataTexture(new Uint8Array(N_LON * N_LAT), N_LON, N_LAT, THREE.RedFormat, THREE.UnsignedByteType);
  t.wrapS = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

// ---------- Spots ----------
export const FLARES = 4;
export const SPOTS = 64; // drawn at once
const RETRY_MS = 60000;
let record = null, // the packed record, and the last weeks from NOAA
  fresh = null,
  asked = 0,
  askedNow = 0;

function wantRecord() {
  const now = performance.now();
  if (!record && (!asked || now - asked > RETRY_MS)) {
    asked = now;
    loadSunspots().then(
      (r) => (record = r),
      (err) => console.warn('The sunspot record could not be loaded.', err),
    );
  }
  // For days after the packed record ends, ask NOAA for its last weeks. Offline, those days simply have no record.
  const today = (Date.now() - J2000_MS) / DAY_MS;
  if (!record || state.days <= record.to || state.days > today + 1 || !state.show.detail) return;
  if (!askedNow || now - askedNow > (fresh ? 60 : 1) * RETRY_MS) {
    askedNow = now;
    freshSunspots(today).then(
      (r) => (fresh = r),
      () => {},
    );
  }
}
// The groups of a day, largest first. null = no record, undefined = not loaded yet.
export function sunspotsNow(days) {
  if (!record) return undefined;
  return groupsOn(days, record) ?? (days > record.to && fresh ? groupsOn(days, fresh) : null);
}

// One group as spots: [x, y, z, radius, and the direction in which the group runs (x, y, z), a number of its own], with the
// Sun's radius as 1 and Carrington longitude 0 on the x axis. Shares of the area, and places along and across the group:
// two main spots with their followers, as in most groups that grew large.
const PARTS = [
  [0.5, 0.31, 0],
  [0.24, -0.5, 0.02],
  [0.09, -0.06, -0.12],
  [0.06, -0.3, 0.13],
  [0.045, 0.08, 0.1],
  [0.03, -0.62, -0.09],
  [0.02, 0.17, -0.13],
  [0.015, -0.2, -0.05],
];
export function spotsOf({ lat, lon, area, single }) {
  const whole = Math.sqrt(2e-6 * area), // the radius of one round spot of this area
    long = 2 + 0.19 * Math.sqrt(area), // from the first spot to the last, degrees
    alone = single || area < 25,
    rnd = mulberry32(Math.round(lat * 2 + 400) * 7 + (single ? 1 : 0)),
    lean = Math.sin(lat * DEG) * 0.5, // tilted: the leading spot is nearer the equator
    la0 = lat * DEG,
    lo0 = lon * DEG,
    west = [-Math.sin(lo0), 0, -Math.cos(lo0)],
    north = [-Math.sin(la0) * Math.cos(lo0), Math.cos(la0), Math.sin(la0) * Math.sin(lo0)],
    n = Math.hypot(1, lean),
    run = west.map((w, k) => (w - lean * north[k]) / n);
  return (alone ? [[1, 0, 0]] : PARTS).map(([share, along, across], i) => {
    const loose = alone || i < 2 ? 0 : 0.12,
      at = along + loose * (rnd() - 0.5),
      off = across + loose * (rnd() - 0.5),
      la = (lat - lean * at * long + off * long) * DEG,
      lo = (lon + ((at + lean * off) * long) / Math.cos(la0)) * DEG;
    return [
      Math.cos(la) * Math.cos(lo),
      Math.sin(la),
      -Math.cos(la) * Math.sin(lo),
      whole * Math.sqrt(share),
      ...run,
      rnd(),
    ];
  });
}

const _eye = new THREE.Vector3();
// The camera in the Sun's own frame, in solar radii.
export const sunEye = () => app.sun.mesh.worldToLocal(_eye.copy(app.sun.mat.uniforms.uCamRel.value).add(app.sun.pos));
let shownFor = NaN,
  shownFrom = null,
  spots = [];
// Every frame. `near`: the Sun is large enough on the screen for spots to be seen.
export function updateSpots(near) {
  const u = app.sun.mat.uniforms;
  if (near) wantRecord();
  if (!record) return;
  if (!(Math.abs(state.days - shownFor) < 0.02) || shownFrom !== fresh) {
    shownFor = state.days;
    shownFrom = fresh;
    spots = (sunspotsNow(state.days) || []).flatMap(spotsOf).sort((a, b) => b[3] - a[3]);
  }
  // Only those on the side the camera sees have to be drawn.
  app.sun.mesh.worldToLocal(_eye.copy(u.uCamRel.value).add(app.sun.pos)).normalize();
  let n = 0;
  for (const s of spots)
    if (n < SPOTS && s[0] * _eye.x + s[1] * _eye.y + s[2] * _eye.z > -0.1) {
      u.uSpots.value[n].fromArray(s);
      u.uTurn.value[n++].fromArray(s, 4);
    }
  u.uSpotN.value = n;
}
