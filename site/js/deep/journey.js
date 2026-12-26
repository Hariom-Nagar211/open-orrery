/* =====================================================================
   THE JOURNEY OUTWARD: from the planets to the stars, every frame
   The camera stays the ordinary one, circling home or whatever it is focused on. This file adds what appears on the way:
   the stars in three dimensions, the Milky Way, the other galaxies, their names, the ring that marks home, the bubble of
   radio waves and the stations. What stands far away is drawn on the sky, a group that moves along with the camera.
   ===================================================================== */
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { LY_KM, PC_KM, apparent } from '../astro/cosmos.js';
import { AU_TRUE, DEG, KM_TRUE, clamp, eclToThree, smooth } from '../core/constants.js';
import { loadJSON } from '../core/files.js';
import { $ } from '../core/format.js';
import { touch } from '../core/layout.js';
import { app, bodies, byId, state } from '../core/state.js';
import { camera, controls, scene } from '../render/renderer.js';
import { SHELL_FS } from '../render/shaders.js';
import { crafts, fadeDots, startWait } from '../scene/spacecraft.js';
import { sky } from '../scene/stars.js';
import { cutTo, endEvent, setScaleNow, throughBlack, toast } from '../ui/events.js';
import { setSpeed } from '../ui/panels.js';
import { choiceMade } from '../ui/sheet.js';
import { focusOn, leaveGround, setScaleMode, startFlight } from '../view/camera.js';
import { updateSystem } from '../view/update.js';
import { journeyCard } from './card.js';
import { ride, stopRide } from './play.js';
import { LY, PLANETS_END, farthest, range } from './range.js';
import { buildEdge } from './edge.js';
import { buildGalaxies } from './galaxies.js';
import { buildGalaxy } from './galaxy.js';
import { buildStars } from './stars.js';
import { stationsAt, viewpoint } from './stations.js';

const PC = PC_KM * KM_TRUE, // a parsec in units of the scene
  SKY = 4.9e6, // where things in the sky are drawn, just in front of the stars
  LEAVING = 100 * AU_TRUE,
  CLOSE = 18, // pixels: things nearer to each other than this share one label
  APART = 90, // pixels from the middle of one name to the next, side by side
  APART_HOME = 62; // the word Home is short: next to it a name fits closer, as on an upright phone
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export const journey = {
  card: false, // opened by hand
  away: false, // closed by hand, until the next time out
  leaving: false, // on the way to somewhere else
  stars: null,
  galaxy: null,
  galaxies: null, // all the others
  edge: null, // the oldest light
  outside: 0, // how much of the reconstruction shows, 0 to 1
  beyond: 0, // how much of the other galaxies shows, 0 to 1
  oldest: 0, // and of the oldest light
  loading: null,
  shown: 0, // how much of the flat sky the real stars have replaced
  km: 0, // from the camera to Earth
  keep: null, // scale, speed and playing from before
  slowed: null, // the speed the journey chose, or null
  back: false, // the compressed scale returns as soon as the stars are left behind
};
const _cam = new THREE.Vector3(),
  _mpc = new THREE.Vector3(),
  _p = new THREE.Vector3(),
  _turned = new THREE.Quaternion();
let names = [],
  home = null,
  shell = null,
  namesAt = 0;

// Among the stars: far from home, and not visiting something out there, like Voyager 1.
const deep = () =>
  !app.scope &&
  state.scaleT === 1 &&
  journey.km * KM_TRUE > LEAVING &&
  camera.position.distanceTo(controls.target) > 0.3 * LEAVING;

function load() {
  range.open = true;
  journey.loading ??= Promise.race([Promise.all([buildStars(touch()), loadJSON('deep-names.json')]), tooLong()])
    .then(([stars, list]) => {
      journey.stars = stars;
      sky.add(stars.root);
      names.push(
        ...list.map(([name, i]) => ({
          label: label('star-name', name),
          at: stars.place(i, new THREE.Vector3()),
          mag: stars.magnitude(i),
        })),
      );
      return true;
    })
    .catch((err) => {
      console.error(err);
      journey.loading = null; // so that the next try asks again
      range.open = false;
      stopRide();
      toast('The stars could not be loaded. Check your connection and try again.');
      if (deep() || app.camAnim?.out) comeBack();
      return false;
    });
  return journey.loading;
}
const PATIENCE = 30000;
const tooLong = () =>
  new Promise((_, fail) => setTimeout(() => fail(new Error('This took too long to load.')), PATIENCE));
