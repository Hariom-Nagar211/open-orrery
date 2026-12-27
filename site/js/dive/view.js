/* =====================================================================
   INTO SATURN'S RINGS: the flight down, floating among the pieces, and leaving
   ===================================================================== */
import * as THREE from 'three';
import { poleAt, toTDB } from '../astro/orbits.js';
import { PLACES, orbitRate, patchFrame, saturnLight, sunPast } from '../astro/ring-patch.js';
import { DEG, KM_TRUE, R_SUN_KM, clamp, eclToThree, eqToEcl, geo, smooth, wrapDeg } from '../core/constants.js';
import { $ } from '../core/format.js';
import { phone } from '../core/layout.js';
import { SPEEDS, app, bodies, byId, state } from '../core/state.js';
import { diveById } from '../data/dives.js';
import { EVENTS } from '../data/events.js';
import { camera, controls } from '../render/renderer.js';
import { crafts, startWait } from '../scene/spacecraft.js';
import { endEvent, setScaleNow, settings, throughBlack, toast } from '../ui/events.js';
import { setDateInput, setPlaying, setReverse, setSpeed, updateClock } from '../ui/panels.js';
import { focusOn } from '../view/camera.js';
import { pixelRadius } from '../view/labels.js';
import { leaveScope } from '../view/telescope.js';
import { displayRadius, updateSystem } from '../view/update.js';
import { fitScreen, layoutSheet } from '../ui/sheet.js';
import { diveCard } from './card.js';
import { FASTEST } from './motion.js';
import { SHEET_END, buildPieces } from './pieces.js';
import { DIVE_EVENT, dive, diving } from './state.js';

const HIGHEST = 400, // meters above or below the ring
  FALL = 9500, // ms
  ARRIVE = { c: 9, b: 13, division: 9, a: 14 }; // height at the end of the flight, m
const saturn = () => byId.saturn;
const pole = (days) => {
  const [ra, dec] = poleAt(saturn().pole, toTDB(days));
  return eqToEcl([
    Math.cos(dec * DEG) * Math.cos(ra * DEG),
    Math.cos(dec * DEG) * Math.sin(ra * DEG),
    Math.sin(dec * DEG),
  ]);
};
const inScene = (a) => eclToThree(a[0], a[1], a[2], new THREE.Vector3());
const lonAt = (id, days) => dive.lon + (orbitRate(PLACES[id].km) * (days - dive.since) * 86400) / DEG;
const frameAt = (id, days, lon = lonAt(id, days)) => {
  const F = patchFrame(pole(days), lon % 360);
  return { out: inScene(F.out), ahead: inScene(F.ahead), north: inScene(F.north) };
};
const list = (v) => [v.x, v.y, v.z];
function sunAt(id, F) {
  const s = saturn(),
    sun = app.sun.pos.clone().sub(s.pos),
    wide = Math.asin(R_SUN_KM / (sun.length() / KM_TRUE)),
    dir = sun.normalize();
  return {
    dir,
    share: sunPast(
      list(F.out.clone().multiplyScalar(PLACES[id].km / s.radius)),
      list(dir),
      list(F.north),
      1 - s.flattening,
      wide,
    ),
  };
}

