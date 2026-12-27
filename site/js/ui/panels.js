import { heliocentric, moonVector, toTDB } from '../astro/orbits.js';
import { AU_KM, C_KM_S, DAY_MS, J2000_MS, clamp } from '../core/constants.js';
import { $, DOW, MON, fact, fmtKm, fmtLight, folded } from '../core/format.js';
import { compact } from '../core/layout.js';
import { SPEEDS, app, bodies, byId, state } from '../core/state.js';
import { PLANET_DEFS, SURFACES } from '../data/bodies.js';
import { SHARPER_MAPS } from '../data/sharper-maps.js';
import { wireSky } from '../ground/card.js';
import { wireStand } from '../stand/card.js';
import { DIVES } from '../data/dives.js';
import { wireDiveCard } from '../dive/card.js';
import { diving } from '../dive/state.js';
import { enterDive, surface, wireDive } from '../dive/view.js';
import { fromWall, wallClock } from '../ground/local-time.js';
import { inSky } from '../ground/state.js';
import { openSky } from '../ground/view.js';
import { enterStand } from '../stand/view.js';
import { bloom, camera, composer, controls, labelRenderer, renderer } from '../render/renderer.js';
import { cloudsNow } from '../render/earth-day.js';
import { className, lightOf } from '../astro/flares.js';
import { flareOf } from '../sun/flares.js';
import { magnet } from '../sun/magnet.js';
import { sunspotsNow } from '../render/sun.js';
import { crafts } from '../scene/spacecraft.js';
import { asteroidCard, updateAsteroidLive } from './asteroid-card.js';
import { buildSearch, listAsteroids } from './search.js';
import { TABS, craftCard, endEvent, showTab, updateCraftLive } from './events.js';
import { listPlaces } from './places.js';
import { soundSources, toggleSound } from './sound.js';
import { choiceMade, closeDrawers, layoutSheet, openDrawer, toTop, toggleDrawer, wireSheet } from './sheet.js';
import { focusOn, overview, setScaleMode } from '../view/camera.js';
import { openJourney } from '../deep/journey.js';
import { zoomScope } from '../view/telescope.js';

export function swatchCSS(b) {
  return `radial-gradient(circle at 35% 35%, #fff8, ${b.color} 45%, #000c 100%)`;
}

export function buildNavigator() {
  const nav = $('list-bodies');
  buildSearch(nav);
  const add = (b, to = nav) => {
    const btn = document.createElement('button');
    btn.className = 'body-btn' + (b.kind === 'moon' ? ' moon' : '');
    btn.innerHTML = `<span class="dot" style="background:${b.color};box-shadow:0 0 8px ${b.color}88"></span>${b.name}`;
    if (b.key) btn.title = `${b.name} (${b.key})`;
    btn.addEventListener('click', () => {
      focusOn(b);
      choiceMade();
    });
    b.navBtn = btn;
    to.append(btn);
  };
  add(app.sun);
  for (const def of PLANET_DEFS) {
    const p = byId[def.id];
    add(p);
    if (p.moons.length) addMoons(p, add, nav);
  }
  const comets = document.createElement('details');
  comets.innerHTML = '<summary class="nav-title">Comets and visitors</summary>';
  nav.append(comets);
  crafts.filter((c) => c.comet).forEach((c) => add(c, comets));
  listAsteroids(nav);
}
// The moons stay folded away until their planet or one of them is chosen, or the button beside the planet is pressed.
// Those that came out by a choice fold away again with the next one.
let unfolded = null;
function unfoldMoons(b) {
  const p = b.parentBody || b;
  if (p === unfolded) return;
  unfolded?.showMoons(false);
  unfolded = p.showMoons && !p.moonsShown ? p : null;
  unfolded?.showMoons(true);
}
function addMoons(p, add, nav) {
  const row = document.createElement('div'),
    more = document.createElement('button'),
    list = document.createElement('div'),
    n = p.moons.length;
  row.className = 'nav-row';
  more.className = 'moons-btn';
  more.textContent = n === 1 ? '1 moon' : `${n} moons`;
  more.setAttribute('aria-label', `${more.textContent} of ${p.name}`);
  p.showMoons = (on) => {
    p.moonsShown = on;
    list.hidden = !on;
    more.setAttribute('aria-expanded', on);
  };
  p.showMoons(false);
  more.addEventListener('click', () => {
    p.showMoons(list.hidden);
    if (p === unfolded) unfolded = null; // from now on it is the visitor's choice
  });
  p.navBtn.replaceWith(row);
  row.append(p.navBtn, more);
  nav.append(list);
  p.moons.forEach((m) => add(m, list));
}

