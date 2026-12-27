import * as THREE from 'three';
import { enterStand } from '../stand/view.js';
import { bodyKm, craftKm, legAt, legPosition, toTDB } from '../astro/orbits.js';
import { AU_KM, C_KM_S, DAY_MS, J2000_MS, DEG, clamp } from '../core/constants.js';
import { $, MON, fmtKm, fmtLight } from '../core/format.js';
import { SPEEDS, app, bodies, byId, state } from '../core/state.js';
import { EVENTS } from '../data/events.js';
import { camera, controls } from '../render/renderer.js';
import { viewDistance } from '../scene/comet.js';
import { crafts, forgetWait, utcDays, vlen, vsub, whenLoaded } from '../scene/spacecraft.js';
import {
  releaseCamera,
  setDateInput,
  setPlaying,
  setReverse,
  setSpeed,
  swatchCSS,
  updateClock,
  updateLive,
} from './panels.js';
import { soundSources } from './sound.js';
import { endJourney } from '../deep/journey.js';
import { choiceMade, toTop } from './sheet.js';
import { focusOn, leaveGround, overview, refLength, setScaleMode } from '../view/camera.js';
import { jumpToCraft, notLoaded, rideDirection } from '../view/ride.js';
import { enterScope, leaveScope } from '../view/telescope.js';
import { displayRadius, updateSystem } from '../view/update.js';

export function setScaleNow(s) {
  if (state.scaleTo !== s) setScaleMode(s === 1);
  state.scaleT = state.scaleFrom = state.scaleTo = s;
  state.scaleAnimStart = -1;
  app.lastRef = null;
}
// Leaving an event puts the scale and speed back the way they were.
export function endEvent() {
  forgetWait();
  leaveScope();
  endJourney();
  if (!app.activeEvent) return;
  app.activeEvent = null;
  app.selected = null;
  $('info').classList.remove('open');
  for (const e of EVENTS) e.btn?.classList.remove('active');
  if (app.saved) {
    const s = app.saved;
    app.saved = null;
    setSpeed(s.speed);
    if (app.eventStopped) setPlaying(s.playing);
    if (s.scale !== null) setScaleMode(s.scale === 1);
  }
}
let fadeTimer = 0,
  onDrop = null;
// `dropped`: called instead when something else goes through black first.
export function throughBlack(fn, dropped) {
  const f = $('fade');
  f.classList.add('on');
  clearTimeout(fadeTimer);
  onDrop?.();
  onDrop = dropped;
  fadeTimer = setTimeout(() => {
    onDrop = null;
    fn();
    fadeTimer = setTimeout(() => f.classList.remove('on'), 120);
  }, 280);
}
export const eventCrafts = (e) => [e.ride, e.select, e.focus, e.scope?.from, e.scope?.to].filter(Boolean);
// What an event or the sky puts back in the end.
export function settings() {
  leaveGround();
  const before = endJourney(); // always, or its panel would stay
  return app.saved || before || { scale: state.scaleTo, speed: state.speedIdx, playing: state.playing };
}
export function playEvent(e, then) {
  whenLoaded(eventCrafts(e), () => startEvent(e, then), notLoaded);
}
function startEvent(e, then) {
  throughBlack(() => {
    const keep = settings();
    leaveScope();
    app.saved = null;
    app.activeEvent = e;
    app.eventStopped = false;
    app.camAnim = null;
    controls.enabled = true;
    setScaleNow(e.scale ?? 1);
    app.saved = keep;
    state.days = utcDays(e.start);
    setReverse(false);
    setSpeed(e.speed);
    setPlaying(true);
    setDateInput();
    updateClock(true);
    if (!e.scope) {
      app.focus = byId[e.ride || e.focus];
      app.selected = byId[e.select] || app.focus;
    }
    updateSystem(state.days);
    if (e.scope) enterScope(e.scope);
    else {
      const b = app.focus;
      controls.enablePan = false;
      const dir =
        b.kind === 'craft'
          ? rideDirection(b)
          : e.over
            ? above(b, e.over)
            : e.view === 'sun'
              ? app.sun.pos
                  .clone()
                  .sub(b.pos)
                  .normalize()
                  .add(new THREE.Vector3(0, 0.1, 0))
              : new THREE.Vector3(...e.view);
      cutTo(
        b,
        dir,
        e.ride && e.dist
          ? e.dist
          : b.kind === 'craft'
            ? viewDistance(b)
            : e.scale === 0
              ? e.dist
              : displayRadius(b) * e.dist,
      );
    }
    showEventCard(e);
    then?.();
  });
}
// Direction from the center of a world to a place on it.
function above(b, [lat, lon]) {
  const c = Math.cos(lat * DEG);
  b.mesh.updateWorldMatrix(true, false);
  return b.mesh
    .localToWorld(new THREE.Vector3(c * Math.cos(lon * DEG), Math.sin(lat * DEG), -c * Math.sin(lon * DEG)))
    .sub(b.pos)
    .normalize();
}
export function cutTo(b, dir, dist) {
  app.camAnim = null;
  controls.enabled = true;
  app.lastWide = 0;
  controls.target.copy(b.pos);
  camera.position.copy(b.pos).addScaledVector(dir.normalize(), dist);
  app.rideDir = null;
  app.lastRef = refLength();
}

