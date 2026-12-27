/* =====================================================================
   MAIN LOOP
   ===================================================================== */
import { skyAt } from './astro/ground.js';
import { bodyKm, craftKm, toTDB } from './astro/orbits.js';
import { $ } from './core/format.js';
import { SPEEDS, app, bodies, byId, state } from './core/state.js';
import { MOON_DEFS, PLANET_DEFS } from './data/bodies.js';
import { EVENTS } from './data/events.js';
import { goSee, refreshSkyCard } from './ground/card.js';
import { findPlaces, placeAt } from './ground/places.js';
import { mySky } from './ground/state.js';
import { enterSky } from './ground/view.js';
import { refreshDiveCard } from './dive/card.js';
import { dive } from './dive/state.js';
import { enterDive } from './dive/view.js';
import { goToMoment, refreshStandCard } from './stand/card.js';
import { updateLanding } from './land/panel.js';
import { stand } from './stand/state.js';
import { enterStand } from './stand/view.js';
import { wireJourney } from './deep/card.js';
import { closeJourney, journey, openJourney, travelTo, updateJourney } from './deep/journey.js';
import { ride, updateRide } from './deep/play.js';
import { updateDetail } from './render/detail.js';
import { updateEarthDay } from './render/earth-day.js';
import { SAVE_MEMORY, TEX, loadFullMaps, loadMap, loadMapsInView } from './render/maps.js';
import { bakeGiant, bakeRocky, bakeVenus, finishBaking, precompileBakers } from './render/painted.js';
import { qualityNow, updateQuality } from './render/quality.js';
import { camera, composer, controls, drawFrame, renderer, scene } from './render/renderer.js';
import { loadRingProfile } from './render/rings.js';
import { asteroid, indexOf, loadAsteroidShapes } from './scene/asteroid.js';
import { buildBelts } from './scene/belts.js';
import { buildMoon, buildPlanet, buildSun, loadShapes } from './scene/bodies.js';
import { buildCrafts, crafts, utcDays } from './scene/spacecraft.js';
import { buildSky } from './scene/stars.js';
import { updateNeighbor } from './ui/asteroid-card.js';
import { buildEventLists, checkTimeline, playEvent } from './ui/events.js';
import { fitScreen, layoutSheet } from './ui/sheet.js';
import { buildNavigator, setDateInput, setSpeed, updateClock, updateLive, wireUI } from './ui/panels.js';
import { openLink, viewLink, wireLinks } from './ui/links.js';
import { soundNow, updateSound, wireSound } from './ui/sound.js';
import { goTo, offerTour, startTour, tourState, wireTour } from './ui/tour.js';
import { focusOn, setScaleMode, updateCamera, updateScaleAnim } from './view/camera.js';
import { pixelRadius, updateVisibility } from './view/labels.js';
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
  updateRide(dt);
  updateCamera(now);
  if (!app.scope) controls.update();
  else if (app.scope.sky) refreshSkyCard();
  else if (app.scope.stand) (refreshStandCard(), updateLanding());
  else if (app.scope.dive) refreshDiveCard();
  shiftForCard();
  updateUniforms(now / 1000);
  updateDetail(now);
  updateEarthDay(now, pixelRadius(byId.earth));
  updateVisibility();
  updateJourney(now, dt);
  updateQuality(now);
  updateSound(now);
  drawFrame();
  updateClock();
  updateLive();
  updateNeighbor(now);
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
// prettier-ignore
const MAPS = [
  'mercury', 'venus', 'earth', 'earth-night', 'earth-water', 'earth-clouds', 'moon', 'mars', 'phobos', 'deimos', 'vesta', 'ceres',
  'jupiter', 'io', 'europa', 'ganymede', 'callisto', 'saturn', 'mimas', 'enceladus', 'tethys', 'dione', 'rhea', 'titan',
  'iapetus', 'uranus', 'miranda', 'ariel', 'umbriel', 'titania', 'oberon', 'neptune', 'triton', 'pluto', 'charon',
];

