// Which side of every world faces us, and which faces the Sun, against JPL Horizons.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { C_KM_S, DEG, eqToEcl, wrapDeg } from '../site/js/core/constants.js';
import { MOON_DEFS, PLANET_DEFS } from '../site/js/data/bodies.js';
import { bodyKm, lunarOrientation, moonAxes, poleAt, spinAngle, toTDB } from '../site/js/astro/orbits.js';

const JPL = JSON.parse(await readFile(new URL('./reference/rotation.json', import.meta.url), 'utf8'));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => v.map((x) => x / Math.hypot(...v));
const poleOf = (ra, dec) => eqToEcl([Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)]);

// North pole N and the direction X of longitude 0, as the page turns its globes.
function axes(id, d) {
  if (MOON_DEFS.some((m) => m.id === id) && id !== 'moon') return moonAxes(id, d);
  const { pole } = PLANET_DEFS.find((p) => p.id === id) || {},
    [ra, dec, w] = pole ? poleAt(pole, d) : lunarOrientation(d),
    W = pole ? spinAngle(pole, d) : w * DEG,
    N = poleOf(ra * DEG, dec * DEG),
    Q = eqToEcl([-Math.sin(ra * DEG), Math.cos(ra * DEG), 0]),
    R = cross(N, Q);
  return { N, X: Q.map((q, i) => q * Math.cos(W) + R[i] * Math.sin(W)) };
}
// Longitude and latitude on the globe that lie in a direction.
function under({ N, X }, v, flat) {
  const u = unit(v);
  return [
    Math.atan2(dot(u, cross(N, X)), dot(u, X)) / DEG,
    Math.atan(Math.tan(Math.asin(dot(u, N))) / (1 - flat) ** 2) / DEG,
  ];
}
const gap = ([l1, b1], [l2, b2]) => Math.hypot(wrapDeg(l1 - l2) * Math.cos(b2 * DEG), b1 - b2);

// Largest error in degrees. Planets and our Moon turn by the same IAU formulas as JPL's. The other moons here simply
// keep facing their planet: the IAU formulas of a few drift away from that, and for Mimas and Iapetus only the years of
// the Cassini mission are compared.
const limit = (id) => (id === 'vesta' ? 0.2 : id === 'moon' || PLANET_DEFS.some((p) => p.id === id) ? 0.02 : 1.2);

for (const [id, { flat, rows }] of Object.entries(JPL.worlds))
  test(`${id} shows the right side`, () => {
    for (const [utc, lon, lat, sunLon, sunLat, angle, lit] of rows) {
      const d = toTDB(utc),
        earth = bodyKm('earth', d);
      let t = d,
        v;
      for (let k = 0; k < 3; k++) {
        v = bodyKm(id, t).map((x, i) => x - earth[i]);
        t = d - Math.hypot(...v) / C_KM_S / 86400;
      }
      const a = axes(id, t),
        sun = bodyKm(id, t).map((x) => -x),
        away = v.map((x) => -x);
      const noon = gap(under(a, sun, flat), [sunLon, sunLat]);
      assert.ok(noon < limit(id), `under the Sun: ${noon.toFixed(3)}° off at day ${utc}`);
      // Horizons treats the disk of a lumpy body differently, so there the Sun has to do.
      if (!['phobos', 'deimos', 'vesta'].includes(id)) {
        const middle = gap(under(a, away, flat), [lon, lat]);
        assert.ok(middle < limit(id), `middle of the disk: ${middle.toFixed(3)}° off at day ${utc}`);
      }
      // The angle of the pole on the sky, from the Earth's own north.
      const look = unit(v),
        north = poleOf(...poleAt(PLANET_DEFS.find((p) => p.id === 'earth').pole, d).map((x) => x * DEG)),
        east = unit(cross(north, look)),
        up = cross(look, east),
        turned = Math.atan2(dot(a.N, east), dot(a.N, up)) / DEG;
      const tilt = Math.abs(wrapDeg(turned - angle)) * Math.cos(lat * DEG); // hardly matters when the pole faces us
      assert.ok(tilt < Math.max(limit(id), 0.1), `pole: ${tilt.toFixed(3)}° off at day ${utc}`);
      const share = 50 * (1 + dot(unit(sun), unit(away)));
      assert.ok(Math.abs(share - lit) < 0.05, `${share.toFixed(2)}% lit, not ${lit}%`);
    }
  });