// days: null keeps the clock. eye, lon, look: from a link; without them the camera flies down from where it is.
export async function enterDive(id, { days = null, eye = null, lon = null, look = null, then, failed } = {}) {
  const place = diveById(id),
    wanted = startWait(); // whatever is chosen last wins
  if (!place) return;
  let built;
  try {
    built = await buildPieces(id);
  } catch (err) {
    console.error(err);
    if (!wanted()) return;
    toast('The rings could not be loaded. Check your connection and try again.');
    failed?.();
    return;
  }
  if (!wanted()) return built.dispose();
  const s = saturn(),
    calm = matchMedia('(prefers-reduced-motion: reduce)').matches,
    fly = !eye && !calm && !app.scope && !app.camAnim && app.focus === s;
  const go = () => {
    if (!wanted()) return built.dispose();
    // The same view of Saturn at true scale, as the start of the flight.
    const from = fly && {
      off: camera.position.clone().sub(s.pos).divideScalar(displayRadius(s)),
      turn: camera.quaternion.clone(),
      fov: camera.fov,
      over: 0, // how far the way bends to pass above Saturn, in its radii
    };
    const keep = settings();
    leaveScope();
    app.saved = null;
    for (const e of EVENTS) e.btn?.classList.remove('active');
    for (const x of [...bodies, ...crafts]) x.navBtn?.classList.remove('active');
    app.activeEvent = DIVE_EVENT;
    app.eventStopped = false;
    app.camAnim = null;
    setScaleNow(1);
    app.saved = keep;
    if (days !== null) state.days = days;
    setSpeed(0);
    setReverse(false);
    setPlaying(true);
    app.scope = {
      from: 'saturn',
      dive: place,
      to: 'sun',
      fov: innerWidth > innerHeight ? 62 : 74,
      labels: [],
      hide: [],
      moons: true,
    };
    app.focus = app.selected = null;
    controls.enabled = false;
    document.body.classList.add('scoped', 'in-rings');
    updateSystem(state.days);
    setDateInput();
    updateClock(true);
    built.withRings(s.rings);
    dive.pieces = built;
    dive.track = null;
    dive.since = state.days;
    dive.lon = lon ?? bestLon(id, from ? from.off : camera.position.clone().sub(s.pos));
    const F = frameAt(id, state.days),
      sunny = sunAt(id, F).dir;
    dive.speed.set(0, 0, 0);
    if (eye) dive.eye.fromArray(eye);
    dive.up = (eye ? (eye[3] ?? eye[2]) : sunny.dot(F.north)) < 0 ? -1 : 1;
    if (!eye) dive.eye.set(0, 0, dive.up * ARRIVE[id]);
    if (look) [dive.az, dive.alt] = look;
    else {
      // Toward the far side of Saturn, with the Sun behind you, and down onto the ring.
      const a = azAlt(new THREE.Vector3(sunny.dot(F.out), sunny.dot(F.ahead), sunny.dot(F.north)));
      dive.az = Math.sign(wrapDeg(a.az) || 1) * 24;
      dive.alt = -11;
    }
    if (from) goAround(from, F, PLACES[id].km);
    dive.fall = from ? { ...from, t0: performance.now() } : null;
    diveCard();
    layoutSheet();
    if (phone() || from) $('info').classList.remove('open'); // the view first; "About" opens the card
    forward = 0;
    then?.();
  };
  if (fly) go();
  else throughBlack(go, () => built.dispose());
}
// Where the camera is on its way down, from the spot in the ring, in units of the scene.
function onTheWay(f, F, km, t) {
  const e = t * t * (3 - 2 * t),
    up = F.north.clone().multiplyScalar(dive.up),
    start = f.off
      .clone()
      .multiplyScalar(saturn().radius * KM_TRUE)
      .addScaledVector(F.out, -km * KM_TRUE),
    far = start.length(),
    whole = new THREE.Quaternion().setFromUnitVectors(start.normalize(), up),
    bend = f.over * smooth(0, 0.12, t) * (1 - smooth(0.12, 0.45, t));
  return start
    .applyQuaternion(new THREE.Quaternion().slerp(whole, smooth(0, 0.6, e)))
    .multiplyScalar(geo(far, Math.abs(dive.eye.z) * 0.001 * KM_TRUE, e))
    .addScaledVector(up, bend * saturn().radius * KM_TRUE);
}
// From the far side the straight way would lead through Saturn: bend it until it does not.
function goAround(f, F, km) {
  const spot = F.out.clone().multiplyScalar(km / saturn().radius);
  const clear = () => {
    for (let t = 0; t < 0.6; t += 0.01)
      if (
        onTheWay(f, F, km, t)
          .divideScalar(saturn().radius * KM_TRUE)
          .add(spot)
          .length() < Math.min(1.12, f.off.length() - 0.01)
      )
        return false;
    return true;
  };
  for (f.over = 0; f.over < 6 && !clear(); f.over += 0.25);
}
// Where along the ring: in sunlight for the next hours, on the side the camera comes from, the Sun not overhead of Saturn.
function bestLon(id, off) {
  let best = 0,
    most = -Infinity;
  const to = off.clone().normalize();
  for (let lon = 0; lon < 360; lon += 5) {
    const F = frameAt(id, state.days, lon),
      sun = sunAt(id, F).dir;
    let bright = 1;
    for (const later of [0, 20, 40]) bright = Math.min(bright, sunAt(id, frameAt(id, state.days, lon + later)).share);
    // Best between the Sun and Saturn, a little to one side: Saturn is lit, and so is the ice when you look toward it.
    const good = 3 * bright + 0.4 * F.out.dot(to) - 2.5 * Math.abs(F.out.dot(sun) - 0.6);
    if (good > most) [most, best] = [good, lon];
  }
  return best;
}
// Back up to the whole planet.
export function surface() {
  const wanted = startWait();
  throughBlack(() => {
    if (!wanted()) return;
    const s = saturn(),
      dir = camera.position.clone().sub(s.pos).normalize().multiplyScalar(0.55);
    dir
      .addScaledVector(app.sun.pos.clone().sub(s.pos).normalize(), 0.7)
      .add(new THREE.Vector3(0, 0.3, 0))
      .normalize();
    endEvent();
    controls.target.copy(s.pos);
    camera.position.copy(s.pos).addScaledVector(dir, displayRadius(s) * s.viewFactor * fitScreen(0.95));
    focusOn(s, { fly: false });
  });
}
export function quitDive() {
  // called by leaveScope
  document.body.classList.remove('in-rings');
  dive.pieces?.dispose();
  dive.pieces = null;
  dive.track = dive.fall = null;
  const u = saturn().rings.material.uniforms;
  u.uHole.value = u.uAbove.value = 0;
  u.uGain.value = 1;
  $('dive-size').hidden = true;
  for (const b of bodies) b.labelEl.style.opacity = '';
  keys.clear();
  setTimeout(layoutSheet, 0);
}

