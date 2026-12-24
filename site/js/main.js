/* =====================================================================
   MAIN LOOP
   ===================================================================== */
import { skyAt } from './astro/ground.js';
import { bodyKm, craftKm, toTDB } from './astro/orbits.js';
import { $ } from './core/format.js';
import { SPEEDS, app, byId, state } from './core/state.js';
import { MOON_DEFS, PLANET_DEFS } from './data/bodies.js';
import { EVENTS } from './data/events.js';
import { goSee, refreshSkyCard } from './ground/card.js';
import { findPlaces, placeAt } from './ground/places.js';
import { mySky } from './ground/state.js';
import { enterSky } from './ground/view.js';
import { TEX, loadMap } from './render/maps.js';
import {
  RINGS,
  bakeEarthClouds,
  bakeGiant,
  bakeMisc,
  bakeRocky,
  finishBaking,
  precompileBakers,
  ringTexture,
} from './render/painted.js';
import { camera, composer, controls, labelRenderer, renderer, scene } from './render/renderer.js';
import { buildBelts } from './scene/belts.js';
import { buildMoon, buildPlanet, buildSun, loadShapes } from './scene/bodies.js';
import { buildCrafts, crafts, utcDays } from './scene/spacecraft.js';
import { buildSky } from './scene/stars.js';
import { buildEventLists, checkTimeline, playEvent } from './ui/events.js';
import { buildNavigator, layoutInfo, setDateInput, setSpeed, updateClock, updateLive, wireUI } from './ui/panels.js';
import { focusOn, setScaleMode, updateCamera, updateScaleAnim } from './view/camera.js';
import { updateVisibility } from './view/labels.js';
import { shiftForCard } from './view/telescope.js';
import { updateSystem, updateUniforms } from './view/update.js';

let lastT = performance.now(),
  fpsN = 0,
  fpsT = lastT;
let _lastDays = state.days;
function tick() {
  const now = performance.now();
  const dt = Math.min(0.1, (now - lastT) / 1000);
  lastT = now;
  if (state.playing) state.days += state.dir * SPEEDS[state.speedIdx].v * dt;
  checkTimeline(_lastDays);
  _lastDays = state.days;
  updateScaleAnim(now);
  updateSystem(state.days);
  updateCamera(now);
  if (!app.scope) controls.update();
  else if (app.scope.sky) refreshSkyCard();
  shiftForCard();
  updateUniforms(now / 1000);
  updateVisibility();
  composer.render();
  labelRenderer.render(scene, camera);
  updateClock();
  updateLive();
  fpsN++;
  if (now - fpsT > 500) {
    $('fps').textContent = Math.round((fpsN * 1000) / (now - fpsT));
    fpsN = 0;
    fpsT = now;
  }
}

/* =====================================================================
   BOOTSTRAP: bake textures with a progress bar, then build
   ===================================================================== */
