/* =====================================================================
   STANDING AT A STOP: going there, every frame, and leaving
   ===================================================================== */
import * as THREE from 'three';
import { MAG_NAKED, hidden, planetMagnitude } from '../astro/ground.js';
import { STEP_OUT } from '../astro/descent.js';
import { standFrame } from '../astro/stand.js';
import { DEG, KM_TRUE, clamp, eclToThree, smooth } from '../core/constants.js';
import { $ } from '../core/format.js';
import { phone } from '../core/layout.js';
import { app, bodies, byId, state } from '../core/state.js';
import { EVENTS } from '../data/events.js';
import { stopById } from '../data/stops.js';
import { toward } from '../ground/local-time.js';
import { camera, controls, scene } from '../render/renderer.js';
import { crafts, startWait, utcDays } from '../scene/spacecraft.js';
import { sky } from '../scene/stars.js';
import { setScaleNow, settings, throughBlack, toast } from '../ui/events.js';
import { setDateInput, setPlaying, setReverse, setSpeed, updateClock } from '../ui/panels.js';
import { layoutSheet } from '../ui/sheet.js';
import { pixelRadius } from '../view/labels.js';
import { leaveScope } from '../view/telescope.js';
import { _v, updateSystem } from '../view/update.js';
import { standCard } from './card.js';
import { buildLand } from '../land/ground.js';
import { quitLanding } from '../land/panel.js';
import { buildStand } from './scenery.js';
import { STAND_EVENT, stand, standing } from './state.js';

// days: null keeps the clock when you are already at a stop, and goes to the stop's own moment otherwise.
export async function enterStand(id, { days = null, look = null, fov = null, then, failed } = {}) {
  const stop = stopById(id),
    wanted = startWait(); // whatever is chosen last wins
  if (!stop) return;
  let built;
  try {
    built = await (stop.flight ? buildLand : buildStand)(stop);
  } catch (err) {
    console.error(err);
    if (!wanted()) return;
    toast('The ground could not be loaded. Check your connection and try again.');
    failed?.();
    return;
  }
  if (!wanted()) return built.dispose();
  throughBlack(
    () => {
      if (!wanted()) return built.dispose(); // something else was chosen while it grew dark
      const keep = settings(),
        here = !!standing();
      leaveScope();
      app.saved = null;
      for (const e of EVENTS) e.btn?.classList.remove('active');
      for (const x of [...bodies, ...crafts]) x.navBtn?.classList.remove('active');
      app.activeEvent = STAND_EVENT;
      app.eventStopped = false;
      app.camAnim = null;
      setScaleNow(1);
      app.saved = keep;
      if (days !== null || !here) {
        state.days = days ?? utcDays(stop.when);
        setSpeed(0);
        setReverse(false);
        setPlaying(true);
      }
      stand.ground = built;
      stand.track = null;
      app.scope = {
        from: stop.world,
        stand: stop,
        to: 'sun',
        fov: fov ?? (window.innerWidth > window.innerHeight ? 62 : 74),
        labels: [],
        hide: [stop.world],
        moons: true,
      };
      app.focus = null;
      app.selected = null;
      controls.enabled = false;
      document.body.classList.add('scoped', 'at-stop');
      scene.add(built.root);
      sky.userData.stars.visible = false;
      setDateInput();
      updateSystem(state.days);
      updateClock(true);
      frame();
      if (look) [stand.az, stand.alt] = look;
      else firstLook();
      standCard();
      layoutSheet();
      if (phone()) $('info').classList.remove('open'); // the view first on phones; "About" opens the card
      then?.();
    },
    () => built.dispose(),
  );
}
export function quitStand() {
  // called by leaveScope
  document.body.classList.remove('at-stop');
  byId[app.scope.from].group.visible = true;
  stand.ground?.dispose();
  stand.ground = null;
  stand.track = stand.ride = stand.at = null;
  quitLanding();
  sky.userData.stars.visible = true;
  sky.userData.mw.material.color.setScalar(0.5);
  for (const b of bodies) b.labelEl.style.opacity = '';
  setTimeout(layoutSheet, 0);
}
// With the Sun to one side the land shows its shape best.
function firstLook() {
  if (standing().flight) return ride();
  const s = altAz(_v.copy(app.sun.pos).sub(camera.position));
  stand.az = (s.az + 75) % 360;
  stand.alt = 3;
}
// In the lander: ahead, and down to where it will land. It holds until someone looks elsewhere.
export function ride() {
  stand.track = null;
  stand.ride = [];
  stand.rise = null; // a link brings its own zoom
  steer();
}
function steer() {
  const p = stand.at,
    ground = Math.max(0, Math.min(1, (p.t - 130) / 12)); // on the ground, toward the horizon
  stand.az = 270;
  stand.alt = -24 + 0.45 * p.lean + ground * 14;
  // Outside, the view rises to Earth, which stood high above the way they had been flying.
  const out = smooth(STEP_OUT[0] + 4, STEP_OUT[1] + 4, p.t);
  stand.alt += 41 * out;
  // Wider on the way up, also after a jump in time, but whoever zooms in afterwards may.
  if (stand.rise !== null && out > stand.rise) app.scope.fov = Math.max(app.scope.fov, 62 + 14 * out);
  stand.rise = out;
  stand.ride = [stand.az, stand.alt];
}
export const lookFrom = (id) => {
  stand.track = byId[id];
};