// ---------- Looking and moving ----------
const facing = (az, alt) => {
  const c = Math.cos(alt * DEG);
  return new THREE.Vector3(-c * Math.cos(az * DEG), dive.up * c * Math.sin(az * DEG), dive.up * Math.sin(alt * DEG));
};
const azAlt = (v) => ({
  alt: Math.asin(clamp((dive.up * v.z) / v.length(), -1, 1)) / DEG,
  az: (Math.atan2(dive.up * v.y, -v.x) / DEG + 360) % 360,
});
// For a link: the place in the patch, how far along the ring it is now, and which side is up.
export const diveNow = () => [...dive.eye.toArray(), ((lonAt(diving().id, state.days) % 360) + 360) % 360, dive.up];
export const diveTo = (id) => {
  dive.track = byId[id];
};
const keys = new Set(),
  WAYS = {
    KeyW: [1, 0, 0],
    ArrowUp: [1, 0, 0],
    KeyS: [-1, 0, 0],
    ArrowDown: [-1, 0, 0],
    KeyD: [0, 1, 0],
    ArrowRight: [0, 1, 0],
    KeyA: [0, -1, 0],
    ArrowLeft: [0, -1, 0],
    KeyE: [0, 0, 1],
    PageUp: [0, 0, 1],
    KeyQ: [0, 0, -1],
    PageDown: [0, 0, -1],
  };
export function wireDive() {
  // Before the keys of the page: here the letters mean something else.
  window.addEventListener(
    'keydown',
    (e) => {
      if (!diving() || !WAYS[e.code] || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target.matches?.('input:not([type=checkbox]):not([type=range]), select, textarea')) return;
      // Arrows and Page keys still move a slider, and turn the pages of a panel reached with the Tab key.
      if (!e.code.startsWith('Key') && e.target.matches?.('input, #info :focus-visible, #bodies :focus-visible'))
        return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!dive.fall) keys.add(e.code);
    },
    true,
  );
  window.addEventListener('keyup', (e) => keys.delete(e.code), true);
  window.addEventListener('blur', () => keys.clear());
  window.addEventListener('pointermove', (e) => {
    mouse = e.pointerType === 'mouse' && e.target.closest?.('#scene') ? [e.clientX, e.clientY] : null;
  });
}
let mouse = null,
  forward = 0; // meters still to go
