import * as THREE from 'three';
import { MAG_NAKED, hidden, planetMagnitude, refraction, siteFrame, skyAt } from '../astro/ground.js';
import { DAY_MS, DEG, J2000_MS, KM_TRUE, clamp, eclToThree, smooth } from '../core/constants.js';
import { $ } from '../core/format.js';
import { phone } from '../core/layout.js';
import { app, bodies, byId, state } from '../core/state.js';
import { EVENTS } from '../data/events.js';
import { skyCard, skyWelcome } from './card.js';
import { toward } from './local-time.js';
import { buildGround, ground } from './scenery.js';
import { SKY_EVENT, inSky, mySky, ownPlace } from './state.js';
import { bloom, camera, controls, renderer } from '../render/renderer.js';
import { crafts, forgetWait } from '../scene/spacecraft.js';
import { sky } from '../scene/stars.js';
import { setScaleNow, settings, throughBlack, toast } from '../ui/events.js';
import { setDateInput, setPlaying, setReverse, setSpeed, updateClock } from '../ui/panels.js';
import { layoutSheet } from '../ui/sheet.js';
import { pixelRadius } from '../view/labels.js';
import { leaveScope } from '../view/telescope.js';
import { _v, updateSystem } from '../view/update.js';

// ---------- Going there and back ----------
export function openSky() {
  ownPlace();
  mySky.waiting = null;
  if (!mySky.place) {
    skyWelcome();
    return;
  }
  enterSky({ days: inSky() ? null : (Date.now() - J2000_MS) / DAY_MS });
}
let building = null;
export async function readySky() {
  if (!ground) await (building ||= buildGround());
}
export async function enterSky({ days = null, look = null } = {}) {
  forgetWait();
  try {
    await readySky();
  } catch (err) {
    building = null;
    console.error(err);
    toast('The star names could not be loaded. Check your connection and try again.');
    return;
  }
  throughBlack(() => {
    forgetWait();
    const keep = settings();
    leaveScope();
    app.saved = null;
    for (const e of EVENTS) e.btn?.classList.remove('active');
    for (const x of [...bodies, ...crafts]) x.navBtn?.classList.remove('active');
    app.activeEvent = SKY_EVENT;
    app.eventStopped = false;
    app.camAnim = null;
    setScaleNow(1);
    app.saved = keep;
    if (days !== null) {
      state.days = days;
      setSpeed(0);
      setReverse(false);
      setPlaying(true);
    }
    const p = mySky.place;
    app.scope = {
      from: 'earth',
      sky: true,
      site: [p.lat, p.lon, p.name],
      to: 'sun',
      fov: window.innerWidth > window.innerHeight ? 62 : 74,
      labels: [],
      hide: ['earth'],
      moons: true,
    };
    app.focus = null;
    app.selected = null;
    controls.enabled = false;
    mySky.track = null;
    mySky.night = mySky.eclipses = null;
    document.body.classList.add('scoped', 'in-sky');
    $('btn-sky').classList.add('on');
    ground.root.visible = true;
    sky.userData.stars.visible = false;
    setDateInput();
    updateSystem(state.days);
    updateClock(true);
    if (look) look();
    else if (days !== null) faceSomething();
    skyCard();
    layoutSheet();
    if (phone()) $('info').classList.remove('open'); // the view first on phones; "Tonight" opens the card
  });
}
export function quitSky() {
  // called by leaveScope
  document.body.classList.remove('in-sky');
  $('btn-sky').classList.remove('on');
  ground.root.visible = false;
  for (const t of ground.tags) t.o.visible = false; // names are drawn even when what holds them is hidden
  sky.userData.stars.visible = true;
  sky.userData.mw.material.color.setScalar(0.5);
  app.sun.pos.set(0, 0, 0);
  mySky.track = null;
  for (const b of bodies) {
    b.real = null;
    b.labelEl.style.opacity = '';
  }
  bloom.threshold = 1;
  setTimeout(layoutSheet, 0);
}
// First look: the Sun by day, the Moon or brightest planet by night.
export function faceSomething() {
  const t = state.days,
    up = (id) => skyAt(id, mySky.place, t),
    s = up('sun');
  let to = s.alt > -6 ? s : null;
  if (!to)
    for (const id of ['moon', 'venus', 'jupiter', 'saturn', 'mars']) {
      const p = up(id);
      if (p.alt > 8) {
        to = p;
        break;
      }
    }
  mySky.az = to ? to.az : mySky.place.lat >= 0 ? 180 : 0;
  mySky.alt = to ? clamp(to.alt * 0.75, 14, 60) : 24;
}
export const lookAtBody = (id) => {
  mySky.track = byId[id];
};