// ---------- Lists, card and small helpers ----------
export const fmtDate = (days) => {
  const t = new Date(J2000_MS + days * DAY_MS);
  return `${t.getUTCDate()} ${MON[t.getUTCMonth()]} ${t.getUTCFullYear()}`;
};
let toastTimer = 0;
// The years a comet's stored path covers, in words.
const year = (days) => Math.round(2000 + (days - 0.5) / 365.25);
export const pathYears = (c) => `JPL’s path for ${c.name} covers ${year(c.t0)} to ${year(c.t1)}`;
export function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 5200);
}
export function showTab(id) {
  for (const t of ['bodies', 'craft', 'events']) {
    $('tab-' + t).classList.toggle('on', t === id);
    $('tab-' + t).setAttribute('aria-selected', t === id);
    $('list-' + t).hidden = t !== id;
  }
  $('bodies').scrollTop = 0;
}
const eventDate = (e) => e.when + (utcDays(e.start) > (Date.now() - J2000_MS) / DAY_MS ? ' · still to come' : '');
export function buildEventLists() {
  const heading = (list, text) => {
    const h = document.createElement('div');
    h.className = 'nav-title';
    h.textContent = text;
    $(list).appendChild(h);
  };
  const fleet = crafts.filter((c) => !c.hidden),
    begun = (c) => +/\d{4}/.exec(c.type)[0];
  fleet.sort((a, b) => !!a.done - !!b.done || begun(a) - begun(b));
  for (const c of fleet) {
    if (c === fleet[0]) heading('list-craft', 'Flying now');
    else if (c === fleet.find((x) => x.done)) heading('list-craft', 'Journeys completed');
    const b = document.createElement('button');
    b.className = 'body-btn';
    b.innerHTML = `<span class="dot" style="background:${c.color};box-shadow:0 0 8px ${c.color}88"></span><span class="two">${c.name}<small>${c.type.split(' · ')[1]}</small></span>`;
    b.addEventListener('click', () => {
      focusOn(c);
      choiceMade();
    });
    c.navBtn = b;
    $('list-craft').appendChild(b);
  }
  for (const [g, title] of [
    ['Sky', 'In the sky'],
    ['Missions', 'Space missions'],
  ]) {
    heading('list-events', title);
    for (const e of EVENTS.filter((x) => x.group === g).sort((a, b) => utcDays(a.start) - utcDays(b.start))) {
      const b = document.createElement('button');
      b.className = 'body-btn';
      b.innerHTML = `<span class="two">${e.title}<small>${eventDate(e)}</small></span>`;
      b.addEventListener('click', () => {
        playEvent(e);
        choiceMade();
      });
      e.btn = b;
      $('list-events').appendChild(b);
    }
  }
}
function showEventCard(e) {
  for (const x of [...bodies, ...crafts]) x.navBtn?.classList.remove('active');
  for (const x of EVENTS) x.btn?.classList.toggle('active', x === e);
  const c = byId[e.ride || e.select],
    live = c ? craftRows(c) : '';
  $('info-content').innerHTML = `
    <div class="info-head"><div><div class="info-name">${e.title}</div><div class="info-type">${eventDate(e)}</div></div></div>
    <div class="info-desc">${e.text}</div>
    ${live ? `<div class="section-title">${c.name} · live</div><div class="live">${live}</div>` : ''}
    ${e.stand ? '<div class="info-actions"><button class="text-btn main" id="ev-stand">Land with them</button></div>' : ''}
    <div class="info-actions"><button class="text-btn" id="ev-replay">Replay</button><button class="text-btn" id="ev-leave">Leave event</button></div>
    ${e.scope ? '<div class="source" style="margin-top:12px"><span class="for-keys">Scroll</span><span class="for-touch">Pinch</span> to zoom. Sizes and distances are real here, so this is how big things look in the sky.</div>' : ''}`;
  $('info').classList.add('open');
  toTop();
  $('ev-stand')?.addEventListener('click', () => enterStand(e.stand));
  $('ev-replay').addEventListener('click', () => playEvent(e));
  $('ev-leave').addEventListener('click', () => {
    $('info').classList.remove('open');
    overview();
  });
  updateLive(true);
}
// How much of a path was flown, and how much is still a plan.
const planned = (c) => c.known && state.days > utcDays(c.known);
function pathNote(c) {
  if (c.station)
    return `Worked out from the orbital elements of ${fmtDate(c.elements)}, published by CelesTrak. Good to a few kilometers near that date and to some tens a few days later, so only ${fmtDate(c.t0)} to ${fmtDate(c.t1)} is shown.`;
  const out = [];
  if (c.known) {
    const day = fmtDate(utcDays(c.known));
    out.push(
      c.coasting
        ? `Nobody has heard from it since ${day}; from then on this is where gravity takes it.`
        : `Measured by tracking up to ${day}. After that it is the planned path, which can still change.`,
    );
  } else if (c.t1 > (Date.now() - J2000_MS) / DAY_MS) out.push('Future dates are JPL\u2019s prediction.');
  if (c.gap) out.push(`Left out: ${c.gap}, thousands of turns.`);
  return out.join(' ');
}
export const whyAbsent = (c) =>
  c.station
    ? 'The station\u2019s place is only known around today'
    : c.gap && toTDB(state.days) > c.t0 && toTDB(state.days) < c.t1
      ? `This page leaves out ${c.name}\u2019s lowest orbits`
      : `${c.name} was not flying on that date`;