// Back to the edge of the planets, looking the same way.
function comeBack() {
  startFlight(app.focus, camera.position.clone().sub(controls.target), PLANETS_END / 6);
}
function label(kind, text) {
  const el = document.createElement('div');
  el.className = kind;
  el.textContent = text;
  const o = new CSS2DObject(el);
  o.visible = false;
  sky.add(o);
  return o;
}

// ---------- Beginning and end ----------
// A journey needs true scale, and slows time where things would rush past. What it changed goes back in the end.
export function beginJourney() {
  journey.keep ??= { scale: state.scaleTo, speed: state.speedIdx, playing: state.playing };
}
// Called when the visitor chooses something else. Returns the settings from before the journey, or null.
export function endJourney() {
  const { keep, slowed } = journey;
  journey.card = false;
  journey.leaving = true;
  if (!keep) return null;
  runFreely();
  journey.keep = null;
  journey.back = keep.scale === 0 && state.scaleTo === 1; // once the flight home has left the stars, see updateJourney
  return { ...keep, speed: slowed === null ? state.speedIdx : keep.speed, playing: state.playing };
}
function runSlowly(speed) {
  if (state.speedIdx <= speed) return;
  setSpeed(speed);
  journey.slowed = speed;
  toast('Time slowed down, or this place would rush past');
}
function runFreely() {
  if (journey.slowed !== null && journey.slowed === state.speedIdx) setSpeed(journey.keep.speed);
  journey.slowed = null;
}

// ---------- Going to a station ----------
export function travelTo(id) {
  const station = stationsAt(state.days).find((s) => s.id === id);
  if (!station) return;
  choiceMade();
  const wanted = startWait(),
    outside = !app.scope;
  if (station.km * KM_TRUE > LEAVING) load();
  if (outside && !calm.matches) return depart(id);
  // From the ground or a telescope there is no way to fly, and some people want less motion.
  throughBlack(() => {
    if (wanted()) depart(id, true);
  });
}
function depart(id, black = false) {
  const find = () => stationsAt(state.days).find((s) => s.id === id),
    list = stationsAt(state.days),
    station = find(),
    next = list[list.indexOf(list.find((s) => s.id === id)) + 1],
    earth = byId.earth,
    before = journey.keep;
  if (before) runFreely();
  journey.keep = null; // so that ending an event does not end the journey
  endEvent();
  leaveGround();
  journey.keep = before;
  beginJourney();
  if (journey.back) journey.keep.scale = 0;
  journey.back = false;
  app.focus = earth;
  app.selected = null;
  $('info').classList.remove('open');
  for (const x of [...bodies, ...crafts]) x.navBtn?.classList.remove('active');
  controls.enablePan = false;
  journey.card = true;
  journey.away = journey.leaving = false;
  const look = (out) => {
    const { dir } = viewpoint(find() ?? station, 10 * Math.min(1, camera.aspect));
    return eclToThree(...dir, out).normalize();
  };
  const dir = station.dir ? look(new THREE.Vector3()) : camera.position.clone().sub(earth.pos).normalize(),
    km = station.km * station.view,
    // An upright phone sees less to the sides: go farther where the whole picture matters, but not past the next station.
    room = next ? Math.max(1, (0.9 * next.km) / km) : Infinity,
    wide =
      station.dir && !station.above && !station.whole
        ? 1
        : Math.min(room, Math.max(1, (station.whole ? 1.35 : 0.85) / camera.aspect)),
    dist = Math.min(km * wide * KM_TRUE, farthest() * 0.99);
  if (station.slow !== undefined) runSlowly(station.slow);
  if (black) {
    setScaleNow(1);
    updateSystem(state.days);
    cutTo(earth, dir, dist);
    return;
  }
  const from = Math.max(camera.position.distanceTo(earth.pos), 1);
  if (state.scaleTo !== 1) setScaleMode(true);
  startFlight(earth, dir, dist);
  Object.assign(app.camAnim, {
    distFactor: dist / earth.rT,
    dur: clamp(2400 + 450 * Math.abs(Math.log(dist / from)), 2400, 9000),
    toward: station.dir ? look : null, // the station moves on during the flight
    out: dist > LEAVING,
  });
}
export function openJourney() {
  choiceMade(); // on a phone, the menu with the button gives way
  if (ride.on) return stopRide();
  if (journeyShown()) return closeJourney();
  if (!deep()) travelTo('neptune');
  journey.card = true;
  journey.away = false;
}
export function closeJourney() {
  stopRide();
  journey.card = false;
  journey.away = true;
}
// The flight home was broken off: the journey goes on from here.
export function stayOut() {
  beginJourney();
  if (journey.back) journey.keep.scale = 0;
  journey.back = journey.leaving = journey.away = false;
  journey.card = true;
}
export const goHome = () => focusOn(byId.earth);
export const journeyShown = () =>
  !app.scope && (ride.on || (state.scaleTo === 1 && !journey.away && !journey.leaving && (journey.card || deep())));

