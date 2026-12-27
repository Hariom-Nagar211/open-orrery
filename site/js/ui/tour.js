/* =====================================================================
   THE TOUR: a minute and a half through the solar system
   It borrows the page's own flights, events and sky view, and puts everything back at the end.
   ===================================================================== */
import { $ } from '../core/format.js';
import { app, state } from '../core/state.js';
import { mySky } from '../ground/state.js';
import { openSky } from '../ground/view.js';
import { controls } from '../render/renderer.js';
import { crafts } from '../scene/spacecraft.js';
import { cutTo, endEvent, setScaleNow, throughBlack, toast } from './events.js';
import { selectBody, setPlaying, setReverse, setSpeed } from './panels.js';
import { cloudsLifted } from './places.js';
import { STOPS, prepareSky } from './tour-stops.js';
import { cardIs, focusCard, hideCard, showCard } from './visit-card.js';
import { leaveGround, overview, setScaleMode, startFlight } from '../view/camera.js';
import { updateSystem } from '../view/update.js';
import { moveClock, openView, showSystem, takeView } from '../view/snapshot.js';

const ICONS = {
  back: 'M15.4 5.4 14 4l-8 8 8 8 1.4-1.4L8.8 12z',
  next: 'M8.6 18.6 10 20l8-8-8-8-1.4 1.4 6.6 6.6z',
  pause: 'M6 5h4v14H6zm8 0h4v14h-4z',
  play: 'M8 5v14l11-7z',
  leave: 'M18.3 5.7 12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7 2.9 18.3 9.2 12 2.9 5.7l1.4-1.4 6.3 6.3 6.3-6.3z',
};
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const BLACK_MS = 600; // a cut through black takes about this long

let tour = null; // { at, clock, paused, before, card, … } while it runs
export const tourState = () => tour && { at: tour.at, stops: STOPS.length, paused: tour.paused, clock: tour.clock };

// ---------- Start and end ----------
export function startTour() {
  if (tour) return;
  remember();
  const opener = document.activeElement;
  tour = {
    at: -1,
    clock: 0,
    paused: false,
    turn: 0,
    blackUntil: 0,
    before: {
      view: takeView(),
      place: mySky.place,
      lights: mySky.lights,
      show: { ...state.show, clouds: state.show.clouds || cloudsLifted() },
      saved: app.saved && { ...app.saved },
      selected: $('info').classList.contains('open') ? app.selected : null,
      opener: opener?.closest('#visit') ? null : opener,
    },
  };
  leaveGround();
  document.body.classList.add('touring');
  for (const el of document.querySelectorAll('.panel')) el.inert = true;
  buildCard();
  prepareSky();
  show(0);
  tour.last = performance.now();
  requestAnimationFrame(step);
}
// then: what comes next, once everything is back.
export function endTour({ restore = true, then } = {}) {
  if (!tour) return;
  const { view, place, lights, show: shown, saved, selected, opener } = tour.before;
  tour = null;
  mySky.lights = lights;
  Object.assign(state.show, shown);
  controls.autoRotate = false;
  hideCard();
  document.body.classList.remove('touring');
  for (const el of document.querySelectorAll('.panel')) el.inert = false;
  if (!restore) {
    setSpeed(view.speed);
    setPlaying(view.playing);
    setReverse(view.dir < 0);
    app.saved = saved || { scale: view.scale, speed: view.speed, playing: view.playing };
    return;
  }
  opener?.focus?.({ preventScroll: true });
  const wasSky = view.where === 'sky';
  openView(view, {
    place: wasSky && place !== mySky.place ? place : null,
    then() {
      if (saved && app.activeEvent) app.saved = saved;
      if (!selected && !wasSky && !view.event && !view.stop && !view.dive) $('info').classList.remove('open');
      else if (view.where === 'system') selectBody(selected);
      then?.();
    },
  });
}

