/* =====================================================================
   VISITING A PLACE: the flight there, its story, and the list of places in a world's info panel
   ===================================================================== */
import { formatSpot, goodHeight, nextLight } from '../astro/places.js';
import { drivenBy, onPlane, reached } from '../astro/tracks.js';
import { DEG, clamp } from '../core/constants.js';
import { $, MON } from '../core/format.js';
import { app, state } from '../core/state.js';
import { utcDays, startWait } from '../scene/spacecraft.js';
import { LANDING_SOURCES } from '../data/landings.js';
import { stopsAt } from '../data/stops.js';
import { enterStand } from '../stand/view.js';
import { TRACKS, UNDRAWN } from '../data/tracks.js';
import { closest } from '../render/detail.js';
import { camera, controls } from '../render/renderer.js';
import { flyOver, holdGround } from '../view/camera.js';
import { above, choosePlace, hasPlaces, placesOf } from '../view/places.js';
import { dayOf, loadTracks, trackOf } from '../view/tracks.js';
import { displayRadius, updateSystem } from '../view/update.js';
import { cutTo, endEvent, fmtDate, throughBlack, toast } from './events.js';
import { selectBody, setDateInput, swatchCSS, updateClock } from './panels.js';
import { toTop } from './sheet.js';

// Where the maps show nothing although the place is known, by latitude. Radar found Titan's polar lakes.
const BLANK = { titan: (lat) => lat > 45 || lat < -62 };
// Winter night lasts about 40 years at the poles of these moons. All we know of them was seen on this day.
const VOYAGER = { parent: 'uranus', at: '1986-01-24T12:00' };
const BEST = 6; // places shown before "More places"
const onWorld = (b) => (b.id === 'moon' ? 'the Moon' : b.name);
const fmtSize = (km) => `${km < 10 ? km : Math.round(km).toLocaleString('en-US')} km`;
const fmtDay = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MON[m - 1]} ${y}`;
};
const kindOf = (p) => (p.site ? (p.impact ? 'Impact site' : 'Landing site') : p.what);

// ---------- Going there ----------
let lifted = null; // the world whose clouds a visit switched off, until you leave it
function setClouds(on) {
  state.show.clouds = $('tg-clouds').checked = on;
}
export const cloudsLifted = () => !!lifted;
export function liftClouds(b) {
  setClouds(false);
  lifted = b;
}
export async function visit(p) {
  const wanted = startWait();
  // Without its path, or before a slow connection brings it, the place is still worth a visit.
  if (p.site && p.name in TRACKS)
    await Promise.race([loadTracks().catch(() => {}), new Promise((done) => setTimeout(done, 1500))]);
  if (!wanted()) return; // went somewhere else meanwhile
  const b = p.body,
    path = p.site && trackOf(p.name),
    goal = path ? { body: b, at: path.middle } : p;
  endEvent();
  app.focus = b;
  controls.enablePan = false;
  const said = [];
  if (b.veil && state.show.clouds) {
    liftClouds(b);
    said.push(`Clouds and haze are off while you visit ${b.name}`);
  }
  // Seen from straight above, a feature fills about half of the picture.
  const tall = Math.tan((camera.fov * DEG) / 2),
    fov = 2 * Math.atan(tall * Math.min(1, camera.aspect)),
    ground = p.at.length() - 1, // of a world that is not round
    // Without sharper maps, stay higher.
    low = Math.max((closest(b, above(p)) - ground) * (path ? 0.6 : 1.15), navigator.onLine || path ? 0 : 0.17),
    height =
      ground +
      (path
        ? Math.max(low, (camera.aspect < 0.8 ? 1.5 : 0.8) * goodHeight(path.wide, 1, fov)) // a phone's card hides half of the picture
        : p.site
          ? Math.max(0.06, low)
          : clamp(goodHeight(p.size * b.radius, b.radius, fov), low, 2.2));
  const then = state.days,
    winter = nextLight(b.id, p.lat, p.lon, then) === null && b.parent === VOYAGER.parent,
    light = nextLight(b.id, p.lat, p.lon, winter ? utcDays(VOYAGER.at) : then);
  let night = '';
  const show = () => {
    showStory(p, night, then);
    if (said.length) toast(said.join('. '));
  };
  if (light === null) night = 'The Sun does not rise here at this time of year, so it stays dark.';
  if (light === null || light === then) {
    show();
    flyOver(b, (v) => above(goal, v), height);
    return;
  }
  // Dark now: move to the next morning, and say so.
  const sameDay = fmtDate(then) === fmtDate(light);
  night = `It was night here, so time moved ${sameDay ? 'to ' : `from ${fmtDate(then)} to ${fmtDate(light)}, `}the next morning.`;
  if (winter)
    night = `The south of ${b.name} is in a winter night that lasts for decades, so time moved from ${fmtDate(then)} to ${fmtDate(light)}, the week Voyager 2 flew past and took the only close pictures.`;
  said.push(`It was night there: time moved to ${sameDay ? 'the next morning' : fmtDate(light)}`);
  throughBlack(() => {
    goTo(light);
    cutTo(b, above(goal), displayRadius(b) * (1 + height));
    holdGround(b, height);
    show();
  });
}
function goTo(days) {
  state.days = days;
  setDateInput();
  updateClock(true);
  updateSystem(days);
}
// Called every frame: clouds that a visit switched off come back once you leave.
export function afterVisit() {
  if (lifted && app.focus !== lifted) {
    setClouds(true);
    lifted = null;
  }
}
$('tg-clouds').addEventListener('change', () => (lifted = null)); // the visitor's own choice stays

// ---------- The path of a rover ----------
// The distance and a small map, north up, as far as the rover had come on the date shown.
function pathOf(p) {
  if (UNDRAWN.includes(p.name))
    return { map: '<p class="path-how">We found no published coordinates of this rover’s path, so none is drawn.</p>' };
  const path = p.site && trackOf(p.name);
  if (!path) return null;
  const about = TRACKS[p.name],
    [rover, ...more] = path.parts,
    day = dayOf(p.name),
    last = rover.until ?? rover.day.at(-1);
  if (reached(rover, day) < 2)
    return { map: '<p class="path-how">On this date there was no path to show yet.</p>', source: about.source };
  const until = fmtDate(state.days - Math.max(0, day - last)),
    going = day < last;
  const km = rover.km
    ? `${drivenBy(rover.km, day).toFixed(1)} km up to ${until}`
    : `${about.km} km${going ? ' in the end' : ''}`;
  // The frame holds the whole path, so that it can be compared from one date to another.
  const r = p.body.radius,
    lines = path.parts.map((t) => onPlane(t, rover, r)),
    all = lines.flat(),
    span = (i) => [Math.min(...all.map((q) => q[i])), Math.max(...all.map((q) => q[i]))],
    [west, east] = span(0),
    [south, north] = span(1),
    W = 300,
    k = Math.min((W - 24) / (east - west), 190 / (north - south)),
    H = Math.round((north - south) * k + 44),
    x = (q) => (W / 2 + (q[0] - (west + east) / 2) * k).toFixed(1),
    y = (q) => (12 + (north - q[1]) * k).toFixed(1);
  const line = (points, kind) =>
    points.length > 1 ? `<polyline class="${kind}" points="${points.map((q) => `${x(q)},${y(q)}`).join(' ')}"/>` : '';
  const seen = lines.map((l, i) => l.slice(0, reached(path.parts[i], day))),
    here = seen[0].at(-1),
    bar = [0.5, 1, 2, 5, 10].findLast((n) => n * k < W / 3) || 0.5;
  const map = `<svg class="path-map" viewBox="0 0 ${W} ${H}" role="img" aria-label="Map of the path, north up">
      ${line(seen[0], about.joined ? 'joined' : 'drive')}${more.map((_, i) => line(seen[i + 1], 'flight')).join('')}
      <circle class="start" cx="${x([0, 0])}" cy="${y([0, 0])}" r="3.5"/><circle class="end" cx="${x(here)}" cy="${y(here)}" r="3.5"/>
      <path class="bar" d="M12 ${H - 8}h${(bar * k).toFixed(1)}"/><text x="${(18 + bar * k).toFixed(1)}" y="${H - 4}">${bar} km</text>
      <text x="${W - 12}" y="${H - 4}" text-anchor="end">north is up</text>
    </svg><p class="path-how">${about.how}</p>`;
  return { km, map, source: about.source };
}

// ---------- Its story ----------
function showStory(p, night, then) {
  const b = p.body,
    fromPanel = $('info').contains(document.activeElement);
  selectBody(b); // marks the world in the list; its card is replaced here
  choosePlace(p);
  const stat = (k, v, wide) =>
    v ? `<div class="stat${wide ? ' wide' : ''}"><div class="k">${k}</div><div class="v">${v}</div></div>` : '';
  const source = p.site
    ? LANDING_SOURCES[p.from]
    : b.id === 'earth'
      ? { text: 'Natural Earth', url: 'https://www.naturalearthdata.com/' }
      : { text: 'IAU / USGS Gazetteer of Planetary Nomenclature', url: 'https://planetarynames.wr.usgs.gov/' };
  const path = pathOf(p);
  const exact = p.off
    ? ` Known to within about ${p.off} km.`
    : p.rough
      ? ' This is an estimate: the exact spot is not known.'
      : '';
  $('info-content').innerHTML = `
    <div class="info-head">
      <div class="info-swatch" style="background:${swatchCSS(b)}"></div>
      <div><div class="info-name" id="place-name" tabindex="-1">${p.name}</div><div class="info-type">${kindOf(p)} on ${onWorld(b)}</div></div>
    </div>
    ${p.story ? `<div class="info-desc">${p.story}</div>` : ''}
    ${night ? `<p class="place-note">${night}${night.includes('time moved') ? ` <button id="place-then">Go back${fmtDate(then) === fmtDate(state.days) ? '' : ` to ${fmtDate(then)}`}</button>` : ''}</p>` : ''}
    ${BLANK[b.id]?.(p.lat) ? `<p class="place-note">Radar found this place. The map used here, made from pictures, is blank this close to the pole.</p>` : ''}
    <div class="stats${p.story ? '' : ' place-only'}">
      ${stat('Date', p.date && fmtDay(p.date))}
      ${stat('Who', p.by)}
      ${stat(p.style === 'crater' ? 'Diameter' : 'Size', p.km && fmtSize(p.km))}
      ${stat('Distance driven', path?.km, true)}
      ${stat('Coordinates', formatSpot(p.lat, p.lon), !p.km)}
      ${stat('Origin of the name', p.origin, true)}
    </div>
    ${path?.map || ''}
    <div class="section-title">Data sources</div>
    <div class="source"><span class="badge real">Position</span><a href="${source.url}" target="_blank" rel="noopener">${source.text}</a>.${exact}</div>
    ${path?.source ? `<div class="source"><span class="badge real">Path</span><a href="${path.source.url}" target="_blank" rel="noopener">${path.source.text}</a>.</div>` : ''}
    <div class="info-actions">
      ${p.site && stopsAt(p.name).length ? `<button class="text-btn main" id="place-stand">${stopsAt(p.name)[0].flight ? 'Land with them' : 'Stand here'}</button>` : ''}
      <button class="text-btn" id="place-back">Back to ${onWorld(b)}</button>
      <button class="text-btn" id="place-next">Next place</button>
    </div>`;
  toTop();
  if (fromPanel) $('place-name').focus({ preventScroll: true });
  $('place-stand')?.addEventListener('click', () => enterStand(stopsAt(p.name)[0].id));
  $('place-back').addEventListener('click', () => selectBody(b));
  $('place-next').addEventListener('click', async () => {
    const list = tour(await placesOf(b));
    visit(list[(list.indexOf(p) + 1) % list.length]);
  });
  $('place-then')?.addEventListener('click', (e) => {
    goTo(then);
    e.target.parentNode.textContent = 'You are back at the date you came from. It is night here.';
  });
}

// ---------- "Places to visit" ----------
// Landing sites first, but at most as many as leave room for the most famous places of nature.
function best(all) {
  const sites = all.filter((p) => p.site),
    nature = all.filter((p) => p.famous);
  const from = Math.min(sites.length, Math.max(3, BEST - nature.length));
  return [...sites.slice(0, from), ...nature.slice(0, BEST - from)];
}
// The order of "Next place": first the best, then the others with a story.
const tour = (all) => [...new Set([...best(all), ...all.filter((p) => p.story)])];
const plain = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f’']/g, '')
    .toLowerCase();

// Fills the section that selectBody() leaves in a world's card. The names load on the first visit.
export async function listPlaces(b) {
  choosePlace(null);
  const box = $('info-places');
  if (!box || !hasPlaces(b)) return;
  let all;
  try {
    all = await placesOf(b);
  } catch {
    return; // no connection: the rest of the card still works
  }
  if (!box.isConnected) return; // another card has opened meanwhile
  const few = best(all);
  box.innerHTML = `<div class="section-title">Places to visit</div><div class="spots" id="spots"></div>${
    all.length > few.length
      ? `<button class="text-btn spots-more" id="spots-more">All ${all.length} places</button>`
      : ''
  }`;
  const show = (list) => {
    $('spots').replaceChildren(...list.map(button));
  };
  show(few);
  $('spots-more')?.addEventListener('click', (e) => {
    const find = document.createElement('div');
    find.className = 'find';
    find.innerHTML = `<input type="text" id="spots-find" placeholder="Search ${all.length} places" aria-label="Search places on ${onWorld(b)}" autocomplete="off" spellcheck="false">`;
    $('spots').before(find);
    e.target.remove();
    show(all);
    const input = $('spots-find');
    input.focus({ preventScroll: true });
    input.addEventListener('input', () => {
      const q = plain(input.value.trim());
      show(all.filter((p) => plain(`${p.name} ${kindOf(p)}`).includes(q)));
    });
    input.addEventListener('keydown', (k) => {
      if (k.key === 'Enter') $('spots').firstChild?.click();
    });
  });
}
function button(p) {
  const el = document.createElement('button');
  el.className = 'body-btn';
  const more = p.site
    ? `${kindOf(p)} · ${p.date.slice(0, 4)}`
    : [p.what, p.km && fmtSize(p.km)].filter(Boolean).join(' · ');
  el.innerHTML = `<span class="spot ${p.style}${p.impact ? ' impact' : ''}"></span><span class="two">${p.name}<small>${more}</small></span>`;
  el.addEventListener('click', () => visit(p));
  return el;
}