// The wheel and two fingers: forward and back, along the view.
export function diveForward(k) {
  if (dive.fall) return;
  const far = 4 + 0.35 * Math.abs(dive.eye.z);
  forward -= Math.log(k) * far * 3;
}
function move(dt) {
  const go = new THREE.Vector3(),
    ahead = facing(dive.az, dive.alt),
    right = new THREE.Vector3().crossVectors(ahead, new THREE.Vector3(0, 0, dive.up)).normalize();
  for (const code of keys) {
    const [f, r, u] = WAYS[code];
    go.addScaledVector(ahead, f).addScaledVector(right, r);
    go.z += u * dive.up;
  }
  if (go.lengthSq()) go.normalize().multiplyScalar(5 + 0.35 * Math.abs(dive.eye.z)); // faster high above
  dive.speed.lerp(go, 1 - Math.exp(-dt * 5));
  dive.eye.addScaledVector(dive.speed, dt);
  const now = forward * (1 - Math.exp(-dt * 8));
  forward = Math.abs(forward) < 0.01 ? 0 : forward - now;
  dive.eye.addScaledVector(ahead, now);
  dive.eye.z = clamp(dive.eye.z, -HIGHEST, HIGHEST);
}
// You travel with the ring where you are: farther out a little slower than the middle of the patch.
function carry(seconds) {
  const { s } = dive.pieces.motion,
    e = dive.eye;
  e.y -= 1.5 * s.W * e.x * seconds;
  const k = Math.round(e.x / s.L);
  if (k) {
    e.x -= k * s.L;
    e.y += k * dive.pieces.motion.back;
  }
  e.y -= s.L * Math.round(e.y / s.L);
}

// ---------- Moments ----------
// High above, looking down, at ten minutes a second.
export function watchClumps() {
  dive.fall = dive.track = null;
  dive.eye.z = dive.up * 95;
  dive.alt = -62;
  setReverse(false);
  setSpeed(2);
  setPlaying(true);
}
// A little before Saturn hides the Sun.
export function toShadow() {
  const id = diving().id,
    step = 1 / 1440,
    share = (d) => sunAt(id, frameAt(id, d)).share;
  let d = state.days,
    open = false;
  for (let k = 0; k < 2000; k++, d += step) {
    const now = share(d);
    if (now === 1) open = true;
    else if (open) break;
  }
  if (!open || share(d) === 1) return toast('Saturn’s shadow does not reach this place at the moment');
  state.days = d - 3 * step;
  setReverse(false);
  setSpeed(1);
  setPlaying(true);
  setDateInput();
  updateSystem(state.days);
  updateClock(true);
  dive.fall = null;
  dive.track = app.sun;
}

// ---------- Every frame ----------
const _basis = new THREE.Matrix4(),
  _turn = new THREE.Quaternion(),
  _to = new THREE.Quaternion(),
  _x = new THREE.Vector3(),
  _y = new THREE.Vector3(),
  _z = new THREE.Vector3(),
  UP = new THREE.Vector3();