// ---------- One stop ----------
// Everything as usual, apart from what a stop wants otherwise. "Sharper maps" stays the visitor's own choice.
function switches(show = {}) {
  for (const key of ['orbits', 'labels', 'axes', 'belt', 'kuiper', 'sky', 'clouds', 'craft'])
    state.show[key] = show[key] ?? key !== 'axes';
  state.show.eyes = false;
  state.show.places = false; // the caption already names what matters
}
function show(at) {
  const s = STOPS[at],
    now = performance.now(),
    turn = ++tour.turn,
    still = () => tour?.turn === turn;
  Object.assign(tour, { at, clock: 0, laterAt: 0, warp: null, moving: false });
  controls.autoRotate = false;
  dots();
  const arrived = () => {
    if (!still()) return;
    $('info').classList.remove('open'); // its card would push the picture up on phones
    say(s.text());
    tour.moving = !calm.matches;
    tour.laterAt = s.later ? performance.now() + s.later[0] : 0;
  };
  if (s.cut) {
    switches(s.show);
    tour.blackUntil = now + BLACK_MS;
    s.cut(arrived, still);
    return;
  }
  const settle = () => {
    switches(s.show);
    setSpeed(s.speed);
    setReverse(false);
    setPlaying(true);
  };
  const target = ({ b }) => {
    app.focus = app.selected = b ?? null;
    controls.enablePan = !b;
  };
  // Fly there if there is a way: not out of an event or the sky, not to another scale or season.
  // The end of the flight is worked out for the moment of arrival. On the way there, time glides to it.
  const from = state.days,
    blocked =
      s.fresh || s.opening || calm.matches || now < tour.blackUntil || app.activeEvent || app.scope || state.scaleT > 0,
    to = blocked ? null : s.plan();
  updateSystem(from);
  if (!to || Math.abs(to.days - from) > 45) {
    tour.blackUntil = now + BLACK_MS;
    throughBlack(() => {
      endEvent();
      setScaleNow(0);
      settle();
      const place = s.plan();
      moveClock(place.days);
      if (place.b) {
        target(place);
        cutTo(place.b, place.dir, place.dist);
      } else if (s.opening && !calm.matches) {
        showSystem([-112, 14, 0.8]); // starts at the Sun and draws back until all the planets are in
        overview();
        app.camAnim.dur = 6500;
      } else showSystem();
      arrived();
    });
    return;
  }
  settle();
  target(to);
  if (to.b) startFlight(to.b, to.dir, to.dist);
  else overview();
  app.camAnim.dur = s.flight ?? 3200;
  if (Math.abs(to.days - from) > 1 / 1440) {
    setPlaying(false);
    tour.warp = { from, to: to.days, flight: app.camAnim };
  }
  arrived();
}
function step(now) {
  if (!tour) return;
  requestAnimationFrame(step);
  const dt = Math.min(1, (now - tour.last) / 1000);
  tour.last = now;
  const { warp } = tour,
    s = STOPS[tour.at];
  if (warp) {
    const t = app.camAnim === warp.flight ? Math.min(1, (now - warp.flight.t0) / warp.flight.dur) : 1,
      e = t * t * (3 - 2 * t);
    state.days = warp.from + (warp.to - warp.from) * e;
    if (t >= 1) {
      tour.warp = null;
      setPlaying(true);
    }
  }
  if (tour.laterAt && now > tour.laterAt) {
    tour.laterAt = 0;
    s.later[1](calm.matches);
  }
  // A slow drift keeps the picture alive while the caption is read.
  controls.autoRotate = tour.moving && !tour.paused && !app.camAnim && !app.activeEvent;
  controls.autoRotateSpeed = 0.22;
  if (tour.paused) return;
  tour.clock += dt;
  tour.card.style.setProperty('--done', Math.min(1, tour.clock / s.seconds));
  if (tour.clock > s.seconds) show(tour.at + 1);
}
export function goTo(at) {
  if (!tour || at < 0) return;
  if (at >= STOPS.length) endTour();
  else show(at);
}
export function pauseTour(paused) {
  if (!tour || tour.paused === paused || (paused && tour.at === STOPS.length - 1)) return;
  tour.paused = paused;
  const b = $('tour-pause');
  b.firstChild.firstChild.setAttribute('d', paused ? ICONS.play : ICONS.pause);
  b.title = paused ? 'Go on (Space)' : 'Pause (Space)';
  b.setAttribute('aria-label', paused ? 'Go on' : 'Pause');
}