// ---------- Every frame ----------
// Refraction lifts everything near the horizon; the unlifted position stays in b.real for light and shadow.
export function liftBodies() {
  const from = byId.earth,
    eye = skyEye(),
    { up, north, east } = mySky;
  app.sun.pos.set(0, 0, 0);
  for (const b of bodies) {
    if (b === from) continue;
    (b.real ||= new THREE.Vector3()).copy(b.pos);
    const v = b.pos.clone().sub(eye),
      r = v.length(),
      s = clamp(v.dot(up) / r, -1, 1),
      h = Math.asin(s) / DEG,
      flat = v.addScaledVector(up, -r * s);
    if (flat.length() < 1e-4 * r) continue;
    const a = (h + refraction(h)) * DEG;
    b.pos
      .copy(eye)
      .addScaledVector(flat.normalize(), r * Math.cos(a))
      .addScaledVector(up, r * Math.sin(a));
    b.group.position.copy(b.pos);
  }
  from.real = null;
}
const _eye = new THREE.Vector3();
function skyEye() {
  const F = siteFrame(mySky.place, state.days),
    set = (v, a) => eclToThree(a[0], a[1], a[2], v);
  set(mySky.up, F.up);
  set(mySky.north, F.north);
  set(mySky.east, F.east);
  return set(_eye, F.p).multiplyScalar(KM_TRUE).add(byId.earth.pos);
}
const lookDir = (az, alt, out) =>
  out
    .set(0, 0, 0)
    .addScaledVector(mySky.north, Math.cos(alt * DEG) * Math.cos(az * DEG))
    .addScaledVector(mySky.east, Math.cos(alt * DEG) * Math.sin(az * DEG))
    .addScaledVector(mySky.up, Math.sin(alt * DEG));
