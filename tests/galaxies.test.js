// The web of galaxies and the galaxies next door, against landmarks known from the literature.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { comoving, posture, unpackGalaxies } from '../site/js/astro/cosmos.js';
import { DEG, eqToEcl } from '../site/js/core/constants.js';
import { CLUSTERS, NEAR_GALAXIES, VIRGO } from '../site/js/data/galaxies.js';

const file = await readFile(new URL('../site/data/deep-galaxies.b64', import.meta.url), 'utf8');
const parts = unpackGalaxies(Buffer.from(file, 'base64')),
  [close, bright, red, quasars] = parts;
const unit = ({ ra, dec }) =>
  eqToEcl([Math.cos(dec * DEG) * Math.cos(ra * DEG), Math.cos(dec * DEG) * Math.sin(ra * DEG), Math.sin(dec * DEG)]);
// The poles of the Earth and of the galaxy, as directions.
const NORTH = unit({ ra: 0, dec: 90 }),
  GALAXY = unit({ ra: 192.859, dec: 27.128 });
const dot = (p, i, v) => p[i] * v[0] + p[i + 1] * v[1] + p[i + 2] * v[2];
const far = (p, i) => Math.hypot(p[i], p[i + 1], p[i + 2]);
const share = (p, test) => {
  let n = 0;
  for (let i = 0; i < p.length; i += 3) if (test(i)) n++;
  return n / (p.length / 3);
};
const range = (p, from, to) => {
  const d = Float64Array.from({ length: p.length / 3 }, (_, i) => far(p, 3 * i)).sort();
  return [d[Math.floor(from * d.length)], d[Math.floor(to * d.length)]];
};