// ---------- The card ----------
function button(name, title, act) {
  const b = document.createElement('button');
  b.id = `tour-${name}`;
  b.className = 'icon-btn';
  b.title = title;
  b.setAttribute('aria-label', title.replace(/ \(.*/, ''));
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
  b.addEventListener('click', act);
  return b;
}
function buildCard() {
  const card = (tour.card = showCard({ label: 'Guided tour', text: ' ', className: 'tour' }));
  const text = card.querySelector('p');
  text.id = 'tour-text';
  text.setAttribute('aria-live', 'polite');
  const last = document.createElement('div');
  last.className = 'visit-row';
  last.id = 'tour-end';
  const end = (name, act, main) => {
    const b = document.createElement('button');
    b.className = main ? 'text-btn main' : 'text-btn';
    b.textContent = name;
    b.addEventListener('click', act);
    last.append(b);
  };
  if (tour.before.place) end('Start exploring', () => endTour(), true);
  else {
    end('Pick my city', () => endTour({ then: openSky }), true);
    end('Start exploring', () => endTour());
  }
  const row = document.createElement('div');
  row.className = 'tour-row';
  const steps = document.createElement('span');
  steps.id = 'tour-dots';
  steps.setAttribute('role', 'img');
  for (const _ of STOPS) steps.append(document.createElement('i'));
  row.append(
    button('back', 'Back (left arrow)', () => goTo(tour.at - 1)),
    button('pause', 'Pause (Space)', () => pauseTour(!tour.paused)),
    button('next', 'Next (right arrow)', () => goTo(tour.at + 1)),
    steps,
    button('leave', 'Leave the tour (Esc)', () => endTour()),
  );
  card.append(last, row);
  focusCard();
}
function dots() {
  const { at, card } = tour,
    atEnd = at === STOPS.length - 1;
  card.style.setProperty('--done', 0);
  card.classList.toggle('at-end', atEnd);
  const el = $('tour-dots');
  el.setAttribute('aria-label', `Stop ${at + 1} of ${STOPS.length}`);
  [...el.children].forEach((d, i) => (d.className = i < at ? 'past' : i === at ? 'now' : ''));
  $('tour-back').disabled = at === 0;
  if (atEnd) {
    pauseTour(false);
    if (['tour-next', 'tour-pause'].includes(document.activeElement.id)) focusCard($('tour-end').firstChild);
  }
  $('tour-pause').disabled = $('tour-next').disabled = atEnd;
}
function say(text) {
  $('tour-text').textContent = text;
}

// ---------- Keys, and hands on the scene ----------
const KEYS = {
  ArrowRight: () => goTo(Math.min(tour.at + 1, STOPS.length - 1)),
  ArrowLeft: () => goTo(tour.at - 1),
  Escape: () => endTour(),
  ' ': () => pauseTour(!tour.paused),
};
window.addEventListener(
  'keydown',
  (e) => {
    if (!tour || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key.length === 1 || e.key in KEYS) e.stopPropagation(); // the page's own shortcuts rest during the tour
    if (e.key === ' ' && e.target.closest?.('button')) return; // Space presses the button that has the focus
    if (e.key in KEYS) {
      e.preventDefault();
      KEYS[e.key]();
    }
  },
  true,
);
for (const type of ['pointerdown', 'wheel'])
  window.addEventListener(type, (e) => tour && !e.target.closest?.('#visit') && pauseTour(true), {
    capture: true,
    passive: true,
  });

// ---------- The first visit ----------
const KEY = 'open-orrery-visited';
function remember() {
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    /* a private window or a file: asked again next time */
  }
}
function visited() {
  try {
    return !!localStorage.getItem(KEY);
  } catch {
    return false;
  }
}
export function wireTour() {
  $('btn-tour').addEventListener('click', startTour);
}
export function offerTour() {
  if (visited()) return;
  showCard({
    label: 'Welcome',
    title: 'Welcome to Open Orrery',
    text: 'The real solar system, right now and in motion. See the best of it in 90 seconds, or find your own way.',
    actions: [
      ['Take the tour', startTour, true],
      ['Explore on my own', () => decline(true)],
    ],
    className: 'offer',
  });
  // Whoever goes somewhere from a panel has made the choice already.
  document.addEventListener('click', function away(e) {
    if (cardIs('offer') && !e.target.closest('.panel:not(#visit)')) return;
    document.removeEventListener('click', away);
    if (cardIs('offer')) decline(false);
  });
  // So has whoever opened a world in the scene; on phones its panel needs this spot.
  new MutationObserver((_, seen) => {
    if (!$('info').classList.contains('open')) return;
    seen.disconnect();
    if (cardIs('offer')) decline(false);
  }).observe($('info'), { attributes: true, attributeFilter: ['class'] });
}
function decline(tell) {
  remember();
  hideCard();
  if (tell) toast('The tour waits in the View panel, whenever you like');
}