function orbitSource(b) {
  return b.kind === 'moon' && b.id !== 'moon'
    ? 'Fitted to JPL Horizons positions, 1950–2060. Less exact outside those years.'
    : 'JPL Horizons positions, 1900–2100. Approximate elements outside those years.';
}

export function selectBody(b) {
  app.selected = b;
  for (const x of [...bodies, ...crafts]) x.navBtn?.classList.toggle('active', x === b);
  unfoldMoons(b);
  if (b.kind === 'craft') {
    craftCard(b);
    return;
  }
  if (b.rock !== undefined) {
    asteroidCard(b);
    return;
  }
  const i = b.info;
  const parentName = b.parentBody ? b.parentBody.name : null;
  const liveRows =
    b.kind === 'star'
      ? `<div class="live-row"><span>Distance from Earth</span><span id="lv-earth">—</span></div><div class="live-row"><span>Light travel to Earth</span><span id="lv-light">—</span></div><div class="live-row"><span>Sunspot groups</span><span id="lv-spots">—</span></div><div class="live-row"><span>Strongest flare in 24 hours</span><span id="lv-flare">—</span></div><div class="live-row"><span>Magnetic field</span><span id="lv-field">—</span></div>`
      : b.kind === 'moon'
        ? `<div class="live-row"><span>Distance from ${parentName}</span><span id="lv-parent">—</span></div><div class="live-row"><span>Orbital speed</span><span id="lv-speed">—</span></div><div class="live-row"><span>Distance from ${b.id === 'moon' ? 'Sun' : 'Earth'}</span><span id="lv-earth">—</span></div>`
        : `<div class="live-row"><span>Distance from Sun</span><span id="lv-sun">—</span></div><div class="live-row"><span>Orbital speed</span><span id="lv-speed">—</span></div>${b.id === 'earth' ? '<div class="live-row"><span>Clouds photographed</span><span id="lv-clouds">—</span></div>' : '<div class="live-row"><span>Distance from Earth</span><span id="lv-earth">—</span></div><div class="live-row"><span>Light travel to Earth</span><span id="lv-light">—</span></div>'}`;
  $('info-content').innerHTML = `
    <div class="info-head">
      <div class="info-swatch" style="background:${swatchCSS(b)}"></div>
      <div><div class="info-name">${b.name}</div><div class="info-type">${b.type}</div></div>
    </div>
    <div class="info-desc">${i.desc}</div>
    <div class="live lead">${liveRows}</div>
    ${b.id === 'saturn' ? `<div class="section-title">Dive into the rings</div><div class="info-actions wrap">${DIVES.map((d) => `<button class="text-btn" data-dive="${d.id}">${d.name}</button>`).join('')}</div>` : ''}
    ${b.kind === 'star' ? '<div class="info-actions wrap"><button class="text-btn" id="info-eyes">Show it as eyes would see it</button></div>' : ''}
    <div id="info-places"></div>
    <div class="section-title">Key facts</div>
    <div class="stats">
      ${fact('Mass', i.mass)}
      ${fact('Diameter', i.diameter)}
      ${fact('Surface gravity', i.gravity)}
      ${fact(b.kind === 'moon' ? 'Mean distance' : b.kind === 'star' ? 'Location' : 'Mean distance from Sun', i.distance.replace('illion km', 'illion\u00a0km'))}
      ${fact(b.kind === 'star' ? 'Galactic orbit' : 'Orbital period', i.period)}
      ${fact('Rotation period', i.day)}
      ${fact('Surface temperature', i.temp)}
      ${fact(b.kind === 'star' ? 'Family' : 'Moons', i.moons)}
      ${fact('Axial tilt', i.tilt)}
      ${fact('Eccentricity', i.ecc)}
      ${fact('Inclination', i.inc)}
    </div>
    ${folded('Did you know?', `<ul class="facts">${i.facts.map((f) => `<li>${f}</li>`).join('')}</ul>`)}
    ${folded(
      `Data sources${SURFACES[b.id][0] ? '' : '<span class="badge painted">Painted surface</span>'}`,
      `<div class="source"><span class="badge ${SURFACES[b.id][0] ? 'real' : 'painted'}">${SURFACES[b.id][0] ? 'Real map' : 'Painted'}</span>${SURFACES[b.id][1]}${SHARPER_MAPS[b.id] ? ` Up close, sharper pieces load from ${SHARPER_MAPS[b.id].from}.` : ''}</div>
    ${b.kind === 'star' ? '' : `<div class="source"><span class="badge real">Orbit</span>${orbitSource(b)}</div>`}
    ${soundSources(b.id)}`,
    )}
    <div class="info-actions">
      <button class="text-btn" id="info-release">Stop following</button>
      ${b.parentBody ? `<button class="text-btn" id="info-parent">Go to ${parentName}</button>` : ''}
    </div>`;
  $('info').classList.add('open');
  toTop();
  $('info-release').addEventListener('click', releaseCamera);
  for (const x of $('info-content').querySelectorAll('[data-dive]'))
    x.addEventListener('click', () => enterDive(x.dataset.dive));
  if (b.kind === 'star')
    $('info-eyes').addEventListener('click', () => {
      state.show.eyes = !state.show.eyes;
      updateLive(true);
    });
  if (b.parentBody) $('info-parent').addEventListener('click', () => focusOn(b.parentBody));
  updateLive(true);
  listPlaces(b);
}
export function releaseCamera() {
  endEvent();
  app.focus = null;
  app.lastRef = null;
  controls.enablePan = true;
}

