/* =====================================================================
   THE CARD OF A STOP: its story, the stops nearby, and moments worth seeing
   ===================================================================== */
import { skylineAt } from '../astro/rings.js';
import { nextCover, nextSun, seenFrom } from '../astro/stand.js';
import { $, folded } from '../core/format.js';
import { compact } from '../core/layout.js';
import { app, state } from '../core/state.js';
import { stopsAt } from '../data/stops.js';
import { utcDays } from '../scene/spacecraft.js';
import { fmtDate, toast } from '../ui/events.js';
import { setDateInput, setPlaying, setReverse, setSpeed, updateClock } from '../ui/panels.js';
import { expandSheet, sheetMode, toTop, tuckSheet } from '../ui/sheet.js';
import { updateSystem } from '../view/update.js';
import { landAgain, landNotes } from '../land/panel.js';
import { stand, standing } from './state.js';
import { enterStand } from './view.js';

const MIN = 1 / 1440;
// Each finds { days, speed, fov } or null. Speeds are places in SPEEDS: 0 real time, 1 a minute and 2 ten minutes a second.
const MOMENTS = {
  visit: { find: (s) => ({ days: utcDays(s.when), speed: 0 }) },
  sunrise: { name: 'Next sunrise', find: (s, t) => sunAt(s, t, true) },
  sunset: { name: 'Next sunset', find: (s, t) => sunAt(s, t, false) },
  earth: {
    name: 'Earth hides the Sun',
    find: (s, t) => coverAt(s, 'earth', t, 1500, { before: 15 * MIN, speed: 2, fov: 14 }),
  },
  phobos: {
    name: 'Phobos crosses the Sun',
    find: (s, t) => coverAt(s, 'phobos', t, 700, { before: 12 / 86400, speed: 0, fov: 1.1 }),
  },
  deimos: {
    name: 'Deimos crosses the Sun',
    find: (s, t) => coverAt(s, 'deimos', t, 1400, { before: 20 / 86400, speed: 0, fov: 1.1 }),
  },
};
const AT = { moon: ['visit', 'sunrise', 'sunset', 'earth'], mars: ['visit', 'sunrise', 'sunset', 'phobos', 'deimos'] };
// The Sun rises and sets behind the hills, not behind a level horizon.
function sunAt(stop, t, up) {
  const moon = stop.world === 'moon',
    step = (moon ? 60 : 4) * MIN * (up ? 1 : -1),
    clear = (x) => {
      const s = seenFrom(stop, 'sun', x);
      return s.alt > skylineAt(stand.ground.skyline, s.az);
    };
  // Start a little earlier: past the level horizon, the Sun may still be behind a hill.
  for (let from = t - (moon ? 2 : 0.15), round = 0; round < 4; round++) {
    const level = nextSun(stop, from, up);
    if (level === null) return null;
    // Behind a hill it rises later and sets earlier. Seen from high up it is the other way around.
    const was = clear(level),
      by = was ? -step : step;
    let a = level,
      b = level + by;
    for (let k = 0; k < 120 && clear(b) === was; k++) [a, b] = [b, b + by];
    for (let k = 0; k < 16; k++) {
      const m = (a + b) / 2;
      if (clear(m) === was) a = m;
      else b = m;
    }
    if (b > t + (moon ? 90 : 10) * MIN)
      return { days: b - (moon ? 60 : 8) * MIN, speed: moon ? 2 : 1, fov: 40, low: true };
    from = level + (moon ? 1 : 0.1); // over already: the next one
  }
  return null;
}
function coverAt(stop, by, t, days, { before, speed, fov }) {
  const c = nextCover(stop, by, t + before + MIN, days);
  return c && { days: c.from - before, speed, fov, track: true };
}
export function goToMoment(key) {
  const stop = standing();
  if (!stop) return false;
  const m = MOMENTS[key].find(stop, state.days);
  if (!m) {
    toast('That does not happen here in the next few years');
    return false;
  }
  if (stop.flight && key === 'visit') return landAgain();
  state.days = m.days;
  setReverse(false);
  setSpeed(m.speed);
  setPlaying(true);
  setDateInput();
  updateSystem(state.days);
  updateClock(true);
  const s = seenFrom(stop, 'sun', state.days);
  stand.track = null;
  if (m.track) stand.track = app.sun;
  else if (m.low) [stand.az, stand.alt] = [s.az, Math.max(s.alt, 0) + 6];
  else [stand.az, stand.alt] = [(s.az + 75) % 360, 3];
  app.scope.fov = m.fov ?? (window.innerWidth > window.innerHeight ? 62 : 74);
  refreshStandCard(true);
  tuckSheet(); // on phones the card would cover it
  return true;
}

