# How Open Orrery fits together

A map of the code for anyone who wants to change it. [CONTRIBUTING.md](../CONTRIBUTING.md) has the commands and the ground rules.

The site is plain JavaScript modules in `site/js/`, loaded by the browser as they are. Three.js draws, everything else is written here. There is no framework and no build step. `npm run build` only packs the same files into one.

## From a date to a picture

```mermaid
flowchart LR
  D[state.days<br>the date] --> A[astro/<br>positions in km]
  A --> U[view/update.js<br>places bodies in the scene]
  U --> C[view/camera.js<br>places the camera]
  C --> J[deep/journey.js<br>everything beyond the planets]
  J --> R[render/<br>draws]
```

Everything follows from one number, `state.days`: days since 2000-01-01 12:00 UTC. Nothing is stored from frame to frame that the date could not give again, so jumping to 1610 is as easy as waiting a second.

`tick()` in `main.js` runs once per frame, in this order:

1. Move the clock and stop at the end of an event.
2. `updateSystem()` puts every body, spacecraft and trail where it is on that date.
3. `updateCamera()` moves the camera: following a body, flying, or looking through one of the special views below.
4. `updateUniforms()` tells the shaders where the Sun, the shadows and the camera are.
5. `updateDetail()` and `updateEarthDay()` load sharper maps when you are close.
6. `updateVisibility()` decides which labels, orbits and dots show. `updateJourney()` does the same for what lies beyond the planets.
7. Draw, then refresh the numbers in the panels.

## The folders

| Folder    | Its job                                                 | May use          |
| --------- | ------------------------------------------------------- | ---------------- |
| `core/`   | Constants, shared `state`, number formats, files, links | nothing else     |
| `data/`   | Facts and lists: bodies, events, stops, landing sites   | `core/`          |
| `astro/`  | Positions, rotation, brightness, light travel time      | `core/`, `data/` |
| `render/` | Renderer, shaders, maps, quality                        | all above        |
| `scene/`  | Builds the objects once at the start                    | all above        |
| `view/`   | Camera, labels, picking, what changes every frame       | all              |
| `sun/`    | The living Sun: loops, prominences, corona, flares      | all              |
| `ground/` | The sky from your city                                  | all              |
| `stand/`  | Standing on the Moon and Mars                           | all              |
| `land/`   | Apollo 11's landing: its ground and its panel           | all              |
| `deep/`   | The journey outward, to the edge of what can be seen    | all              |
| `ui/`     | Panels, events, links, tour, sound                      | all              |

`astro/` draws nothing and needs no browser. That is why the tests can compare it with JPL's numbers in seconds. Keep it that way: put the math there, and what draws it elsewhere. `deep/stations.js` and `core/link-format.js` follow the same rule.

## Things to know before changing something

**Units.** `astro/` works in kilometers and ecliptic J2000. `eclToThree()` turns that into the axes of the scene, where up is north of the ecliptic. In true scale one unit is 10,000 km.

**Two scales.** Every distance and radius has a compressed and a true value, and `state.scaleT` goes from 0 to 1 between them. Use `displayRadius()` and `planetDistScale()` instead of numbers of your own.

**Special views.** `app.scope` is empty in the ordinary view. A telescope event, the city sky and a stop each fill it and place the camera themselves. `leaveScope()` ends all of them. The journey outward is not one of them: it is the ordinary camera, allowed to go farther.

**The last choice wins.** Files load while the visitor may already have chosen something else. `startWait()` in `scene/spacecraft.js` returns a function that tells whether the choice still counts. Ask it after every `await`.

**Very large numbers.** Graphics cards calculate with about seven digits. So positions are subtracted from the camera on the processor, or stars are drawn in their direction instead of at their distance (`DEEP_STAR_VS`).

**Shared helpers.** `window.orrery` in the browser console holds the state, the bodies and the main functions. The browser tests use it too.

## Recipes

**Add a highlight.** The first tab of the Explore panel is plain HTML: `#list-highlights` in `index.html`. A button with `data-stand` or `data-dive` leads to that stop or ring by itself.

**Add a setting.** Put its switch into one of the groups of `#view` in `index.html` and connect it in `wireUI()` in `ui/panels.js`. The panels share the colors and sizes at the top of `css/style.css`: rows and buttons are at least 32 px high for a mouse and 44 px for a finger. What not everybody needs belongs behind a button, or in a card into `folded()`.

**Add an event.** Add an entry to `EVENTS` in `data/events.js`; the comment above the list explains the fields. If you name a time, add a check to `tests/events.test.js`.