function craftRows(c) {
  if (c.comet)
    return `<div class="live-row"><span>Distance from Sun</span><span id="lv-near">—</span></div>
    <div class="live-row"><span>Speed around Sun</span><span id="lv-speed">—</span></div>
    <div class="live-row"><span>Distance from Earth</span><span id="lv-earth">—</span></div>
    ${c.tail ? '<div class="live-row"><span>Gas tail, roughly</span><span id="lv-tail">—</span></div>' : ''}`;
  return `<div class="live-row"><span id="lk-near">Distance from Sun</span><span id="lv-near">—</span></div>
    <div class="live-row" id="lr-rel"><span id="lk-rel">Speed</span><span id="lv-rel">—</span></div>
    <div class="live-row"><span>Speed around Sun</span><span id="lv-speed">—</span></div>
    <div class="live-row"><span>Distance from Earth</span><span id="lv-earth">—</span></div>
    <div class="live-row"><span>Radio signal delay</span><span id="lv-light">—</span></div>`;
}
export function craftCard(c) {
  const moments = EVENTS.filter((x) => (x.ride || x.select || x.scope?.from) === c.id);
  const stat = ([k, v]) =>
    `<div class="stat${v.length > 22 ? ' wide' : ''}"><div class="k">${k}</div><div class="v">${v}</div></div>`;
  $('info-content').innerHTML = `
    <div class="info-head"><div class="info-swatch" style="background:${swatchCSS(c)}"></div><div><div class="info-name">${c.name}</div><div class="info-type">${c.type}</div></div></div>
    <div class="info-desc">${c.desc}</div>
    <div class="section-title lead-title" id="lv-title">Live · simulation time</div><div class="live lead">${craftRows(c)}</div>
    <div class="section-title">Key facts</div><div class="stats">${c.stats.map(stat).join('')}</div>
    ${moments.length || c.comet ? '<div class="section-title">Moments to watch</div>' : ''}
    <div class="info-actions wrap" id="craft-events">${c.comet ? '<button class="text-btn" id="craft-best">See it at its best</button>' : ''}</div>
    <div class="section-title">Data sources</div>
    <div class="source"><span class="badge real">Path</span>${c.station ? '' : `JPL Horizons, ${fmtDate(c.t0)} to ${fmtDate(c.t1)}. `}${pathNote(c)}</div>
    <div class="source"><span class="badge painted">Model</span>${c.tail ? 'The dust tail follows real physics: grains pushed back by sunlight. Tail brightness, the gas tail\u2019s length and the nucleus\u2019s bumps are estimates.' + (c.size ? '' : ' The size of the nucleus is a guess.') : 'A simplified shape, drawn far larger than life so you can see it.'}</div>
    ${soundSources(c.id)}
    <div class="section-title">Did you know?</div><ul class="facts">${c.facts.map((f) => `<li>${f}</li>`).join('')}</ul>
    <div class="info-actions"><button class="text-btn" id="info-release">Release camera</button></div>`;
  for (const e of moments) {
    const b = document.createElement('button');
    b.className = 'text-btn';
    b.textContent = e.title;
    b.addEventListener('click', () => playEvent(e));
    $('craft-events').appendChild(b);
  }
  $('info').classList.add('open');
  toTop();
  $('info-release').addEventListener('click', releaseCamera);
  if (c.comet) $('craft-best').addEventListener('click', () => jumpToCraft(c));
  updateLive(true);
}
const slowly = (v) => (v < 0.1 ? `${(v * 1000).toFixed(1)} m/s` : `${v.toFixed(2)} km/s`);
export function updateCraftLive(c, set) {
  if (!c.alive) {
    set('lv-title', 'Not shown on this date');
    for (const id of ['near', 'rel', 'speed', 'earth', 'light', 'tail']) set(`lv-${id}`, '\u2014');
    return;
  }
  const d = toTDB(state.days),
    near = c.near,
    r = vlen(c.rel),
    h = 30 / 86400,
    clampT = (t) => clamp(t, c.t0, c.t1);
  const speed = (at) => {
    const a = clampT(d - h),
      b = clampT(d + h),
      p = at(a),
      q = at(b);
    return vlen(vsub(q, p)) / ((b - a) * 86400);
  };
  set('lv-title', `${planned(c) ? (c.coasting ? 'Calculated path' : 'Planned path') : 'Live'} · simulation time`);
  set('lk-near', near ? `Height above ${near.name}` : 'Distance from Sun');
  set('lv-near', near ? fmtKm(Math.max(0, r - near.radius)) : `${(r / AU_KM).toFixed(2)} AU · ${fmtKm(r)}`);
  const row = document.getElementById('lr-rel');
  if (row) row.style.display = near ? '' : 'none';
  if (near) set('lk-rel', `Speed seen from ${near.name}`);
  if (near && c.leg && d - h >= c.leg.t0 && d + h <= c.leg.t1)
    set('lv-rel', slowly(speed((t) => legPosition(c.leg, t))));
  set('lv-speed', speed((t) => craftKm(c.id, t)).toFixed(2) + ' km/s');
  if (c.tail)
    set('lv-tail', c.tail.length > 0.004 ? fmtKm(Math.round((c.tail.length * AU_KM) / 1e6) * 1e6) : 'None, too cold');
  const e = vlen(vsub(c.km, bodyKm('earth', d)));
  set('lv-earth', fmtKm(e));
  set('lv-light', fmtLight(e / C_KM_S));
}
// Called every frame after time has moved: stop at the end of an event, or at the end of a spacecraft's data.
export function checkTimeline(before) {
  if (app.activeEvent && !app.eventStopped && state.playing && state.days >= utcDays(app.activeEvent.stop)) {
    state.days = Math.max(before, utcDays(app.activeEvent.stop));
    app.eventStopped = true;
    setPlaying(false);
  }
  const c =
    app.scope && byId[app.scope.from].kind === 'craft'
      ? byId[app.scope.from]
      : app.focus && app.focus.kind === 'craft'
        ? app.focus
        : null;
  if (!c || legAt(c.id, toTDB(state.days))) return;
  const ran = state.playing && Math.abs(state.days - before) <= SPEEDS[state.speedIdx].v * 0.11; // time ran out, rather than a date being picked
  if (ran && legAt(c.id, toTDB(before))) {
    state.days = before;
    setPlaying(false);
    toast(
      c.comet
        ? pathYears(c)
        : c.station
          ? whyAbsent(c)
          : state.days > c.t0 + 1 && state.days < c.t1 - 1
            ? whyAbsent(c)
            : state.dir < 0
              ? `This is where ${c.name}\u2019s flight begins`
              : `JPL\u2019s data for ${c.name} ends here, on ${fmtDate(before)}`,
    );
  } else {
    toast(
      c.comet ? pathYears(c) : c.gap || c.station ? whyAbsent(c) : `${c.name} was not flying on ${fmtDate(state.days)}`,
    );
    overview();
  }
}