// ---------- Every frame ----------
export function updateJourney(now, dt) {
  const cam = camera.position,
    far = cam.distanceTo(byId.earth.pos),
    wanted = !app.scope && state.scaleT === 1;
  journey.km = far / KM_TRUE;
  keepDepth();
  if (!app.camAnim) {
    journey.leaving = false;
    if (!deep()) journey.away = false;
  }
  // The fall home stays in true scale until it arrives.
  if (journey.back && !deep() && !ride.home) {
    journey.back = false;
    if (state.scaleTo === 1 && !app.scope && !app.activeEvent) setScaleMode(false);
  }
  // Another scale, or another world: the journey is over.
  if (state.scaleTo === 0 && (journey.keep || journey.card)) endJourney();
  if (journey.card && !deep() && !app.camAnim && app.focus !== byId.earth) journey.card = false;
  if (!app.focus && !app.scope && controls.enabled) controls.enablePan = !deep(); // or home would be hard to find again
  if (deep() && !journey.stars && !journey.loading && !app.camAnim) load();

  // The flat sky gives way to the real stars before they could be seen to move against each other.
  const goal = wanted && journey.stars ? smooth(LEAVING, 3 * LEAVING, far) : 0;
  journey.shown += clamp(goal - journey.shown, -dt / 0.4, dt / 0.4);
  if (app.scope) journey.shown = 0;
  const flat = sky.userData.stars;
  // The city sky and the stops on the ground have a sky of their own.
  const ownSky = app.scope?.sky || app.scope?.stand;
  if (!ownSky) flat.visible = journey.shown < 1;
  flat.material.uniforms.uOpacity.value = 1 - journey.shown;
  _cam.copy(cam).divideScalar(PC);
  journey.stars?.update(_cam, journey.shown * (1 - smooth(3000, 10000, far / LY))); // by then nearly all are too faint to see
  showGalaxy(far / LY, dt, ownSky);
  showGalaxies(far / LY, dt);

  // Thousands of dots drawn over each other would add up to a glow that is not there.
  const planets = wanted ? 1 - smooth(5 * LEAVING, 20 * LEAVING, far) : 1; // too small to tell apart beyond this
  if (app.belts) {
    const thin = (from, to) => (wanted ? planets * (1 - 0.97 * smooth(from * AU_TRUE, to * AU_TRUE, far)) : 1),
      set = (p, x) => (p.material.uniforms.uOpacity.value = x);
    for (const id of ['main', 'neo', 'trojans']) set(app.belts[id], thin(20, 120));
    set(app.belts.kuiper, thin(300, 1200));
  }
  if (planets < 1) {
    fadeDots(planets);
    for (const b of bodies) if (b.orbitLine) b.orbitLine.material.uniforms.uOpacity.value *= planets;
    if (app.belts && !planets) for (const p of Object.values(app.belts)) if (p.isObject3D) p.visible = false;
  }
  markHome(far);
  nameStars(now);
  drawShell(far);
  journeyCard(journeyShown(), now);
}
// What is only seen from far away is made on the way there. If that fails it is tried again, less and less often.
function later(build, ready, sorry, most = Infinity) {
  let busy = false,
    tries = 0,
    next = 0, // when to try again, performance.now()
    made = false;
  return () => {
    if (busy || made || tries === most || performance.now() < next) return;
    busy = true;
    const thing = build(touch()).then((thing) => {
      if (made) return thing.dispose(); // an earlier try came through after all
      made = true;
      sky.add(thing.root);
      ready(thing);
    });
    // A download that hangs is given up after a while, but welcome if it still arrives.
    Promise.race(most === Infinity ? [thing, tooLong()] : [thing])
      .catch((err) => {
        if (made) return;
        console.error(err);
        next = performance.now() + Math.min(2000 * 2 ** tries, 60000);
        if (++tries === 1) toast(sorry);
      })
      .finally(() => (busy = false));
  };
}
const wantGalaxy = later(
    buildGalaxy,
    (g) => {
      journey.galaxy = g;
      for (const { text, at } of g.names) names.push({ label: label('star-name region', text), at, region: true });
    },
    'The Milky Way could not be drawn on this device.',
    1,
  ),
  wantGalaxies = later(
    buildGalaxies,
    (g) => {
      journey.galaxies = g;
      for (const { text, at, ...about } of g.names)
        names.push({ label: label('star-name region', text), at: at.multiplyScalar(1e6), galaxy: true, ...about });
    },
    'The galaxies could not be loaded. Check your connection.',
  ),
  wantEdge = later(
    buildEdge,
    (e) => (journey.edge = e),
    'The map of the oldest light could not be loaded. Check your connection.',
  );
