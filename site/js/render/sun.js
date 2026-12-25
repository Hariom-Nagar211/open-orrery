/* =====================================================================
   THE FACE OF THE SUN: boiling gas and dark spots
   The spots are real: every larger group stands where observers measured it that day, as large as they measured it
   (see data/sunspots.js). How a group divides into single spots was not recorded in the lists used here, so that is
   drawn the usual way: a leading spot ahead in the rotation and closer to the equator, smaller ones behind it.
   ===================================================================== */
import * as THREE from 'three';
import { DAY_MS, DEG, J2000_MS, clamp, mulberry32 } from '../core/constants.js';
import { app, state } from '../core/state.js';
import { freshSunspots, groupsOn, loadSunspots } from '../data/sunspots.js';

// A tile of cells about 1,500 km wide on the Sun, brightest in the middle, with dark lanes between them.
export function grainTexture(N = 256, cells = 20) {
  const rnd = mulberry32(11),
    seeds = Array.from({ length: cells * cells }, () => [rnd(), rnd(), 0.75 + 0.5 * rnd()]),
    d = new Uint8Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = (x / N) * cells,
        v = (y / N) * cells,
        cu = Math.floor(u),
        cv = Math.floor(v);
      let a = 9,
        b = 9,
        light = 1;
      for (let j = cv - 1; j <= cv + 1; j++)
        for (let i = cu - 1; i <= cu + 1; i++) {
          const s = seeds[((j + cells) % cells) * cells + ((i + cells) % cells)],
            r = Math.hypot(i + s[0] - u, j + s[1] - v);
          if (r < a) {
            b = a;
            a = r;
            light = s[2];
          } else if (r < b) b = r;
        }
      d[y * N + x] = clamp(255 * (0.12 + 0.62 * light * Math.min(1, (b - a) * 2.4)), 0, 255);
    }
  const t = new THREE.DataTexture(d, N, N, THREE.RedFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

// ---------- Spots ----------
export const SPOTS = 48; // drawn at once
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

// One group as spots: [x, y, z, radius], with the Sun's radius as 1 and Carrington longitude 0 on the x axis.
export function spotsOf({ lat, lon, area, single }) {
  const whole = Math.sqrt(2e-6 * area), // the radius of one round spot of this area
    long = 2 + 0.19 * Math.sqrt(area), // from the first spot to the last, degrees
    // [share of the area, place along the group]
    parts =
      single || area < 25
        ? [[1, 0]]
        : [
            [0.58, 0.3],
            [0.27, -0.55],
            [0.1, -0.12],
            [0.05, -0.3],
          ];
  return parts.map(([share, at], i) => {
    const across = i > 1 ? (i - 2.5) * 0.25 * long : 0,
      la = (lat - Math.sin(lat * DEG) * 0.5 * at * long + across) * DEG, // tilted: the leading spot is nearer the equator
      lo = (lon + (at * long) / Math.cos(lat * DEG)) * DEG;
    return [Math.cos(la) * Math.cos(lo), Math.sin(la), -Math.cos(la) * Math.sin(lo), whole * Math.sqrt(share)];
  });
}

const _eye = new THREE.Vector3();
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
    if (n < SPOTS && s[0] * _eye.x + s[1] * _eye.y + s[2] * _eye.z > -0.1) u.uSpots.value[n++].fromArray(s);
  u.uSpotN.value = n;
}