**Add a moon or planet.** Add it to `MOON_DEFS` or `PLANET_DEFS` in `data/bodies.js`, with its orbit, pole and facts, and say in `SURFACES` where its map comes from. Put the map in `site/maps/`, its name into `MAPS` in `main.js`, and run `node tools/data/pack-previews.js` for the small copy. Compare its position with JPL Horizons in `tests/positions.test.js`.

**Give an asteroid its shape.** Add its number and its model at DAMIT to `MODELS` in `tools/data/pack-asteroid-shapes.js` and run it. A story goes into `STORIES` in `data/asteroids.js`. All 64,000 are dots in one draw call (`BELT_VS` in `render/shaders.js`); `scene/asteroid.js` turns the one being visited into a body and puts it away afterwards. `astro/asteroids.js` has two ways to find a place, a quick one for the dots and an exact one for the visited asteroid, and `BELT_VS` repeats the quick one. `tests/asteroids.test.js` compares both with JPL.

**Add a stop on the ground.** Add it to `STOPS` in `data/stops.js` with a source for its position, then run `tools/data/pack-ground.js`. It downloads about 1 GB of measured heights and writes two small files.

**Change Apollo 11's landing.** It is a stop like the others (`flight: true` in `data/stops.js`), only its eye follows the clock: `astro/descent.js` gives the place for every second, so pausing, going back and links work by themselves. What was said and which code ran is in `data/apollo11.js`; after changing a line of code, run `tools/data/check-apollo11-code.js`. The ground lies on square sheets (`astro/sheets.js`), and `land/ground.js` lays one round net over them, under the eye. `tests/descent.test.js` compares the path with the heights Aldrin called out.

**Add a station to the journey outward.** Add it to `STATIONS` in `deep/stations.js`: a function that gives its place on any date, a text, and how far the camera stands. The panel, the keyboard and links follow by themselves. Add its published distance to `tests/journey.test.js`.

**Add something else beyond the planets.** Give it a file of its own in `deep/` with the same three parts as `deep/stars.js`: build, `update` with the camera's place and an opacity, and `dispose`. Call it from `deep/journey.js`.

**Change the Sun.** `sun/view.js` is called for every picture and calls the rest. The surface and its spots are `SUN_FS` in `render/sun-shaders.js` with `render/sun.js`. `astro/sunfield.js` reads NASA's maps and works out the field above the surface, and `astro/sunlines.js` follows its lines; both work without a browser, and `tests/sunfield.test.js` compares them with an exact solution and with the recorded spots. Working out a day takes about 0.3 s, so these functions are generators, and `sun/magnet.js` lets them run for a few milliseconds in each picture. `sun/corona.js` turns the field into a small map of directions, from which the shader builds the corona. `sun/flares.js` plays the recorded flares. To add newer maps or flares, run `tools/data/pack-sunfield.js` and `tools/data/pack-flares.js`.

**Change the rings.** `astro/ringlight.js` holds the measured sizes and the laws of light; `tests/rings.test.js` compares them with what Hubble and Voyager saw. `render/rings.js` hands them to `RING_FS` in `render/shaders.js`, which repeats the same laws for every pixel. A new narrow ring is one line in `THIN`.

**Dive somewhere else in Saturn's rings.** A place is one entry in `PLACES` in `astro/ring-patch.js` (distance, sizes, mass) and one in `data/dives.js` (name and text). Then run `tools/data/make-ring-patches.js`, which lets the pieces move for many orbits and stores where they are. `astro/ring-patch.js` holds all the laws of motion and works without a browser; `tests/ring-patch.test.js` compares them with exact solutions and with Cassini. `dive/pieces.js` draws the pieces in a small scene of its own, in meters around the camera, because single-precision numbers are too rough for meters at Saturn's distance. `dive/view.js` moves the camera, `dive/motion.js` spends 4 ms of every picture on the motion.

**Change the Milky Way.** `astro/galaxy.js` holds the measured numbers and turns them into a map of the disk; `tests/galaxy.test.js` compares it with the published papers. `render/galaxy-shaders.js` follows each line of sight through that disk, adds up starlight and takes away what dust absorbs. Keep apart what is measured and what is invented, and say so in the panel.

**Add a galaxy with a shape of its own.** Add a line to `NEAR_GALAXIES` in `data/galaxies.js` with its source, then run `tools/data/pack-galaxies.js`, which takes its point out of the web of galaxies. `astro/cosmos.js` turns redshifts into distances and light travel times; `tests/universe.test.js` compares them with published values.

**Change the ride.** `deep/play.js` flies from station to station with the same flights as the buttons and hands over the controls at any touch. New stations are part of it by themselves. Give a station `needs` if it should wait for its data.

**Add data.** Write a script in `tools/data/` that makes the packed file from the original, and say at the top where the original comes from. Check its license and list it in [CREDITS.md](../CREDITS.md). Data limited to non-commercial use cannot go in, because everyone may use this project for anything.