export function wireStand() {
  $('stand-about').addEventListener('click', () => {
    const open = $('info').classList.contains('open');
    if (open && (!compact() || sheetMode() === 'full')) $('info').classList.remove('open');
    else {
      if (!open) standCard();
      setTimeout(expandSheet, 0); // once the sheet knows its new content
    }
  });
}
export function standCard() {
  const s = standing(),
    mars = s.world === 'mars',
    fromPanel = $('info').contains(document.activeElement);
  $('info').classList.add('open');
  $('info-content').innerHTML = `
    <div class="info-head"><div><div class="info-name" id="stand-name" tabindex="-1">${s.name}</div><div class="info-type">${s.site} · ${mars ? 'Mars' : 'the Moon'}</div></div></div>
    <div class="info-desc">${s.text}</div>
    <div class="live-row"><span>Sun</span><span id="stand-sun"></span></div>
    <div class="section-title">Stand at</div>
    <div class="info-actions wrap">${stopsAt(s.site)
      .map(
        (o) =>
          `<button class="text-btn${o === s ? ' on' : ''}" data-stop="${o.id}"${o === s ? ' aria-current="true"' : ''}>${o.name}</button>`,
      )
      .join('')}</div>
    <div class="section-title">Moments</div>
    <div class="info-actions wrap">${AT[s.world]
      .map(
        (k) =>
          `<button class="text-btn" data-moment="${k}">${MOMENTS[k].name ?? `${s.moment}, ${fmtDate(utcDays(s.when))}`}</button>`,
      )
      .join('')}</div>
    ${
      s.flight
        ? landNotes()
        : `<p class="place-note stand-note">The shape of the land is measured from orbit, with a height every ${mars ? '1 m nearby and every 20 m' : '2 m nearby and every 5 m'} farther out. Smaller rocks${mars ? ', the rover' : ', the lander'} and tracks are missing.${mars ? ' The sky is computed for an ordinary amount of dust; on real days it varies.' : ''}</p>`
    }
    ${folded(
      'Data sources',
      `<div class="source"><span class="badge real">Ground</span>${
        mars
          ? 'USGS maps for the Mars 2020 landing: <a href="https://doi.org/10.5066/P9REJ9JN" target="_blank" rel="noopener">HiRISE</a> and <a href="https://doi.org/10.5066/P906QQT8" target="_blank" rel="noopener">CTX</a> pictures.'
          : `<a href="https://data.lroc.im-ldi.com/lroc/view_rdr${s.flight ? '/NAC_DTM_APOLLO11' : '_product/NAC_DTM_APOLLO17_2M'}" target="_blank" rel="noopener">Lunar Reconnaissance Orbiter Camera</a>, NASA / GSFC / Arizona State University.`
      }</div>
    <div class="source"><span class="badge real">Position</span><a href="${s.source.url}" target="_blank" rel="noopener">${s.source.text}</a>.</div>
    ${mars ? '<div class="source"><span class="badge real">Sky</span>Computed from measured dust: <a href="https://doi.org/10.1111/cgf.15010" target="_blank" rel="noopener">Schneegans et al. 2024</a>.</div>' : ''}`,
    )}`;
  for (const b of $('info-content').querySelectorAll('[data-stop]'))
    b.addEventListener('click', () => b.dataset.stop !== standing()?.id && enterStand(b.dataset.stop));
  for (const b of $('info-content').querySelectorAll('[data-moment]'))
    b.addEventListener('click', () => goToMoment(b.dataset.moment));
  refreshStandCard(true);
  toTop();
  if (fromPanel) $('stand-name').focus({ preventScroll: true });
}
let last = 0;
export function refreshStandCard(force) {
  const now = performance.now(),
    row = $('stand-sun'),
    stop = standing();
  if (!row || !stop || (!force && now - last < 500)) return;
  last = now;
  const h = stand.sunAlt;
  row.textContent =
    stand.cover > 0.005
      ? `${Math.max(1, Math.round(100 * stand.cover))}% hidden`
      : h < -0.3
        ? 'Down: it is night here'
        : `${Math.max(0, Math.round(h))}° high`;
}
