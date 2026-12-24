# Open Orrery

An accurate, interactive 3D model of the solar system that runs in your browser, built on NASA and JPL data.

![The solar system seen from above, with the planets on their orbits and the asteroid belt](docs/images/overview.jpg)

- **Fly to any world.** The Sun, all eight planets, Pluto, Ceres, Eris and Vesta, 15 moons, 22,800 real asteroids and Kuiper belt objects, and Halley's Comet.
- **Stand under your own sky.** Pick your city to see tonight's stars, planets and Moon, with real daylight, rise and set times, and upcoming eclipses.
- **Ride along.** Follow Voyager, Cassini, New Horizons, Juno and Webb on the paths they really flew.
- **Watch 27 events.** From the 1910 return of Halley's Comet to the 2027 total solar eclipse.
- **See the true scale.** One switch changes from a compressed view to real sizes and distances.

| Saturn | The evening sky from Delhi |
| --- | --- |
| ![Saturn and its rings with two moons](docs/images/saturn.jpg) | ![Constellations, the Moon and Saturn over the western horizon](docs/images/night.jpg) |

## Run it

You need [Node.js](https://nodejs.org) 22 or newer and a browser with WebGL 2.

```
git clone https://github.com/Hariom-Nagar211/open-orrery.git
cd open-orrery
npm start
```

Then open <http://localhost:8765>. There is nothing to install and no build step. The page loads Three.js from the internet.

### One file, no internet

`npm install` and then `npm run build` pack everything into `dist/open-orrery.html` (17 MB). Double-click it to open it, even offline.

## How accurate is it?

`npm test` compares the model with positions from JPL Horizons and times from the US Naval Observatory that were kept out of the fit.

| What | Largest error found |
| --- | --- |
| Earth's position (1900–2100) | 2 km |
| Mercury, Venus and Mars | 84 km |
| Jupiter to Pluto | 1,410 km |
| Our Moon | 0.4 km |
| Other moons, as seen from their planet | 0.23° |
| Spacecraft and Halley's Comet | 0.2% of their distance |
| Sun, Moon and planets in your sky | 0.007° |
| Sunrise, sunset, moonrise and moonset | 32 seconds |
| Start and end of solar eclipses | 6 seconds |

Outside 1900–2100 the planets fall back to simpler orbits and are less exact.

### What is real and what is painted

Most maps come from spacecraft. No complete color map was found for Saturn, Uranus, Neptune, Miranda, Titania, Oberon or Eris, so those surfaces are painted, and so are the Sun and the clouds of Venus, Earth and Titan. Some maps were black and white and have been tinted, and areas no spacecraft has photographed are filled in. The info panel of every body says which is which.

## Contributing

Bug reports, corrections and ideas are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how the code is laid out.

## License

The code is under the [MIT License](LICENSE). Maps and data have their own terms, listed in [CREDITS.md](CREDITS.md).

This project is not affiliated with or endorsed by NASA, JPL, ESA or USGS.
