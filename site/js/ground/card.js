import { MAG_NAKED, VIS_SUN, lunarEclipse, moonPhase, nextAge, nightAt, skyAt, solarEclipse } from '../astro/ground.js';
import { DAY_MS, J2000_MS } from '../core/constants.js';
import { $ } from '../core/format.js';
import { compact, touch } from '../core/layout.js';
import { app, byId, state } from '../core/state.js';
import { clockAt, dateAt, fromWall, wallClock, whereIn } from './local-time.js';
import { findPlaces, loadPlaces, placeAt } from './places.js';
import { inSky, mySky, rememberSky } from './state.js';
import { enterSky, faceSomething, lookAtBody, openSky } from './view.js';
import { endEvent, toast } from '../ui/events.js';
import { setDateInput, setSpeed, updateClock } from '../ui/panels.js';
import { expandSheet, sheetMode, tuckSheet } from '../ui/sheet.js';
import { updateSystem } from '../view/update.js';

// ---------- The card ----------
const bar = () =>
  `<div class="find"><input type="text" id="sky-q" placeholder="City, or latitude, longitude" autocomplete="off" spellcheck="false" aria-label="Find your place"><button class="text-btn" id="sky-gps">Use my location</button></div><div id="sky-hits" role="listbox"></div><div class="source" id="sky-msg"></div>`;