// Before the journey plays by itself: ask for everything now, what comes first first.
export function prepare() {
  wantGalaxy();
  load().then((there) => {
    if (!there) return;
    wantGalaxies();
    wantEdge();
  });
}
// Fades something in or out between two distances (light-years), and lets it catch up when it arrives late.
const between = (from, to, ly) => smooth(Math.log(from), Math.log(to), Math.log(ly));
const nearer = (now, goal, dt) => now + clamp(goal - now, -dt / 0.5, dt / 0.5);

// The photographed band of the Milky Way gives way to the reconstruction, which can be seen from everywhere.
let outside = 0;
function showGalaxy(ly, dt, ownSky) {
  if (deep() && ly > 50) wantGalaxy();
  // Late or not, it fades in. After a cut to a place nearby it is gone at once.
  outside = app.scope || !deep() || ly < 50 ? 0 : nearer(outside, journey.galaxy ? between(1000, 6000, ly) : 0, dt);
  if (!ownSky) sky.userData.mw.material.color.setScalar(0.5 * (1 - outside));
  // Switched off, the band stays away, but outside of it there is a galaxy to be seen.
  journey.outside = state.show.sky ? outside : outside * smooth(5000, 20000, ly);
  journey.outside *= 1 - between(1e7, 4e7, ly); // by then smaller than the ring around it
  journey.galaxy?.update(_cam, journey.outside);
}
// Outside of it the other galaxies come into view, and at last the oldest light behind all of them.
function showGalaxies(ly, dt) {
  const out = deep() && !app.scope;
  if (out && ly > 50000) wantGalaxies();
  if (out && ly > 5e8) wantEdge();
  journey.beyond = out && ly > 1e5 ? nearer(journey.beyond, journey.galaxies ? between(1e5, 5e5, ly) : 0, dt) : 0;
  journey.oldest = out && ly > 5e9 ? nearer(journey.oldest, journey.edge ? between(1.2e10, 5e10, ly) : 0, dt) : 0;
  _mpc.copy(_cam).divideScalar(1e6);
  journey.galaxies?.update(_mpc, journey.beyond);
  journey.edge?.update(_mpc, journey.oldest);
}
// With numbers as large as out here, the usual nearest distance of 100 meters would drown in rounding: things would come
// and go at random. Nothing is near then, so it can be much larger.
const NEAR = camera.near;
function keepDepth() {
  const near = deep() ? Math.min(100, camera.position.distanceTo(controls.target) * 1e-4) : NEAR;
  if (Math.abs(camera.near / near - 1) < 0.01) return;
  camera.near = near;
  camera.updateProjectionMatrix();
}
// A place as seen from the camera, moved close enough to be drawn.
const inSky = (p, out) => {
  out.copy(p).sub(camera.position);
  return out.multiplyScalar(Math.min(1, SKY / out.length()));
};
const pixels = (angle) => (angle / Math.tan((camera.fov * DEG) / 2)) * (window.innerHeight / 2);

