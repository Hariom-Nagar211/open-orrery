/* =====================================================================
   THE JOURNEY OUTWARD: from the planets to the stars, every frame
   The camera stays the ordinary one, circling home or whatever it is focused on. This file adds what appears on the way:
   the stars in three dimensions, their names, the ring that marks home, the bubble of radio waves and the stations.
   ===================================================================== */
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { PC_KM, apparent } from '../astro/cosmos.js';
import { AU_TRUE, DEG, KM_TRUE, clamp, eclToThree, smooth } from '../core/constants.js';
import { loadJSON } from '../core/files.js';
import { touch } from '../core/layout.js';
import { app, bodies, byId, state } from '../core/state.js';
import { camera, controls, scene } from '../render/renderer.js';
import { SHELL_FS } from '../render/shaders.js';
import { crafts } from '../scene/spacecraft.js';
import { sky } from '../scene/stars.js';
import { cutTo, endEvent, setScaleNow, throughBlack, toast } from '../ui/events.js';
import { setSpeed } from '../ui/panels.js';
import { focusOn, leaveGround, setScaleMode, startFlight } from '../view/camera.js';
import { journeyCard } from './card.js';
import { LY, PLANETS_END, range } from './range.js';
import { buildStars } from './stars.js';
import { stationsAt, viewpoint } from './stations.js';

const PC = PC_KM * KM_TRUE, // a parsec in units of the scene
  SKY = 4.9e6, // where things in the sky are drawn, just in front of the stars
  LEAVING = 100 * AU_TRUE,
  CLOSE = 18; // pixels: things nearer to each other than this share one label
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export const journey = {
  card: false, // opened by hand
  away: false, // closed by hand, until the next time out
  stars: null,
  loading: null,
  shown: 0, // how much of the flat sky the real stars have replaced
  km: 0, // from the camera to Earth
};
const _cam = new THREE.Vector3(),
  _p = new THREE.Vector3();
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
  journey.loading ??= Promise.all([buildStars(touch()), loadJSON('deep-names.json')])
    .then(([stars, list]) => {
      journey.stars = stars;
      sky.add(stars.root);
      names = list
        .map(([name, i]) => ({
          label: label('star-name', name),
          at: stars.place(i, new THREE.Vector3()),
          mag: stars.magnitude(i),
        }))
        .sort((a, b) => a.mag - b.mag);
      range.open = true;
      return true;
    })
    .catch((err) => {
      console.error(err);
      journey.loading = null; // so that the next try asks again
      range.open = false;
      toast('The stars could not be loaded. Check your connection and try again.');
      if (deep()) comeBack();
      return false;
    });
  return journey.loading;
}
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
  scene.add(o);
  return o;
}

// ---------- Going to a station ----------
export async function travelTo(id) {
  const find = () => stationsAt(state.days).find((s) => s.id === id),
    station = find(),
    earth = byId.earth;
  if (!station) return;
  endEvent();
  leaveGround();
  app.focus = earth;
  app.selected = null;
  for (const x of [...bodies, ...crafts]) x.navBtn?.classList.remove('active');
  controls.enablePan = false;
  journey.card = true;
  journey.away = false;
  if (station.km * KM_TRUE > LEAVING) load();
  const look = (out) => {
    const { dir } = viewpoint(find() ?? station, 10 * Math.min(1, camera.aspect));
    return eclToThree(...dir, out).normalize();
  };
  const dir = station.dir ? look(new THREE.Vector3()) : camera.position.clone().sub(earth.pos).normalize(),
    // An upright phone sees less to the sides: go farther where the whole picture matters.
    wide = station.dir && !station.above ? 1 : Math.max(1, 0.85 / camera.aspect),
    dist = Math.min(station.km * station.view * wide * KM_TRUE, 990 * LY);
  if (id === 'moon' && state.speedIdx > 1) {
    setSpeed(1);
    toast('Time slowed down, or the Moon would rush past');
  }
  if (calm.matches) {
    throughBlack(() => {
      setScaleNow(1);
      cutTo(earth, dir, dist);
    });
    return;
  }
  const from = Math.max(camera.position.distanceTo(earth.pos), 1);
  if (state.scaleTo !== 1) setScaleMode(true);
  startFlight(earth, dir, dist);
  Object.assign(app.camAnim, {
    distFactor: dist / earth.rT,
    dur: clamp(2400 + 450 * Math.abs(Math.log(dist / from)), 2400, 9000),
    toward: station.dir ? look : null, // the station moves on during the flight
  });
}
export function openJourney() {
  if (journeyShown()) return closeJourney();
  if (!deep()) travelTo('neptune');
  journey.card = true;
  journey.away = false;
}
export function closeJourney() {
  journey.card = false;
  journey.away = true;
}
export const goHome = () => focusOn(byId.earth);
export const journeyShown = () => !app.scope && !journey.away && (journey.card || deep());