export function skyWelcome() {
  endEvent();
  app.selected = null;
  $('info-content').innerHTML =
    `<div class="info-head"><div><div class="info-name">The sky from your city</div><div class="info-type">Stand on the ground and look up</div></div></div>
    <div class="info-desc">Pick a place to see its sky right now: the Sun and Moon, the planets, 9,000 real stars, and what is coming up tonight.</div>${bar()}
    <div class="source">Your place is remembered only in this browser. It is never sent anywhere.</div>`;
  $('info').classList.add('open');
  wireFinder();
}
function wireFinder() {
  const q = $('sky-q'),
    hits = $('sky-hits');
  let list = [];
  const go = (p) => {
    mySky.place = p;
    rememberSky();
    q.blur();
    enterSky(mySky.waiting || { days: inSky() ? null : (Date.now() - J2000_MS) / DAY_MS });
    mySky.waiting = null;
  };
  loadPlaces();
  let asked = 0;
  q.addEventListener('input', async () => {
    const turn = ++asked,
      found = await findPlaces(q.value);
    if (turn !== asked) return; // a newer search is already running
    list = found;
    hits.textContent = '';
    for (const p of list) {
      const b = document.createElement('button');
      b.className = 'body-btn';
      b.setAttribute('role', 'option');
      const s = document.createElement('span'),
        m = document.createElement('small');
      s.className = 'two';
      s.textContent = p.name;
      m.textContent = p.sub;
      s.appendChild(m);
      b.appendChild(s);
      b.addEventListener('click', () => go(p));
      hits.appendChild(b);
    }
    $('sky-msg').textContent =
      !list.length && q.value.trim().length > 2
        ? 'No town of that name with 15,000 people or more. Try a bigger one nearby, or type latitude, longitude.'
        : '';
  });
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && list[0]) go(list[0]);
  });
  $('sky-gps').addEventListener('click', () => {
    const no = () => {
      $('sky-msg').textContent = 'The browser did not share a location. Search for your city instead.';
    };
    if (!navigator.geolocation) {
      no();
      return;
    }
    $('sky-msg').textContent = 'Asking the browser\u2026';
    navigator.geolocation.getCurrentPosition(
      async (p) => go(await placeAt(+p.coords.latitude.toFixed(2), +p.coords.longitude.toFixed(2))),
      no,
      { timeout: 12000, maximumAge: 600000 },
    );
  });
  if (!touch()) q.focus(); // a finger would bring up the keyboard over the scene
}
// The night the card describes: tonight, or the one still going on before sunrise.
export function currentNoon() {
  const w = new Date(wallClock(state.days)),
    noon = Date.UTC(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate(), 12),
    early = w.getUTCHours() < 12 && skyAt('sun', mySky.place, state.days).alt < -0.8;
  return fromWall(noon - (early ? DAY_MS : 0));
}
function planetLine(p) {
  if (!p.seen) return p.mag > 3.2 ? 'Too faint now' : 'Not visible tonight';
  const w = whereIn(p.at),
    until = p.late ? 'dawn' : clockAt(Math.min(p.setsIn || p.to, p.to + 0.02));
  if (p.early && p.late) return `All night \u00b7 best ${clockAt(p.best)}, ${w}`;
  if (p.early) return `From dusk to ${until} \u00b7 best ${clockAt(p.best)}, ${w}`;
  return `${clockAt(p.from)} to ${until} \u00b7 best ${clockAt(p.best)}, ${w}`;
}
export function skyCard(change = false) {
  const p = mySky.place;
  mySky.night = null;
  $('info').classList.add('open');
  $('info-content').innerHTML =
    `<div class="info-head"><div><div class="info-name" id="sky-name"></div><div class="info-type" id="sky-sub"></div></div></div>
    <div id="sky-place">${change ? bar() : '<div class="info-actions wrap"><button class="text-btn" id="sky-change">Change place</button><button class="text-btn" id="sky-dusk">Go to nightfall</button></div>'}</div>
    <div id="sky-night"></div><div id="sky-ecl"></div>
    <div class="section-title">Data sources</div>
    <div class="source">Positions: JPL. Stars: Hipparcos (XHIP). Places: <a href="https://www.geonames.org" target="_blank" rel="noopener">GeoNames</a> (CC BY 4.0). Star list and constellation figures: d3-celestial by Olaf Frohn.</div>`;
  $('sky-name').textContent = p.name;
  $('sky-sub').textContent = p.sub;
  if (change) wireFinder();
  else {
    $('sky-change').addEventListener('click', () => skyCard(true));
    $('sky-dusk').addEventListener('click', () => {
      const n = mySky.night;
      if (!n) return;
      const t = n.dusk ?? (n.sunset !== undefined && n.sunrise !== undefined ? (n.sunset + n.sunrise) / 2 : undefined);
      if (t === undefined) {
        toast(n.low > -0.8 ? 'The Sun does not set here tonight' : 'It is dark all day here');
        return;
      }
      jumpSky(t);
      faceSomething();
      mySky.track = null;
    });
  }
  refreshSkyCard(true);
}
function jumpSky(t) {
  state.days = t;
  setSpeed(Math.min(state.speedIdx, 1));
  setDateInput();
  updateSystem(state.days);
  updateClock(true);
  refreshSkyCard(true);
}
let skyCardAt = 0;
export function refreshSkyCard(force) {
  const now = performance.now(),
    box = $('sky-night');
  if (!box || (!force && now - skyCardAt < 500)) return;
  skyCardAt = now;
  const noon = currentNoon();
  if (!mySky.night || Math.abs(noon - mySky.night.noon) > 0.01) {
    const n = (mySky.night = nightAt(mySky.place, noon)),
      ph = moonPhase(n.sunset ?? noon + 0.5),
      row = (k, v) => `<div class="live-row"><span>${k}</span><span>${v}</span></div>`;
    const dark = row(
      'Fully dark',
      n.dusk === undefined ? (n.low > -18 ? 'Not tonight' : '\u2014') : `${clockAt(n.dusk)} to ${clockAt(n.dawn)}`,
    );
    const sunRows =
      n.sunset === undefined && n.sunrise === undefined
        ? row('Sun', n.low > -0.8 ? 'Up all day and night' : 'Below the horizon all day') + dark
        : row('Sunset', clockAt(n.sunset)) + dark + row('Sunrise', clockAt(n.sunrise));
    const moonRow =
      [
        ['Rises', n.moonrise],
        ['Sets', n.moonset],
      ]
        .filter((x) => x[1] !== undefined)
        .sort((a, b) => a[1] - b[1])
        .map((x) => `${x[0].toLowerCase()} ${clockAt(x[1])}`)
        .join(', ') || (n.moonUp ? 'up all night' : 'below the horizon');
    box.innerHTML = `<div class="section-title">Night of ${dateAt(n.noon, false)} to ${dateAt(n.noon + 1)}</div><div class="live">${sunRows}</div>
      <div class="section-title">Moon and planets</div><div class="sky-list">
      <button class="body-btn" data-go="moon"><span class="dot" style="background:${byId.moon.color}"></span><span class="two">Moon<small>${ph.name}, ${Math.round(ph.lit * 100)}% lit \u00b7 ${moonRow}</small></span></button>
      ${MAG_NAKED.map((id) => `<button class="body-btn${n.planets[id].seen ? '' : ' dim'}" data-go="${id}"><span class="dot" style="background:${byId[id].color}"></span><span class="two">${byId[id].name}<small>${planetLine(n.planets[id])}</small></span></button>`).join('')}</div>`;
    box.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => goSee(b.dataset.go)));
  }
  const E = mySky.eclipses;
  if (!E || state.days < E.from - 0.01 || (E.done && E.list[0] && state.days > E.list[0].end + 0.05)) findEclipses();
}
// Turn to a body; if it is down or lost in daylight, move the clock to when it is best placed tonight.
export function goSee(id) {
  const p = skyAt(id, mySky.place, state.days),
    n = mySky.night,
    q = n.planets[id];
  const fine = p.alt > 0 && (!mySky.daylight || id === 'moon' || mySky.sunAlt < VIS_SUN[id]);
  if (!fine) {
    let t = q ? q.best : undefined;
    if (!q) {
      t = n.moonrise !== undefined ? n.moonrise + 1.5 / 24 : n.noon + 0.5;
      if (skyAt('moon', mySky.place, t).alt < 3) t = n.moonset !== undefined ? n.moonset - 1.5 / 24 : t;
    }
    if (t === undefined && p.alt <= 0) {
      toast(`${byId[id].name} cannot be seen from here tonight`);
      return;
    }
    if (t !== undefined) {
      jumpSky(t);
      toast(
        `Time moved to ${clockAt(t)} on ${dateAt(t, false)}, a good moment to see ${id === 'moon' ? 'the Moon' : byId[id].name}`,
      );
    }
  }
  lookAtBody(id);
  tuckSheet();
}
// The next four eclipses from here, worked out a little at a time so the picture never stutters.
let eclRun = 0;
function findEclipses() {
  const run = ++eclRun,
    E = (mySky.eclipses = { from: state.days, list: [], done: false }),
    place = mySky.place,
    end = Math.min(state.days + 365.25 * 30, 36890);
  let tn = nextAge(state.days - 0.2, 0),
    tf = nextAge(state.days - 0.2, 180);
  if ($('sky-ecl'))
    $('sky-ecl').innerHTML =
      '<div class="section-title">Next eclipses from here</div><div class="source">Working them out\u2026</div>';
  const step = () => {
    if (run !== eclRun || !inSky()) return;
    const t0 = performance.now();
    while (performance.now() - t0 < 6) {
      if (E.list.length >= 4 || Math.min(tn, tf) > end) {
        E.done = true;
        showEclipses();
        return;
      }
      let e;
      if (tn < tf) {
        e = solarEclipse(place, tn);
        tn = nextAge(tn + 20, 0);
      } else {
        e = lunarEclipse(place, tf);
        tf = nextAge(tf + 20, 180);
      }
      if (e && e.end > state.days) E.list.push(e);
    }
    setTimeout(step, 12);
  };
  setTimeout(step, 60);
}
function eclipseText(e) {
  if (e.kind === 'sun') {
    const m = Math.floor(e.length / 60),
      s = Math.round(e.length % 60);
    return e.type === 'Partial'
      ? `${Math.min(99, Math.round(e.cover * 100)) || 1}% of the Sun covered at ${clockAt(e.max)}`
      : `${e.type === 'Total' ? 'Total' : 'Ring of fire'} for ${m ? m + ' min ' : ''}${s} s around ${clockAt(e.max)}`;
  }
  return `${clockAt(e.start)} to ${clockAt(e.end)}${e.all ? '' : ', part of it below the horizon'}`;
}
function showEclipses() {
  const box = $('sky-ecl'),
    L = mySky.eclipses.list;
  if (!box) return;
  box.innerHTML = `<div class="section-title">Next eclipses from here</div><div class="sky-list">${L.map((e, i) => `<button class="body-btn" data-e="${i}"><span class="dot" style="background:${e.kind === 'sun' ? app.sun.color : byId.moon.color}"></span><span class="two">${dateAt(e.max)} \u00b7 ${e.type} ${e.kind === 'sun' ? 'solar' : 'lunar'}<small>${eclipseText(e)}</small></span></button>`).join('') || '<div class="source">None in the years this page covers.</div>'}</div>`;
  box.querySelectorAll('[data-e]').forEach((b) =>
    b.addEventListener('click', () => {
      const e = L[b.dataset.e];
      jumpSky(e.max);
      lookAtBody(e.kind);
      app.scope.fov = 2.4;
      tuckSheet();
    }),
  );
}

// ---------- Controls ----------
const LIGHTS = [
  [0.12, 'Dark site'],
  [0.35, 'Countryside'],
  [0.6, 'Suburb'],
  [0.85, 'City'],
  [2, 'City center'],
];
export function wireSky() {
  $('btn-sky').addEventListener('click', openSky);
  $('sky-tonight').addEventListener('click', () => {
    const open = $('info').classList.contains('open');
    if (open && (!compact() || sheetMode() === 'full')) $('info').classList.remove('open');
    else {
      if (!open) skyCard();
      setTimeout(expandSheet, 0); // once the sheet knows its new content
    }
  });
  const tick = (id, key) => {
    $(id).checked = mySky[key];
    $(id).addEventListener('change', (e) => {
      mySky[key] = e.target.checked;
      rememberSky();
    });
  };
  tick('tg-daylight', 'daylight');
  tick('tg-lines', 'lines');
  tick('tg-names', 'names');
  const say = () => {
    $('lights-val').textContent = LIGHTS.find((l) => mySky.lights < l[0])[1];
  };
  $('lights').value = mySky.lights;
  say();
  $('lights').addEventListener('input', (e) => {
    mySky.lights = +e.target.value;
    say();
    rememberSky();
  });
}