let last = 0;
export function updateDive(now) {
  const place = diving(),
    g = dive.pieces,
    s = saturn(),
    dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const F = frameAt(place.id, state.days),
    km = g.P.km;
  // Saturn, the Sun and the moons follow the clock at any speed; the pieces as fast as they can be worked out.
  const run = state.playing && state.dir > 0 ? Math.min(SPEEDS[state.speedIdx].v * 86400, FASTEST) * dt : 0;
  g.motion.advance(run);
  if (run) g.motion.spend(4);
  g.glide();
  carry(run);
  if (!dive.fall) move(dt);
  g.keepOut(dive.eye, 0.35);

  if (dive.track) {
    const v = dive.track.pos.clone().sub(camera.position),
      a = azAlt(new THREE.Vector3(v.dot(F.out), v.dot(F.ahead), v.dot(F.north)));
    [dive.az, dive.alt] = [a.az, a.alt];
  }
  dive.alt = clamp(dive.alt, -89.4, 89.4);
  dive.az = ((dive.az % 360) + 360) % 360;

  // Where the camera is, from the spot in the ring plane, in meters.
  const eye = dive.eye.clone();
  _basis.makeBasis(F.out, F.ahead, F.north);
  _basis.extractBasis(_x, _y, _z);
  UP.copy(F.north).multiplyScalar(dive.up);
  const aim = (target, v) =>
    _to.setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), v, target)).clone();
  const look = facing(dive.az, dive.alt).applyMatrix4(_basis),
    end = aim(UP, look);
  camera.quaternion.copy(end);
  const spot = F.out.clone().multiplyScalar(km * KM_TRUE);
  let fov = app.scope.fov;
  if (dive.fall) {
    const f = dive.fall,
      t = Math.min(1, (now - f.t0) / FALL),
      way = onTheWay(f, F, km, t),
      dir = way.clone().normalize();
    eye.set(way.dot(F.out), way.dot(F.ahead), way.dot(F.north)).divideScalar(0.001 * KM_TRUE); // meters
    eye.x += dive.eye.x;
    eye.y += dive.eye.y;
    // First down at the place, then along the ring to the horizon.
    const down = dir.clone().negate(),
      ahead = look.clone().addScaledVector(UP, -look.dot(UP)).normalize(),
      sight = aim(UP, ahead.clone().addScaledVector(UP, -0.62).normalize()),
      first = aim(ahead.addScaledVector(UP, 0.4), down);
    camera.quaternion
      .copy(f.turn)
      .slerp(first, smooth(0, 0.22, t))
      .slerp(sight, smooth(0.2, 0.5, t))
      .slerp(end, smooth(0.62, 1, t));
    fov = f.fov + (fov - f.fov) * smooth(0, 0.5, t); // from the usual view to the wide one
    if (t >= 1) dive.fall = null;
  }
  camera.position
    .copy(s.pos)
    .add(spot)
    .addScaledVector(F.out, eye.x * 0.001 * KM_TRUE)
    .addScaledVector(F.ahead, eye.y * 0.001 * KM_TRUE)
    .addScaledVector(F.north, eye.z * 0.001 * KM_TRUE);
  camera.up.copy(UP);
  controls.target.copy(camera.position).add(look);
  if (Math.abs(camera.fov - fov) > 1e-9) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }

  // ---------- Light ----------
  const sun = sunAt(place.id, F),
    unit = 0.001 * KM_TRUE,
    phase = Math.acos(clamp(sun.dir.dot(F.out), -1, 1));
  dive.shine = sun.share;
  dive.sunAlt = Math.asin(clamp(sun.dir.dot(F.north), -1, 1)) / DEG;
  const l = g.light,
    glow = saturnLight(km / s.radius, phase);
  l.uSun.value.set(sun.dir.dot(F.out), sun.dir.dot(F.ahead), sun.dir.dot(F.north));
  l.uShine.value = sun.share;
  l.uSaturn.value.set(1, 0.92, 0.76).multiplyScalar(glow + 0.0015);

  // Next to so much sunlit ice the eye closes its pupil a little.
  const height = Math.abs(eye.z),
    calmer = 1 - 0.2 * smooth(7, 3, Math.log10(height + 1));
  l.uIce.value.copy(g.ice).multiplyScalar(calmer);
  s.rings.material.uniforms.uGain.value = calmer;

  // Close by, the ring is drawn in meters; the usual one begins where that ends.
  const close = height < 0.4 * SHEET_END && Math.hypot(eye.x, eye.y) < 0.4 * SHEET_END,
    rings = s.rings.material.uniforms;
  rings.uHole.value = close ? SHEET_END * unit : 0;
  rings.uAbove.value = close ? eye.z * unit : 0;
  g.show(close);
  if (close) {
    const u = g.sheet;
    u.uAbove.value = eye.z;
    u.uKm.value = km + eye.x * 0.001;
    u.uUnit.value = unit;
    u.uSpotRel.value.copy(camera.position).sub(s.pos);
    u.uSpotOut.value.copy(F.out);
    u.uSpotAhead.value.copy(F.ahead);
    _turn.setFromRotationMatrix(_basis).invert().multiply(camera.quaternion);
    g.update(eye, _turn);
  }
  showSize(g, now);
  $('scope-text').textContent = dive.fall ? `${place.name} · ${far(eye.length())} away` : `${place.name} · ${where()}`;
  $('scope-fov').textContent = '';
}
const far = (m) =>
  m > 1e6
    ? `${(+(m / 1000).toPrecision(2)).toLocaleString('en-US')} km`
    : m > 1000
      ? `${+(m / 1000).toPrecision(2)} km`
      : `${Math.round(m)} m`;
