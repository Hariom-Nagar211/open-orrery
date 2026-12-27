/* =====================================================================
   THE PANEL OF AN ASTEROID: what JPL knows about it, what nobody knows, and who is closest
   ===================================================================== */
import { TYPES, belt, findNeighbor } from '../astro/asteroids.js';
import { toTDB } from '../astro/orbits.js';
import { AU_KM, C_KM_S, DEG } from '../core/constants.js';
import { $, fmtKm, fmtLight } from '../core/format.js';
import { app, byId, state } from '../core/state.js';
import { PHOTOGRAPHED, STORIES, TYPE_TEXT } from '../data/asteroids.js';
import { asteroid, nameOf, sizeOf } from '../scene/asteroid.js';
import { focusOn } from '../view/camera.js';
import { releaseCamera, swatchCSS } from './panels.js';
import { toTop } from './sheet.js';

const kmText = (km) => (km < 10 ? km.toFixed(1) : Math.round(km).toLocaleString('en-US'));
export const fmtSize = (i) => `${belt.km[i] ? '' : 'about '}${kmText(sizeOf(i))} km`;
function dayText(h) {
  if (h >= 100) return `${Math.round(h / 24)} days`;
  const m = Math.round(h * 60);
  return h < 1 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}
const line = (id, text) => `<div class="live-row"><span>${text}</span><span id="lv-${id}">\u2014</span></div>`;