function markHome(far) {
  home ??= label('home-mark', 'Home');
  home.visible = deep();
  if (!home.visible) return;
  home.element.classList.toggle('bare', !state.show.labels);
  inSky(byId.earth.pos, home.position);
  // The planets draw together into one point: keep only the names that still have room.
  const E = byId.earth.pos;
  for (const x of [...bodies, ...crafts]) {
    if (!x.label.visible) continue;
    const apart = _p.copy(x.pos).sub(E).length() / far;
    if (pixels(apart) < (x.kind === 'craft' ? CLOSE : 2 * CLOSE) || x.kind === 'moon') x.label.visible = false;
  }
}
// Names for the brightest stars in this sky and for those close by, as long as they have room.
function nameStars(now) {
  const on = journey.shown > 0.5 && state.show.labels && deep();
  if (!on) {
    for (const n of names) n.label.visible = false;
    return;
  }
  const fresh = now - namesAt > 250;
  if (fresh) {
    namesAt = now;
    _turned.copy(camera.quaternion).invert();
    const ly = journey.km / LY_KM;
    const taken = [],
      place = (p) => {
        _p.copy(p).applyQuaternion(_turned).applyMatrix4(camera.projectionMatrix);
        return [(_p.x * window.innerWidth) / 2, (_p.y * window.innerHeight) / 2, _p.z];
      };
    const [homeX, homeY] = place(home.position);
    taken.push([homeX, homeY, APART_HOME]);
    for (const n of names) {
      n.pc = n.at.distanceTo(_cam);
      n.seen = n.region
        ? ly > 15000 && ly < 1.5e6
          ? -9
          : 99
        : n.cluster
          ? ly > 3e7 && ly < 4e9
            ? n.pc / 1e9 - 9
            : 99
          : apparent(n.mag, n.pc) -
            (n.galaxy && ly > 2e5 ? (/^(NGC|IC)/.test(n.label.element.textContent) ? 5 : 7) : 0); // they are fewer, and larger than a star
    }
    names.sort((a, b) => a.seen - b.seen);
    for (const n of names) {
      const has = n.label.visible; // keeps its name a little longer than it needs to get one
      n.label.visible = false;
      if (n.seen > (n.pc < 1 ? 6 : 1.7) + (has ? 0.3 : 0) || taken.length > 18) continue;
      n.label.position.copy(n.at).sub(_cam).setLength(SKY);
      const [x, y, z] = place(n.label.position);
      if (z > 1 || taken.some((t) => Math.abs(t[0] - x) < t[2] && Math.abs(t[1] - y) < (has ? 16 : 20))) continue;
      taken.push([x, y, APART]);
      n.label.visible = true;
    }
  }
  for (const n of names) if (n.label.visible) n.label.position.copy(n.at).sub(_cam).setLength(SKY);
}
function drawShell(far) {
  const R = (stationsAt(state.days).find((s) => s.id === 'radio')?.km ?? 0) * KM_TRUE,
    seen = deep() && journey.shown > 0 && R > 0.5 * LY && far > R * 1.02;
  if (!shell) {
    if (!seen) return;
    shell = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: SHELL_FS,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uColor: { value: new THREE.Color('#6fb4ff') }, uOpacity: { value: 0 } },
      }),
    );
    shell.renderOrder = -8;
    shell.frustumCulled = false;
    sky.add(shell);
  }
  shell.visible = seen;
  if (!seen) return;
  // The rim of a ball at distance `far` is a circle of this size on a plane at distance SKY.
  shell.scale.setScalar(SKY * Math.tan(Math.asin(R / far)));
  shell.position.copy(byId.earth.pos).sub(camera.position).setLength(SKY);
  shell.lookAt(camera.position);
  shell.material.uniforms.uOpacity.value = 0.4 * smooth(1.02, 1.5, far / R) * smooth(12, 30, pixels(R / far));
}