const altAz = (v) => {
  const r = v.length();
  return {
    alt: Math.asin(clamp(v.dot(mySky.up) / r, -1, 1)) / DEG,
    az: (Math.atan2(v.dot(mySky.east), v.dot(mySky.north)) / DEG + 360) % 360,
  };
};
// The faintest star you can see: Sun, Moon, street lights and eclipse all count.
const DARKEN = [
  [-18, 6.5],
  [-15, 6.3],
  [-12, 5.3],
  [-9, 3.7],
  [-6, 1.3],
  [-3, -1.6],
  [0, -3.2],
  [8, -4.6],
  [90, -5],
];
const GAIN = [
  [-19, 0],
  [-17, 700],
  [-14, 1500],
  [-12, 1300],
  [-9, 1000],
  [-6, 520],
  [-3, 110],
  [0, 30],
  [5, 17],
  [15, 14],
  [90, 13],
];
function along(T, x) {
  for (let i = 1; i < T.length; i++)
    if (x < T[i][0]) {
      const t = clamp((x - T[i - 1][0]) / (T[i][0] - T[i - 1][0]), 0, 1);
      return T[i - 1][1] + (T[i][1] - T[i - 1][1]) * t;
    }
  return T[T.length - 1][1];
}
export function updateSkyView() {
  const eye = camera.position,
    g = ground,
    v = new THREE.Vector3();
  byId.earth.group.visible = false;
  eye.copy(skyEye());
  if (mySky.track) {
    const a = altAz(v.copy(mySky.track.pos).sub(eye));
    if (a.alt < -1.5) mySky.track = null;
    else {
      mySky.az = a.az;
      mySky.alt = a.alt;
    }
  }
  mySky.alt = clamp(mySky.alt, -20, 89.4);
  mySky.az = ((mySky.az % 360) + 360) % 360;
  camera.up.copy(mySky.up);
  lookDir(mySky.az, mySky.alt, v);
  camera.lookAt(v.add(eye));
  controls.target.copy(v);
  if (Math.abs(camera.fov - app.scope.fov) > 1e-9) {
    camera.fov = app.scope.fov;
    camera.updateProjectionMatrix();
  }

  const S = v.copy(app.sun.pos).sub(eye).normalize().clone(),
    M = v.copy(byId.moon.pos).sub(eye).normalize().clone(),
    sa = altAz(S).alt,
    ma = altAz(M).alt;
  const rs = Math.asin(app.sun.R / app.sun.pos.distanceTo(eye)),
    rm = Math.asin(byId.moon.R / byId.moon.pos.distanceTo(eye)),
    cover = hidden(rs, rm, S.angleTo(M));
  const bright = 0.05 + 0.95 * Math.pow(1 - cover, 0.42),
    full = cover >= 1 ? 1 : 0,
    day = mySky.daylight;
  if (day && Math.abs(sa - g.dayFor) > 0.02) {
    // redo the daylight texture as the Sun moves
    g.dayFor = sa;
    g.day.material.uniforms.uSunAlt.value = sa * DEG;
    const old = renderer.getRenderTarget();
    renderer.setRenderTarget(g.target);
    renderer.render(g.dayScene, g.dayCam);
    renderer.setRenderTarget(old);
  }
  const u = g.light.material.uniforms,
    moonlit = (1 - S.dot(M)) / 2,
    glow = Math.pow(moonlit, 2.5) * smooth(-2, 35, ma);
  u.uSun.value.copy(S);
  u.uMoon.value.copy(M);
  u.uGain.value = day ? along(GAIN, sa) * bright : 0;
  const dim = 1 - 0.82 * smooth(12, 1.5, app.scope.fov); // magnified, the glow of the night sky thins out
  u.uCity.value = mySky.lights ** 1.6 * dim;
  u.uMoonlight.value = glow * dim * dim;
  mySky.cover = cover;
  u.uTotality.value = day && full && sa > 0 ? 1 : 0;
  // To the eye the Sun and Moon dazzle; zoomed in, the glare fades and shows the disk itself.
  u.uBlueHour.value = smooth(6, -3, sa);
  const T = (h) => {
    const x = Math.max(h, 0),
      X = Math.min(1 / (Math.sin(x * DEG) + 0.50572 * Math.pow(x + 6.07995, -1.6364)), 13) - 1;
    return [0.1, 0.17, 0.31].map((k) => Math.exp(-k * X));
  };
  const shine = (o, h, b, r) => {
    const t = T(h);
    o.value.set(t[0] * b, t[1] * b, t[2] * b, r);
  };
  shine(u.uSunGlare, sa, 5 * Math.pow(1 - cover, 0.7) * (1 - 0.97 * smooth(14, 60, pixelRadius(app.sun))), rs);
  shine(
    u.uMoonGlare,
    ma,
    1.5 * Math.pow(moonlit, 1.6) * (1 - smooth(9, 26, pixelRadius(byId.moon))) * (day ? smooth(4, -8, sa) : 1),
    rm,
  );
  const lamp = 6.5 - 3.7 * Math.pow(mySky.lights, 0.8) - 1.3 * glow,
    sunLimit = day ? (cover > 0.98 && sa > -4 ? lerp(-1, 1.6, full) : along(DARKEN, sa) + 2 * Math.pow(cover, 6)) : 9;
  mySky.limit = Math.min(lamp, sunLimit);
  mySky.sunAlt = sa;
  const zoom = clamp(5 * Math.log10(40 / app.scope.fov), 0, 5),
    lim = mySky.limit + zoom;
  g.root.position.copy(eye);
  g.stars.material.uniforms.uLimit.value = lim;
  g.stars.material.uniforms.uSize.value = 1;
  const lineA = mySky.lines ? smooth(1, 4, day ? along(DARKEN, sa) : 6) * 0.3 : 0;
  g.lines.visible = lineA > 0.01;
  g.lines.material.uniforms.uColor.value.set(0.2 * lineA, 0.36 * lineA, 0.62 * lineA, 1);
  sky.userData.mw.material.color.setScalar(0.32 * smooth(5.0, 6.5, mySky.limit));

  const pg = g.planets.geometry.attributes,
    wide = app.scope.fov > 12;
  g.wander.forEach((b, i) => {
    v.copy(b.pos)
      .sub(eye)
      .normalize()
      .toArray(pg.position.array, 3 * i);
    if (!(Math.abs(b.magAt - state.days) < 0.5)) {
      b.magAt = state.days;
      b.mag = planetMagnitude(b.id, state.days);
    }
    pg.aMag.array[i] = pixelRadius(b) > 2.2 ? 30 : b.mag; // near enough to show a disk: the globe takes over
  });
  pg.position.needsUpdate = pg.aMag.needsUpdate = true;
  g.planets.material.uniforms.uLimit.value = Math.max(lim, wide ? -9 : 4);

  // Names
  const show = state.show.labels,
    night = lim > 0.5,
    cosView = Math.cos(Math.min(89, app.scope.fov * Math.max(1, camera.aspect) * 0.62) * DEG),
    fwd = lookDir(mySky.az, mySky.alt, new THREE.Vector3());
  for (const t of g.tags) {
    let on;
    if (t.az !== undefined) {
      lookDir(t.az, -Math.min(1.6, app.scope.fov * 0.03), v);
      on = v.dot(fwd) > cosView;
    } else {
      v.copy(t.dir);
      const s = v.dot(mySky.up);
      on =
        show &&
        s > 0.03 &&
        v.dot(fwd) > cosView &&
        (t.cls === 'con'
          ? mySky.names && night && lineAllowed(lim) && t.rank <= (app.scope.fov > 50 ? 2 : 3)
          : t.mag < Math.min(app.scope.fov > 50 ? 1.3 : app.scope.fov > 30 ? 2.0 : 2.6, lim - 0.6));
      if (on && s < 0.35) {
        const h = Math.asin(s) / DEG,
          a = (h + refraction(h)) * DEG;
        v.addScaledVector(mySky.up, -s).normalize().multiplyScalar(Math.cos(a)).addScaledVector(mySky.up, Math.sin(a));
      }
    }
    t.o.visible = on;
    if (on) t.o.position.copy(v).multiplyScalar(1000);
  }
  $('scope-text').textContent =
    `${mySky.place.name} \u00b7 looking ${toward(mySky.az)}, ${Math.round(mySky.alt)}\u00b0 up`;
  $('scope-fov').textContent =
    app.scope.fov >= 1
      ? `${app.scope.fov.toFixed(app.scope.fov < 10 ? 1 : 0)}\u00b0 tall`
      : `${(app.scope.fov * 60).toFixed(app.scope.fov < 0.1 ? 1 : 0)}\u2032 tall`;
}
const lineAllowed = (lim) => lim > 1.5,
  lerp = (a, b, t) => a + (b - a) * t;