export function asteroidCard(b) {
  const i = b.rock,
    number = belt.number[i],
    [h, k, p, q] = belt.tilt.subarray(4 * i, 4 * i + 4),
    a = belt.a[i],
    S = b.measured,
    stat = (what, value, wide) =>
      value
        ? `<div class="stat${wide ? ' wide' : ''}"><div class="k">${what}</div><div class="v">${value}</div></div>`
        : '';
  const shape = S
    ? `<div class="source"><span class="badge real">Real shape</span>Measured with telescopes by ${S.by}, from <a href="https://damit.cuni.cz/projects/damit/asteroid_models/view/${S.model}" target="_blank" rel="noopener">DAMIT</a> (CC BY 4.0), and turned as it is at this moment. Craters smaller than some tens of kilometers are missing. ${number === 21 ? 'The spacecraft Rosetta photographed half of it in 2010; those pictures are not used here' : 'No one has photographed the ground up close'}, so its color is even.</div>`
    : `<div class="source"><span class="badge painted">Plain ball</span>${
        PHOTOGRAPHED.has(number)
          ? 'A spacecraft has photographed it, so its true shape is known, but we do not have it here yet. In reality it is uneven.'
          : 'We have no measured shape for it, so none is invented. In reality it is surely uneven, with craters.'
      }</div>`;
  const known = [belt.km[i] && 'size', belt.albedo[i] && 'brightness', belt.hours[i] && 'rotation'].filter(Boolean);
  $('info-content').innerHTML = `
    <div class="info-head">
      <div class="info-swatch" style="background:${swatchCSS(b)}"></div>
      <div><div class="info-name">${b.name}</div><div class="info-type">${b.type}</div></div>
    </div>
    <div class="info-desc">${STORIES[number] || 'One of more than a million known asteroids between Mars and Jupiter. They are so far apart that spacecraft fly through without steering around any.'}</div>
    <div class="section-title lead-title">Live \u00b7 simulation time</div>
    <div class="live lead">${line('sun', 'Distance from Sun')}${line('speed', 'Orbital speed')}${line('earth', 'Distance from Earth')}${line('light', 'Light travel to Earth')}${line('near', 'Nearest neighbor')}${line('apart', 'Distance to it')}</div>
    <div class="section-title">Key facts</div>
    <div class="stats">
      ${stat('Diameter', S ? `${kmText(S.km)} km (${S.size.join(' × ')} km)` : belt.km[i] ? fmtSize(i) : `${fmtSize(i)}, judged by its brightness`, true)}
      ${stat('Type', TYPE_TEXT[TYPES[belt.type[i]]] || 'Not known', true)}
      ${stat('Rotation period', belt.hours[i] ? dayText(belt.hours[i]) : 'Not known')}
      ${stat('Light reflected', belt.albedo[i] ? `${Math.round(100 * belt.albedo[i])}%` : 'Not known')}
      ${stat('Mean distance from Sun', `${Math.round(a * 149.5978707)} million km (${a.toFixed(2)} AU)`, true)}
      ${stat('Orbital period', `${(b.P / 365.25).toFixed(2)} years`)}
      ${stat('Eccentricity', Math.hypot(h, k).toFixed(3))}
      ${stat('Inclination', `${((2 * Math.atan(Math.hypot(p, q))) / DEG).toFixed(1)}°`)}
    </div>
    <div class="section-title">Data sources</div>
    ${shape}
    <div class="source"><span class="badge real">Orbit</span>JPL's orbit of June 2026, followed through time under the pull of all eight planets, 1900\u20132100.${known.length ? ` Its ${known.join(known.length > 2 ? ', ' : ' and ').replace(/, (?=\w+$)/, ' and ')} ${known.length > 1 ? 'are' : 'is'} from JPL's Small-Body Database.` : ''}</div>
    <div class="info-actions">
      <button class="text-btn" id="info-near" disabled>Fly to the neighbor</button>
      <button class="text-btn" id="info-release">Release camera</button>
    </div>`;
  $('info').classList.add('open');
  toTop();
  $('info-release').addEventListener('click', releaseCamera);
  $('info-near').addEventListener('click', () => b.near && focusOn(asteroid(b.near.i)));
  b.onShape = () => asteroidCard(b); // its real shape has arrived
  b.near = b.search = null;
  updateAsteroidLive(b, setText);
}
const setText = (id, text) => {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
};

export function updateAsteroidLive(b, set) {
  const km = b.trueAU.length() * AU_KM,
    earth = b.trueAU.distanceTo(byId.earth.trueAU) * AU_KM,
    s = b.way.state;
  set('lv-sun', `${(km / AU_KM).toFixed(4)} AU \u00b7 ${fmtKm(km)}`);
  set('lv-speed', `${((Math.hypot(s[3], s[4], s[5]) * AU_KM) / 86400).toFixed(2)} km/s`);
  set('lv-earth', `${(earth / AU_KM).toFixed(4)} AU \u00b7 ${fmtKm(earth)}`);
  set('lv-light', fmtLight(earth / C_KM_S));
  const n = b.near,
    button = $('info-near');
  set('lv-near', n ? nameOf(n.i) : b.nobody ? 'only known near 2026' : 'looking…');
  if (button) button.disabled = !n;
  if (n) {
    const p = n.path.at(toTDB(state.days));
    set('lv-apart', fmtKm(Math.hypot(p[0] - b.trueAU.x, p[2] - b.trueAU.y, -p[1] - b.trueAU.z) * AU_KM));
  } else set('lv-apart', '\u2014');
}

// Who is closest changes as they all move on at their own speed. Looks again after some days, a few milliseconds per frame.
const AGAIN = 10; // days
let rested = 0;
export function updateNeighbor(now) {
  const b = app.selected;
  if (b?.rock === undefined || app.scope) return;
  if (!b.search) {
    if ((b.near !== null || b.nobody) && (Math.abs(state.days - b.askedAt) < AGAIN || now - rested < 1500)) return;
    b.askedAt = state.days;
    b.search = findNeighbor(belt, b.rock, toTDB(state.days), b.way);
  }
  for (const end = performance.now() + 3; performance.now() < end;) {
    const { done, value } = b.search.next();
    if (!done) continue;
    b.near = value;
    b.nobody = !value;
    b.search = null;
    rested = now;
    return;
  }
}