// ---------- Every frame ----------
const altAz = (v) => {
  const r = v.length();
  return {
    alt: Math.asin(clamp(v.dot(stand.up) / r, -1, 1)) / DEG,
    az: (Math.atan2(v.dot(stand.east), v.dot(stand.north)) / DEG + 360) % 360,
  };
};
// Directions on the graphics card of the ground: east, up, north.
const local = (v) => new THREE.Vector3(v.dot(stand.east), v.dot(stand.up), v.dot(stand.north));
const to = (b) => b.pos.clone().sub(camera.position);
function frame() {
  const stop = standing(),
    F = standFrame(stop, state.days),
    set = (v, a) => eclToThree(a[0], a[1], a[2], v);
  set(stand.up, F.up);
  set(stand.north, F.north);
  set(stand.east, F.east);
  set(camera.position, F.p).multiplyScalar(KM_TRUE).add(byId[stop.world].pos);
  stand.at = null;
  if (!stop.flight) return;
  const p = (stand.at = stand.ground.fly(state.days));
  camera.position
    .addScaledVector(stand.up, p.eye * 0.001 * KM_TRUE)
    .addScaledVector(stand.east, p.east * 0.001 * KM_TRUE);
}
// The faintest star the eye makes out on Mars, by the height of the Sun: its dust keeps the evening light for long.
const DUSK = [
  [-18, 6.3],
  [-12, 4.6],
  [-6, 1],
  [0, -2.6],
  [10, -4],
];
function faintest(alt) {
  if (alt <= DUSK[0][0]) return DUSK[0][1];
  for (let i = 1; i < DUSK.length; i++) {
    const [a, x] = DUSK[i - 1],
      [b, y] = DUSK[i];
    if (alt < b) return x + ((y - x) * (alt - a)) / (b - a);
  }
  return DUSK.at(-1)[1];
}
export function updateStandView() {
  const stop = standing(),
    g = stand.ground,
    eye = camera.position,
    mars = stop.world === 'mars',
    v = new THREE.Vector3();
  byId[stop.world].group.visible = false;
  frame();
  if (stand.track) {
    const a = altAz(to(stand.track));
    if (a.alt < -1.5) stand.track = null;
    else [stand.az, stand.alt] = [a.az, a.alt];
  }
  if (stand.ride && stand.at) {
    if (!stand.ride.length || (stand.ride[0] === stand.az && stand.ride[1] === stand.alt)) steer();
    else stand.ride = null;
  }
  stand.alt = clamp(stand.alt, stand.at ? -80 : -35, 89.4);
  stand.az = ((stand.az % 360) + 360) % 360;
  camera.up.copy(stand.up);
  const c = Math.cos(stand.alt * DEG);
  v.copy(eye)
    .addScaledVector(stand.north, c * Math.cos(stand.az * DEG))
    .addScaledVector(stand.east, c * Math.sin(stand.az * DEG))
    .addScaledVector(stand.up, Math.sin(stand.alt * DEG));
  camera.lookAt(v);
  controls.target.copy(v);
  if (Math.abs(camera.fov - app.scope.fov) > 1e-9) {
    camera.fov = app.scope.fov;
    camera.updateProjectionMatrix();
  }

  const S = to(app.sun),
    wide = Math.asin(app.sun.R / S.length());
  S.normalize();
  const alt = altAz(S).alt;
  let cover = 0;
  for (const b of mars ? [byId.phobos, byId.deimos] : [byId.earth]) {
    const w = to(b),
      r = w.length();
    cover = Math.max(cover, hidden(wide, Math.asin(b.R / r), S.angleTo(w)));
  }
  const E = to(byId.earth).normalize(),
    lit = ((1 - S.dot(E)) / 2) ** 2; // how full Earth is: it lights up the night on the Moon
  stand.sunAlt = alt;
  stand.cover = cover;
  g.root.position.copy(eye);
  g.turn(stand.north, stand.east, stand.up);
  // Zoomed in on the Sun, a dark filter comes in front, as on a telescope.
  const aside = S.angleTo(v.copy(controls.target).sub(eye)) / DEG,
    dim = 1 - 0.9996 * smooth(12, 2.5, app.scope.fov) * smooth(14, 5, aside);
  g.light({ dim, s: local(S), alt, wide, share: cover, lamp: local(E), lampLight: altAz(E).alt > 0 ? lit : 0 });

  // On the Moon the sky is black by day too, but next to sunlit ground the eye sees no stars.
  const zoom = clamp(5 * Math.log10(40 / app.scope.fov), 0, 5),
    risen = g.behind(alt + wide / DEG, altAz(S).az) ? 0 : 1 - cover,
    moonDay = 6.5 - 1.2 * lit - 10 * smooth(-0.6, 0.6, alt) * Math.max(0.35, risen);
  stand.limit = mars ? faintest(alt) : moonDay;
  const lim = stand.limit + zoom;
  g.stars.material.uniforms.uLimit.value = lim;
  sky.userData.mw.material.color.setScalar(0.4 * smooth(4.6, 6.2, stand.limit));
  const pg = g.planets.geometry.attributes;
  g.wander.forEach((b, i) => {
    to(b)
      .normalize()
      .toArray(pg.position.array, 3 * i);
    if (!(Math.abs(b.seenAt - state.days) < 0.5) || b.seenBy !== stop.world) {
      [b.seenAt, b.seenBy] = [state.days, stop.world];
      b.glow = planetMagnitude(b.id, state.days, stop.world);
    }
    pg.aMag.array[i] = pixelRadius(b) > 2.2 ? 30 : b.glow; // near enough to show a disk: the globe takes over
  });
  pg.position.needsUpdate = pg.aMag.needsUpdate = true;
  g.planets.material.uniforms.uLimit.value = Math.max(lim, app.scope.fov > 12 ? -9 : 4);

  $('scope-text').textContent =
    `${stop.name} · looking ${toward(stand.az)}, ${Math.abs(Math.round(stand.alt))}° ${stand.alt < -0.5 ? 'down' : 'up'}`;
  $('scope-fov').textContent =
    app.scope.fov >= 1
      ? `${app.scope.fov.toFixed(app.scope.fov < 10 ? 1 : 0)}° tall`
      : `${(app.scope.fov * 60).toFixed(app.scope.fov < 0.1 ? 1 : 0)}′ tall`;
}
// Which bodies get a name, and how strongly: none behind the hills.
export function standLabel(b) {
  const moons = standing().world === 'mars' ? ['phobos', 'deimos'] : [];
  if (b.id === standing().world || pixelRadius(b) > 24) return false;
  if (!(b === app.sun || b.id === 'earth' || moons.includes(b.id) || MAG_NAKED.includes(b.id))) return false;
  if (b !== app.sun && stand.cover > 0 && to(b).angleTo(to(app.sun)) < 2 * DEG) return false;
  const a = altAz(to(b));
  if (stand.ground.behind(a.alt, a.az)) return false;
  const zoom = clamp(5 * Math.log10(40 / app.scope.fov), 0, 5),
    clear = b === app.sun || (b.id === 'earth' && !moons.length) || moons.includes(b.id) || b.glow < stand.limit + zoom;
  b.labelEl.style.opacity = clear ? 1 : 0.45;
  return true;
}