async function init() {
  const fill = $('ld-fill'),
    status = $('ld-status');
  const yieldFrame = () => new Promise((r) => setTimeout(r, 16));
  const maxTex = renderer.capabilities.maxTextureSize;
  const BIG = Math.min(2048, maxTex),
    SMALL = Math.min(1024, maxTex),
    CLOUDS = maxTex >= 8192 ? 4096 : BIG;
  const maps = (...ids) =>
    Promise.all(
      ids.map(async (id) => {
        TEX[id] = { map: await loadMap(id) };
      }),
    );
  const steps = [
    ['Compiling shaders', () => precompileBakers()],
    [
      'Loading Mercury, Mars and Jupiter',
      async () => {
        await maps('mercury', 'mars', 'jupiter');
        TEX.mars.bump = await loadMap('mars-height', { srgb: false });
      },
    ],
    [
      'Loading Earth',
      async () => {
        const [map, night, water] = await Promise.all([
          loadMap('earth'),
          loadMap('earth-night', { srgb: false }),
          loadMap('earth-water', { srgb: false }),
        ]);
        TEX.earth = { map, night, water };
      },
    ],
    [
      'Painting Earth\u2019s clouds',
      async () => {
        TEX.earthClouds = await bakeEarthClouds(CLOUDS);
      },
    ],
    [
      'Loading the Moon',
      async () => {
        await maps('moon');
        TEX.moon.bump = await loadMap('moon-height', { srgb: false });
      },
    ],
    [
      'Loading Venus and its clouds',
      async () => {
        TEX.venus = { map: await bakeMisc(1, SMALL, true, 222), under: await loadMap('venus') };
        TEX.venusClouds = await bakeMisc(2, SMALL, false, 223);
      },
    ],
    [
      'Painting Saturn, Uranus and Neptune',
      async () => {
        await bakeGiant('saturn', BIG);
        await bakeGiant('uranus', SMALL);
        await bakeGiant('neptune', SMALL);
      },
    ],
    ['Loading the moons of Mars and Jupiter', () => maps('phobos', 'deimos', 'io', 'europa', 'ganymede', 'callisto')],
    [
      'Loading the outer moons and Pluto',
      async () => {
        await maps('rhea', 'enceladus', 'triton', 'pluto', 'charon');
        await bakeGiant('titan', SMALL);
        TEX.titan.under = await loadMap('titan');
        for (const id of ['miranda', 'titania', 'oberon']) await bakeRocky(id, SMALL);
      },
    ],
    [
      'Loading Vesta, Ceres and Eris',
      async () => {
        await maps('vesta', 'ceres');
        await loadShapes();
        await bakeRocky('eris', SMALL);
      },
    ],
    [
      'Loading the rings and the Milky Way',
      async () => {
        TEX.rings = {};
        for (const k in RINGS) TEX.rings[k] = ringTexture(RINGS[k].inner, RINGS[k].outer, RINGS[k].fn);
        TEX.milkyWay = await loadMap('milkyway', { repeat: -1 }); // seen from inside, galactic longitude grows to the left
      },
    ],
  ];
  for (let s = 0; s < steps.length; s++) {
    status.textContent = `${steps[s][0]}…`;
    fill.style.width = `${(s / (steps.length + 1)) * 100}%`;
    await yieldFrame();
    await steps[s][1]();
  }
  finishBaking();
  status.textContent = 'Assembling the scene…';
  fill.style.width = `${(steps.length / (steps.length + 1)) * 100}%`;
  await yieldFrame();

  buildSun();
  for (const def of PLANET_DEFS) buildPlanet(def);
  for (const def of MOON_DEFS) buildMoon(def);
  app.belts = await buildBelts();
  await buildSky();
  buildCrafts();
  buildNavigator();
  buildEventLists();
  wireUI();
  if (window.innerWidth <= 760) $('view-head').click(); // start collapsed on phones
  layoutInfo();
  setSpeed(state.speedIdx);
  setDateInput();
  updateSystem(state.days);
  updateClock(true);
  // Compile all shaders up front to avoid hitches on the first frames.
  renderer.compile(scene, camera);
  fill.style.width = '100%';
  $('loader').classList.add('done');
  renderer.setAnimationLoop(tick);
  // Debug handle for the browser console.
  window.orrery = {
    state,
    bodies: byId,
    focusOn,
    setScaleMode,
    updateSystem,
    tick,
    scene,
    camera,
    renderer,
    events: EVENTS,
    playEvent,
    crafts,
    controls,
    craftKm,
    bodyKm,
    toTDB,
    utcDays,
    get scope() {
      return app.scope;
    },
    mySky,
    enterSky,
    skyAt,
    findPlaces,
    placeAt,
    goSee,
  };
}

init().catch((err) => {
  console.error(err);
  $('ld-status').textContent = 'Something went wrong while building the scene.';
  $('ld-error').textContent = String((err && err.stack) || err);
});