// Speed (km/s) from two positions ±h days apart.
function orbitalSpeed(at, h) {
  const d = toTDB(state.days),
    p = at(d - h),
    q = at(d + h);
  return Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) / (2 * h * 86400);
}
function cloudsInWords() {
  if (!state.show.clouds) return 'switched off';
  const { day, standsIn, loading } = cloudsNow(),
    d = new Date(J2000_MS + day * DAY_MS);
  return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}${loading ? ' · loading' : standsIn ? ', standing in' : ''}`;
}
// The largest group is compared with the disk of the Earth, 42 millionths of the visible half of the Sun.
function spotsInWords(groups) {
  if (groups === undefined) return '—';
  if (!groups) return 'no record';
  if (!groups.length) return 'none recorded';
  const size = groups[0].area / 42;
  return `${groups.length} · largest ${size < 1.5 ? 'about 1 Earth disk' : `${Math.round(size)} Earth disks`}`;
}
function flareInWords(f) {
  if (f === undefined) return '—';
  if (!f) return f === null ? 'no record' : 'none strong';
  const at = new Date(J2000_MS + f.peak * DAY_MS).toISOString().slice(11, 16);
  return `${className(f.watts)}, peak ${at} UTC${lightOf(f, state.days) > 0.12 ? ' · now' : ''}`;
}
function fieldInWords(groups) {
  if (!magnet.from) return '—';
  if (magnet.from === true) return 'measured (NASA)';
  if (magnet.from === 'late') return 'newest map (NASA)';
  return groups ? 'worked out from the spots' : 'typical quiet Sun';
}
let liveTimer = 0;
export function updateLive(force) {
  const now = performance.now();
  if (!force && now - liveTimer < 200) return;
  liveTimer = now;
  if (!app.selected) return;
  const b = app.selected,
    earth = byId.earth;
  const set = (id, txt) => {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
  };
  if (b.kind === 'craft') {
    updateCraftLive(b, set);
    return;
  }
  if (b.rock !== undefined) {
    updateAsteroidLive(b, set);
    return;
  }
  const dEarthKm = b.trueAU.distanceTo(earth.trueAU) * AU_KM;
  if (b.kind === 'star') {
    set('lv-earth', `${(dEarthKm / AU_KM).toFixed(5)} AU · ${fmtKm(dEarthKm)}`);
    set('lv-light', fmtLight(dEarthKm / C_KM_S));
    const groups = sunspotsNow(state.days);
    set('lv-spots', spotsInWords(groups));
    set('lv-flare', flareInWords(flareOf(state.days)));
    set('lv-field', fieldInWords(groups));
    $('info-eyes').textContent = state.show.eyes ? 'Show it as telescopes do' : 'Show it as eyes would see it';
  } else if (b.kind === 'moon') {
    set('lv-parent', fmtKm(b.distKm));
    const v = orbitalSpeed((t) => moonVector(b.id, t), b.P * 1e-4);
    set('lv-speed', v.toFixed(3) + ' km/s');
    if (b.id === 'moon') {
      const r = b.trueAU.length();
      set('lv-earth', `${r.toFixed(5)} AU`);
    } else set('lv-earth', `${(dEarthKm / AU_KM).toFixed(4)} AU · ${fmtLight(dEarthKm / C_KM_S)} light`);
  } else {
    const rKm = b.trueAU.length() * AU_KM;
    set('lv-sun', `${(rKm / AU_KM).toFixed(4)} AU · ${fmtKm(rKm)}`);
    const v = orbitalSpeed((t) => {
      const h = heliocentric(b.id, b.el, t);
      return [h.x * AU_KM, h.y * AU_KM, h.z * AU_KM];
    }, 0.05);
    set('lv-speed', v.toFixed(2) + ' km/s');
    if (b.id === 'earth') set('lv-clouds', cloudsInWords());
    set('lv-earth', `${(dEarthKm / AU_KM).toFixed(4)} AU · ${fmtKm(dEarthKm)}`);
    set('lv-light', fmtLight(dEarthKm / C_KM_S));
  }
}
let clockTimer = 0;
export function updateClock(force) {
  const now = performance.now();
  if (!force && now - clockTimer < 50) return;
  clockTimer = now;
  const dt = new Date(inSky() ? wallClock(state.days) : J2000_MS + state.days * DAY_MS);
  if (isNaN(dt.getTime())) return;
  const y = dt.getUTCFullYear();
  const yStr = y < 0 ? `${-y + 1} BCE` : String(y);
  $('date').textContent = `${DOW[dt.getUTCDay()]}, ${dt.getUTCDate()} ${MON[dt.getUTCMonth()]} ${yStr}`;
  const pad = (n) => String(n).padStart(2, '0');
  $('time').textContent =
    `${pad(dt.getUTCHours())}:${pad(dt.getUTCMinutes())}:${pad(dt.getUTCSeconds())} ${inSky() ? 'local time' : 'UTC'}`;
  $('jd').textContent = (state.days + 2451545).toFixed(3);
}

export function setPlaying(p) {
  state.playing = p;
  $('btn-play').classList.toggle('on', p);
  $('ic-play').style.display = p ? 'none' : '';
  $('ic-pause').style.display = p ? '' : 'none';
}
export function setReverse(r) {
  state.dir = r ? -1 : 1;
  $('btn-reverse').classList.toggle('on', r);
  $('btn-reverse').setAttribute('aria-pressed', r);
  document.body.classList.toggle('backwards', r);
}
export function setSpeed(i) {
  state.speedIdx = clamp(i, 0, SPEEDS.length - 1);
  $('speed').value = state.speedIdx;
  $('speed-val').textContent = SPEEDS[state.speedIdx].label;
}
export function setDateInput() {
  const dt = new Date(inSky() ? wallClock(state.days) : J2000_MS + state.days * DAY_MS);
  if (!isNaN(dt.getTime()) && dt.getUTCFullYear() > 0 && dt.getUTCFullYear() < 10000)
    $('date-input').value = dt.toISOString().slice(0, 10);
}

export function wireUI() {
  $('btn-play').addEventListener('click', () => setPlaying(!state.playing));
  $('btn-reverse').addEventListener('click', () => setReverse(state.dir > 0));
  $('speed').addEventListener('input', (e) => setSpeed(+e.target.value));
  $('btn-now').addEventListener('click', () => {
    state.days = (Date.now() - J2000_MS) / DAY_MS;
    setDateInput();
  });
  $('date-input').addEventListener('change', (e) => {
    const v = e.target.value;
    if (!v) return;
    const ms = Date.parse(v + 'T00:00:00Z');
    if (!isNaN(ms)) state.days = inSky() ? fromWall(ms + (wallClock(state.days) % DAY_MS)) : (ms - J2000_MS) / DAY_MS; // from the ground, keep the time of day
  });
  $('btn-overview').addEventListener('click', overview);
  $('btn-hide-ui').addEventListener('click', () => setUIHidden(true));
  $('ui-show').addEventListener('click', () => setUIHidden(false));
  $('info-close').addEventListener('click', () => {
    $('info').classList.remove('open');
    if (!app.activeEvent) app.selected = null;
    for (const x of [...bodies, ...crafts]) x.navBtn?.classList.remove('active');
  });
  $('scale-comp').addEventListener('click', () => setScaleMode(false));
  $('scale-true').addEventListener('click', () => setScaleMode(true));
  const tg = (id, key) =>
    $(id).addEventListener('change', (e) => {
      state.show[key] = e.target.checked;
    });
  tg('tg-orbits', 'orbits');
  tg('tg-labels', 'labels');
  tg('tg-places', 'places');
  tg('tg-axes', 'axes');
  tg('tg-belt', 'belt');
  tg('tg-kuiper', 'kuiper');
  tg('tg-sky', 'sky');
  tg('tg-clouds', 'clouds');
  tg('tg-craft', 'craft');
  tg('tg-detail', 'detail');
  for (const x of $('list-highlights').querySelectorAll('[data-stand], [data-dive]'))
    x.addEventListener('click', () => (x.dataset.dive ? enterDive(x.dataset.dive) : enterStand(x.dataset.stand)));
  $('list-highlights').addEventListener('click', (e) => e.target.closest('button') && choiceMade());
  for (const t of TABS) $('tab-' + t).addEventListener('click', () => showTab(t));
  $('scope-exit').addEventListener('click', () => (diving() ? surface() : overview()));
  wireSky();
  wireStand();
  wireDive();
  wireDiveCard();
  wireSheet();
  renderer.domElement.addEventListener(
    'wheel',
    (e) => {
      if (app.scope) {
        e.preventDefault();
        zoomScope(Math.exp(e.deltaY * 0.0012));
      }
    },
    { passive: false },
  );
  const sync = (id, key) => {
    $(id).checked = state.show[key];
  };
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' && e.target.type !== 'checkbox' && e.target.type !== 'range') return;
    const k = e.key;
    if (k === ' ') {
      // Reached with the Tab key, a button or switch keeps Space for itself. After a mouse click it pauses.
      if (
        e.target.matches(
          'button:focus-visible, a:focus-visible, summary:focus-visible, input[type=checkbox]:focus-visible',
        )
      )
        return;
      e.preventDefault();
      setPlaying(!state.playing);
    } else if (k === 'r' || k === 'R') setReverse(state.dir > 0);
    else if (k === '[' || k === ',') setSpeed(state.speedIdx - 1);
    else if (k === ']' || k === '.') setSpeed(state.speedIdx + 1);
    else if (k === 'Escape') closeDrawers() || (diving() ? surface() : overview());
    else if (k === 'l' || k === 'L') {
      state.show.labels = !state.show.labels;
      sync('tg-labels', 'labels');
    } else if (k === 'n' || k === 'N') {
      state.show.places = !state.show.places;
      sync('tg-places', 'places');
    } else if (k === 'o' || k === 'O') {
      state.show.orbits = !state.show.orbits;
      sync('tg-orbits', 'orbits');
    } else if (k === 't' || k === 'T') setScaleMode(state.scaleTo !== 1);
    else if (k === 'm' || k === 'M') toggleSound('music');
    else if (k === 's' || k === 'S') openSky();
    else if (k === 'j' || k === 'J') openJourney();
    else if (k === 'e' || k === 'E') {
      showTab('events');
      if (compact()) openDrawer('bodies');
    } else if (k === 'h' || k === 'H') setUIHidden(!document.body.classList.contains('ui-hidden'));
    else if (k === '?') {
      if (compact()) openDrawer('view');
      else toggleDrawer('help');
    } else if (/^[0-9]$/.test(k)) {
      const b = bodies.find((x) => x.key === k);
      if (b) focusOn(b);
    }
  });
}

// Hide every panel for an unobstructed view; labels and orbits keep their View-panel settings.
let hintTimer = 0;
function setUIHidden(hidden) {
  document.body.classList.toggle('ui-hidden', hidden);
  if (hidden && document.activeElement && document.activeElement.closest('.panel')) document.activeElement.blur();
  const hint = $('ui-hint');
  clearTimeout(hintTimer);
  hint.classList.toggle('show', hidden);
  if (hidden) hintTimer = setTimeout(() => hint.classList.remove('show'), 2600);
}

function onResize() {
  const w = window.innerWidth,
    h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloom.resolution.set(w, h);
  labelRenderer.setSize(w, h);
  layoutSheet();
}
window.addEventListener('resize', onResize);