test('all four parts are there, and every galaxy has a place', () => {
  assert.deepEqual(
    parts.map((p) => p.length / 3),
    [43442, 90000, 60000, 45000],
  );
  for (const p of parts) assert.ok(p.every(Number.isFinite));
});
test('each survey reaches as far as it should', () => {
  assert.ok(range(close, 0.5, 0.95)[1] < comoving(0.06), '2MRS ends within redshift 0.06');
  const within = (p, a, b, name) => {
    const [lo, hi] = range(p, 0.001, 0.999);
    assert.ok(lo > comoving(a) * 0.99 && hi < comoving(b) * 1.01, `${name}: ${lo.toFixed(0)} to ${hi.toFixed(0)} Mpc`);
  };
  within(bright, 0.1, 0.4, 'bright galaxies');
  within(red, 0.4, 1.1, 'red galaxies');
  within(quasars, 0.8, 3.5, 'quasars');
});
test('sizes are those of galaxies', () => {
  const s = close.sizes.slice().sort();
  assert.equal(s.length, 43442);
  assert.ok(s[0] > 0 && s[21721] > 5 && s[21721] < 15 && s[43400] < 60, `${s[0]}, ${s[21721]}, ${s[43400]} kpc`);
});
test('clusters stand where they were found', () => {
  for (const c of CLUSTERS) {
    const mpc = c.mpc ?? comoving(c.z),
      v = unit(c),
      wide = Math.max(3, 0.05 * mpc); // Mpc across the line of sight
    let inside = 0,
      shell = 0;
    for (let i = 0; i < close.length; i += 3) {
      const d = far(close, i);
      if (Math.abs(d / mpc - 1) > 0.12) continue;
      shell++;
      if (Math.acos(Math.min(1, dot(close, i, v) / d)) * mpc < wide) inside++;
    }
    const usual = (shell * (1 - Math.cos(wide / mpc))) / 2;
    assert.ok(inside > 6 * usual, `${c.name}: ${inside} galaxies, ${usual.toFixed(1)} would be usual`);
  }
});
test('the Virgo cluster is no streak pointing at us', () => {
  const v = unit(VIRGO),
    along = [],
    across = [];
  for (let i = 0; i < close.length; i += 3) {
    const d = far(close, i),
      a = dot(close, i, v);
    if (Math.acos(Math.min(1, a / d)) > VIRGO.degrees * DEG || Math.abs(d - VIRGO.mpc) > 4) continue;
    along.push(a - VIRGO.mpc);
    across.push(Math.sqrt((d * d - a * a) / 2));
  }
  const rms = (l) => Math.sqrt(l.reduce((s, x) => s + x * x, 0) / l.length);
  assert.ok(along.length > 180, `${along.length} members`);
  assert.ok(rms(along) / rms(across) > 0.7 && rms(along) / rms(across) < 1.4, `${rms(along)} by ${rms(across)}`);
});
test('where our own galaxy hides the view, and where nobody looked, it stays empty', () => {
  // An even sky would have 8.7% within 5 degrees of the Milky Way.
  const hidden = share(close, (i) => Math.abs(dot(close, i, GALAXY) / far(close, i)) < Math.sin(5 * DEG));
  assert.ok(hidden < 0.02, `${(100 * hidden).toFixed(1)}% behind the Milky Way`);
  for (const p of [bright, red, quasars]) {
    assert.equal(
      share(p, (i) => dot(p, i, NORTH) / far(p, i) < Math.sin(-35 * DEG)),
      0,
      'DESI stands in the north',
    );
    assert.ok(share(p, (i) => Math.abs(dot(p, i, GALAXY) / far(p, i)) < Math.sin(15 * DEG)) < 0.01);
  }
});
test('half of the file shows the same picture', () => {
  for (const p of parts) {
    const half = p.subarray(0, 3 * Math.ceil(p.length / 6)),
      north = (q) => share(q, (i) => q[i + 2] > 0);
    assert.ok(Math.abs(north(half) - north(p)) < 0.01);
    assert.ok(Math.abs(range(half, 0.5, 0.5)[0] / range(p, 0.5, 0.5)[0] - 1) < 0.01);
  }
});
test('the galaxies next door are complete and not drawn twice', () => {
  assert.equal(NEAR_GALAXIES.length, 56);
  assert.equal(new Set(NEAR_GALAXIES.map((g) => g.name)).size, 56);
  for (const g of NEAR_GALAXIES) {
    const what = JSON.stringify(g);
    assert.ok(g.ra >= 0 && g.ra < 360 && Math.abs(g.dec) <= 90, what);
    assert.ok(g.mpc > 0.04 && g.mpc < 17 && g.size > 4 && g.axes > 0.1 && g.axes <= 1, what);
    assert.ok(g.tilt >= 0 && g.tilt <= 90 && g.turn >= 0 && g.turn < 180, what);
    assert.ok(g.mag < -14 && g.mag > -22.5, what);
    const v = unit(g);
    for (let i = 0; i < close.length; i += 3) {
      const d = far(close, i);
      assert.ok(d > 30 || dot(close, i, v) / d < Math.cos(0.05 * DEG), `${g.name} is also in the web`);
    }
  }
});
test('Andromeda is as large and as far as the books say', () => {
  const g = NEAR_GALAXIES.find((x) => x.name === 'Andromeda');
  assert.equal((g.mpc * 3.2616).toFixed(1), '2.5', 'million light-years');
  const kpc = g.mpc * 1000 * (g.size / 60) * DEG;
  assert.ok(kpc > 38 && kpc < 48, `${kpc.toFixed(0)} kpc across`);
});
test('a galaxy lies in space the way it is seen from here', () => {
  const g = NEAR_GALAXIES.find((x) => x.name === 'Andromeda'),
    { normal, along } = posture(g),
    s = unit(g),
    d3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    toward = (ra, dec) => {
      const v = unit({ ra: g.ra + ra, dec: g.dec + dec }).map((x, i) => x - s[i]);
      return v.map((x) => x / Math.hypot(...v));
    },
    north = toward(0, 0.01),
    east = toward(0.01, 0);
  assert.ok(Math.abs(Math.hypot(...normal) - 1) < 1e-9 && Math.abs(Math.hypot(...along) - 1) < 1e-9);
  assert.ok(Math.abs(d3(normal, along)) < 1e-9 && Math.abs(d3(along, s)) < 1e-9, 'the long axis lies across the view');
  assert.ok(Math.abs(Math.abs(d3(normal, s)) - Math.cos(g.tilt * DEG)) < 1e-6, 'tilt');
  assert.ok(Math.abs(Math.atan2(d3(along, east), d3(along, north)) / DEG - g.turn) < 0.05, 'turn, north through east');
  // A point of its disk toward the northwest is nearer to us: the side whose dust lanes stand out.
  const inDisk = [0, 1, 2].map(
      (i) => normal[(i + 1) % 3] * along[(i + 2) % 3] - normal[(i + 2) % 3] * along[(i + 1) % 3],
    ),
    sign = Math.sign(d3(inDisk, north) - d3(inDisk, east));
  assert.ok(sign * d3(inDisk, s) < 0, 'the northwest side is the near one');
});