async function init() {
  const fill = $('ld-fill'),
    status = $('ld-status');
  const yieldFrame = () => new Promise((r) => setTimeout(r, 16));
  const maxTex = renderer.capabilities.maxTextureSize;
  const SMALL = Math.min(1024, maxTex);
  // Everything that has to be downloaded starts at once, first as small maps; loadFullMaps() swaps in the rest later.
  const maps = Object.fromEntries(MAPS.map((id) => [id, loadMap(id, { srgb: !id.startsWith('earth-') })]));
  const heights = ['moon', 'mars'].map((id) => loadMap(`${id}-height`, { srgb: false, whole: true }));
  const milkyWay = loadMap('milkyway', { repeat: -1 }); // seen from inside, galactic longitude grows to the left
  const belts = buildBelts(),
    rings = loadRingProfile();
  const shapes = loadShapes();
  for (const p of [...Object.values(maps), ...heights, milkyWay, belts, rings, shapes]) p.catch(() => {}); // reported where awaited
  const steps = [
    ['Preparing the paint', () => precompileBakers()],
    [
      'Loading maps',
      async () => {
        for (const id of MAPS) TEX[id] = { map: await maps[id] };
        TEX.moon.bump = await heights[0];
        TEX.mars.bump = await heights[1];
        Object.assign(TEX.earth, {
          night: await maps['earth-night'],
          water: await maps['earth-water'],
          clouds: await maps['earth-clouds'],
        });
        TEX.milkyWay = await milkyWay;
        await shapes;
      },
    ],
    [
      'Painting clouds',
      async () => {
        TEX.venus = { map: await bakeVenus(SMALL), under: TEX.venus.map };
        const under = TEX.titan.map;
        await bakeGiant('titan', SMALL);
        TEX.titan.under = under;
      },
    ],
    [
      'Painting the world no one has mapped',
      async () => {
        await bakeRocky('eris', SMALL);
        TEX.ringProfile = await rings;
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
  app.belts = await belts;
  await buildSky();
  buildCrafts();
  buildNavigator();
  buildEventLists();
  wireUI();
  wireLinks();
  wireTour();
  wireSound();
  wireJourney();
  layoutSheet();
  camera.position.multiplyScalar(fitScreen(0.6));
  setSpeed(state.speedIdx);
  setDateInput();
  updateSystem(state.days);
  updateClock(true);
  // Compile all shaders up front to avoid hitches on the first frames.
  // Shaders depend on where they draw to, so compile for the buffer the effects use, not for the screen.
  renderer.setRenderTarget(composer.readBuffer);
  const compiled = renderer.compileAsync(scene, camera);
  renderer.setRenderTarget(null);
  await compiled;
  const linked = await openLink(true);
  fill.style.width = '100%';
  $('loader').classList.add('done');
  renderer.setAnimationLoop(tick);
  if (SAVE_MEMORY) {
    // The small copy of a map is enough until a world is this large on the screen.
    const large = () => bodies.filter((b) => pixelRadius(b) > 60).map((b) => b.id);
    setInterval(() => loadMapsInView(large()), 400);
  } else loadFullMaps(() => app.focus?.id);
  setTimeout(() => loadAsteroidShapes().catch(() => {}), 4000); // before the first visit, if possible
  if (!linked) offerTour();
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
    stand,
    enterStand,
    enterDive,
    dive,
    goToMoment,
    skyAt,
    findPlaces,
    placeAt,
    goSee,
    startTour,
    goTo,
    tourState,
    viewLink,
    qualityNow,
    soundNow,
    journey,
    openJourney,
    ride,
    closeJourney,
    travelTo,
    asteroid: (number) => asteroid(indexOf(number)),
    belts: () => [app.belts.main, app.belts.neo, app.belts.trojans, app.belts.kuiper],
    focusNothing: () => (app.focus = null),
  };
}

init().catch((err) => {
  console.error(err);
  $('ld-status').textContent = 'Something went wrong while building the scene.';
  $('ld-error').textContent = String((err && err.stack) || err);
});