// Which bodies get a name in the sky, and how strongly.
export function skyLabel(b) {
  const list =
    b === app.sun ||
    b.id === 'moon' ||
    MAG_NAKED.includes(b.id) ||
    ((b.id === 'uranus' || b.id === 'neptune') && app.scope.fov < 15) ||
    (b.kind === 'moon' &&
      ['jupiter', 'saturn'].includes(b.parentBody.id) &&
      app.scope.fov < 0.6 &&
      !b.parentBody.label.off);
  if (!list || pixelRadius(b) > 24 || (b.id === 'moon' && mySky.cover > 0)) return false;
  const a = altAz(_v.copy(b.pos).sub(camera.position));
  if (a.alt < 0) return false;
  b.labelEl.style.opacity =
    b === app.sun || b.kind === 'moon' || b.mag < mySky.limit + clamp(5 * Math.log10(40 / app.scope.fov), 0, 5)
      ? 1
      : 0.45;
  return true;
}
export function pickSky(x, y, reach = 22) {
  let best = null,
    d = reach;
  for (const b of bodies) {
    if (!b.label.visible) continue;
    _v.copy(b.pos).project(camera);
    const e = Math.hypot(((_v.x + 1) / 2) * innerWidth - x, ((1 - _v.y) / 2) * innerHeight - y);
    if (_v.z < 1 && e < d) {
      d = e;
      best = b;
    }
  }
  return best;
}
