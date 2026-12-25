# Contributing

Thank you for helping. For a bug, open an issue with your browser, your device and the date shown on the clock. For anything larger than a small fix, open an issue first so we can agree on the approach.

## Working on the code

```
npm install       # development tools only
npm start         # http://localhost:8765, reload the page to see a change
npm test          # accuracy tests, a few seconds
npm run test:browser   # plays every event in Chrome or Edge, then acts as a phone, about a minute
npm run format
```

The site is plain JavaScript modules with no build step. [docs/architecture.md](docs/architecture.md) shows how the parts work together, with recipes for adding a world, an event, a stop or a star station.

| Folder in `site/js/` | What it holds |
| --- | --- |
| `core/` | Constants, shared state, number formats, file loading |
| `data/` | Facts about each body, the list of events, and the stories of famous places and landing sites |
| `astro/` | Where everything is: orbits, spacecraft, and the sky from a place on Earth. No graphics, so tests can run it |
| `render/` | The renderer, map loading, painted surfaces and shaders. `detail.js` streams in the sharper maps, `quality.js` adjusts the resolution to the device |
| `scene/` | Builds the bodies, belts, stars, spacecraft and comets |
| `view/` | Camera, labels, names on the ground, picking, gestures, and what changes every frame |
| `ground/` | The sky from your city |
| `stand/` | Standing at a stop on the Moon or Mars |
| `deep/` | The journey outward: the stars around the Sun, and the stations on the way |
| `ui/` | Panels, events, controls, the tour and links. `sheet.js` arranges the panels on phones and tablets |

Recordings are listed in `data/sounds.js` and played by `ui/sound.js`. Only real recordings go in, with a source, and signals that were made audible say so.

The maps in `site/maps/` that need more than a resize are made by the scripts in `tools/data/`; each one says at the top where its input comes from. After changing a map, run `pack-previews.js` to renew its small copy.

Below 1180 px the page uses its layout for phones and tablets. The limits are in `core/layout.js` and `style.css`; keep them the same. Something new that floats over the scene can stay clear of the bars and the info sheet with the CSS lengths `--free-top` and `--free-bottom`.

## Ground rules

- **Accuracy first.** Changes to `astro/` need a test against a published source. Never raise a test's limit to make it pass.
- **Say what is invented.** Anything painted or guessed is described as such in `SURFACES` in `site/js/data/bodies.js`.
- **Check the license** of any map or data you add, and list it in [CREDITS.md](CREDITS.md).

## Conventions

- Distances are in kilometers or AU, angles in degrees unless a name says otherwise.
- Time is `state.days`: UTC days since 2000-01-01 12:00. `toTDB()` converts to the time scale JPL uses.
- Positions are ecliptic J2000. `eclToThree()` converts them to the 3D scene.