// ---------- Every frame ----------
export function updateJourney(now, dt) {
  const cam = camera.position,
    far = cam.distanceTo(byId.earth.pos),
    wanted = !app.scope && state.scaleT === 1;
  journey.km = far / KM_TRUE;
  keepDepth();
  if (!deep()) journey.away = journey.away && journey.card;
  if (journey.card && !deep() && !app.camAnim && app.focus !== byId.earth) journey.card = false;
  if (deep() && !journey.stars && !journey.loading && !app.camAnim) load();

  // The flat sky gives way to the real stars before they could be seen to move against each other.
  const goal = wanted && journey.stars ? smooth(LEAVING, 3 * LEAVING, far) : 0;
  journey.shown += clamp(goal - journey.shown, -dt / 0.4, dt / 0.4);
  if (app.scope) journey.shown = 0;
  const flat = sky.userData.stars;
  if (!app.scope) flat.visible = journey.shown < 1;
  flat.material.uniforms.uOpacity.value = 1 - journey.shown;
  _cam.copy(cam).divideScalar(PC);
  journey.stars?.update(_cam, journey.shown);

  // Thousands of dots drawn over each other would add up to a glow that is not there.
  if (app.belts && wanted) {
    const thin = (from, to) => 1 - 0.97 * smooth(from * AU_TRUE, to * AU_TRUE, far),
      set = (p, x) => (p.material.uniforms.uOpacity.value = x);
    for (const id of ['main', 'neo', 'trojans']) set(app.belts[id], thin(20, 120));
    set(app.belts.kuiper, thin(300, 1200));
  }
  const planets = 1 - smooth(5 * LEAVING, 20 * LEAVING, far); // too small to tell apart beyond this
  if (planets < 1 && wanted) {
    for (const b of bodies) if (b.orbitLine) b.orbitLine.material.uniforms.uOpacity.value *= planets;
    if (app.belts && !planets) for (const p of Object.values(app.belts)) if (p.isObject3D) p.visible = false;
  }
  markHome(far);
  nameStars(now);
  drawShell(far);
  journeyCard(journeyShown(), now);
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
// A direction from the camera as a place close enough to be drawn.
const inSky = (p, out) => {
  out.copy(p).sub(camera.position);
  return out.multiplyScalar(Math.min(1, SKY / out.length())).add(camera.position);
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
    const taken = [],
      place = (p) => {
        _p.copy(p).project(camera);
        return [(_p.x * window.innerWidth) / 2, (_p.y * window.innerHeight) / 2, _p.z];
      };
    taken.push(place(home.position));
    for (const n of names) {
      n.pc = n.at.distanceTo(_cam);
      n.seen = apparent(n.mag, n.pc);
    }
    names.sort((a, b) => a.seen - b.seen);
    for (const n of names) {
      const has = n.label.visible; // keeps its name a little longer than it needs to get one
      n.label.visible = false;
      if (n.seen > (n.pc < 1 ? 6 : 1.7) + (has ? 0.3 : 0) || taken.length > 18) continue;
      n.label.position.copy(n.at).sub(_cam).setLength(SKY).add(camera.position);
      const [x, y, z] = place(n.label.position);
      if (z > 1 || taken.some((t) => Math.abs(t[0] - x) < 90 && Math.abs(t[1] - y) < (has ? 16 : 20))) continue;
      taken.push([x, y]);
      n.label.visible = true;
    }
  }
  for (const n of names) if (n.label.visible) n.label.position.copy(n.at).sub(_cam).setLength(SKY).add(camera.position);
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
    scene.add(shell);
  }
  shell.visible = seen;
  if (!seen) return;
  // The rim of a ball at distance `far` is a circle of this size on a plane at distance SKY.
  shell.scale.setScalar(SKY * Math.tan(Math.asin(R / far)));
  shell.position.copy(byId.earth.pos).sub(camera.position).setLength(SKY).add(camera.position);
  shell.lookAt(camera.position);
  shell.material.uniforms.uOpacity.value = 0.4 * smooth(1.02, 1.5, far / R);
}