function where() {
  const h = dive.eye.z * dive.up,
    edge = 1.73 * dive.pieces.light.uLayer.value.z; // half of the thickness
  if (Math.abs(h) < edge) return 'inside';
  return `${Math.round(Math.abs(h) - edge) || 1} m ${h > 0 ? 'above' : 'below'}`;
}

// ---------- How large a piece is ----------
let sizeAt = 0;
function showSize(g, now) {
  if (now - sizeAt < 60 && !dive.fall) return;
  sizeAt = now;
  const el = $('dive-size');
  if (dive.fall || document.body.classList.contains('ui-hidden')) return void (el.hidden = true);
  const W = innerWidth,
    H = innerHeight,
    inv = _turn.clone().invert(),
    k = H / 2 / Math.tan((camera.fov * DEG) / 2),
    [mx, my] = mouse ?? [W / 2, H / 2];
  // Is the middle of this piece behind another one?
  const hidden = (p) => {
    const d = Math.hypot(p[0], p[1], p[2]);
    return g.seen.some((o) => {
      const along = (o[0] * p[0] + o[1] * p[1] + o[2] * p[2]) / d;
      return o !== p && along > 0 && along < d - p[3] && Math.hypot(o[0], o[1], o[2]) ** 2 - along ** 2 < o[3] ** 2;
    });
  };
  let best = null,
    least = mouse ? Infinity : 0.3 * H;
  for (const piece of g.seen) {
    const [x, y, z, r] = piece;
    const v = new THREE.Vector3(x, y, z).applyQuaternion(inv);
    if (v.z > -0.3) continue;
    const px = W / 2 + (v.x / -v.z) * k - (camera.view?.enabled ? camera.view.offsetX : 0),
      py = H / 2 - (v.y / -v.z) * k - (camera.view?.enabled ? camera.view.offsetY : 0),
      size = (r / -v.z) * k,
      off = Math.hypot(px - mx, py - my);
    // Under the mouse the nearest one counts, otherwise a clear one near the middle.
    if (mouse) {
      if (off > size + 4 || -v.z > least) continue;
      least = -v.z;
    } else {
      if (off + 0.4 * Math.abs(size - 60) > least || hidden(piece)) continue;
      least = off + 0.4 * Math.abs(size - 60);
    }
    best = { px, py, size, r, d: Math.hypot(x, y, z) };
  }
  el.hidden = !best || best.size > 0.6 * W;
  if (el.hidden) return;
  el.style.transform = `translate(${best.px - best.size}px, ${clamp(best.py + best.size + 6, 0, H - 120)}px)`;
  el.style.width = `${2 * best.size}px`;
  $('dive-size-text').textContent = `${(2 * best.r).toFixed(1)} m`;
}
// Names in the sky: the Sun and the moons large or bright enough to notice.
export function diveLabel(b) {
  if (dive.fall || !(b === app.sun || (b.kind === 'moon' && b.parentBody === saturn()))) return false;
  if (b !== app.sun && pixelRadius(b) < 0.8) return false;
  const v = b.pos.clone().sub(camera.position),
    s = saturn().pos.clone().sub(camera.position);
  if (v.length() > s.length() && v.angleTo(s) < Math.asin(Math.min(1, saturn().R / s.length()))) return false;
  // Nor behind a piece
  const d = v.length(),
    at = [v.dot(_x), v.dot(_y), v.dot(_z)].map((c) => c / d);
  for (const [x, y, z, r] of dive.pieces.seen) {
    const e = Math.hypot(x, y, z);
    if (x * at[0] + y * at[1] + z * at[2] > Math.sqrt(Math.max(0, e * e - r * r))) return false;
  }
  b.labelEl.style.opacity = '';
  return true;
}
