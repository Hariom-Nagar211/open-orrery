// Makes site/data/asteroids.b64 and asteroid-names.txt: orbit, size, brightness, rotation and type of the main-belt
// asteroids brighter than absolute magnitude 15 (mostly 3 km and larger), and takes them out of small-bodies.json.
// Input: the answer of JPL's Small-Body Database (about 14 MB) to
//   https://ssd-api.jpl.nasa.gov/sbdb_query.api?sb-class=MBA,IMB,OMB&full-prec=1&sb-cdata={"AND":["H|LT|15"]}
//     &fields=spkid,full_name,name,pdes,epoch,H,G,diameter,albedo,rot_per,spec_B,spec_T,a,e,i,om,w,ma
// Usage: node tools/data/pack-asteroids.js <file.json> [--try N]     (--try: only N of them, shows the errors, writes nothing)
//
// JPL gives each orbit for one day in 2026, which is stored as it is. This program then follows every asteroid from 1900 to
// 2100 under the pull of the planets (site/js/astro/pull.js) and stores how far they move it along its orbit.
import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import {
  EPOCH,
  ROW,
  SPAN,
  STEP,
  asteroidAt,
  onOrbit,
  toLog,
  typeOf,
  unpackBelt,
} from '../../site/js/astro/asteroids.js';
import { DAYS, GAUSS, MU, PLANETS, planetsAt, step } from '../../site/js/astro/pull.js';
import { DEG, TAU, clamp } from '../../site/js/core/constants.js';

const EVERY = 29; // steps between two samples, 145 days: no simple fraction of a planet's year

async function main() {
  const file = process.argv[2],
    some = process.argv[3] === '--try' ? +process.argv[4] : 0;
  const { fields, data } = JSON.parse(readFileSync(file, 'utf8')),
    at = Object.fromEntries(fields.map((f, i) => [f, i]));
  // Vesta and Ceres are worlds of their own here. Those without a number were seen too briefly to know where they are now.
  let rows = data
    .filter((r) => +r[at.spkid] < 50000000 && !['1', '4'].includes(r[at.pdes]) && +r[at.epoch] - 2451545 === EPOCH)
    .sort((x, y) => x[at.pdes] - y[at.pdes]);
  console.log(`${rows.length} of ${data.length} asteroids`);
  if (some) rows = rows.filter((_, i) => i % Math.ceil(rows.length / some) === 0);

  // a, h, k, p, q and the mean longitude at the epoch, see onOrbit().
  const n = rows.length,
    start = new Float64Array(new SharedArrayBuffer(48 * n)),
    drifts = new Float64Array(new SharedArrayBuffer(32 * n)),
    next = new Int32Array(new SharedArrayBuffer(4));
  rows.forEach((r, i) => {
    const [a, e] = [+r[at.a], +r[at.e]],
      [I, O, w, M] = ['i', 'om', 'w', 'ma'].map((k) => +r[at[k]] * DEG),
      t = Math.tan(I / 2);
    start.set([a, e * Math.sin(w + O), e * Math.cos(w + O), t * Math.sin(O), t * Math.cos(O), M + w + O], 6 * i);
  });
  const planets = SPAN.map((end) => {
      const steps = Math.ceil(Math.abs(end) / DAYS / EVERY) * EVERY,
        size = 3 * PLANETS,
        t = new Float64Array(new SharedArrayBuffer(8 * size * steps));
      for (let s = 0; s < steps; s++)
        planetsAt(EPOCH + Math.sign(end) * DAYS * (s + 0.5), t.subarray(size * s, size * (s + 1)));
      return t;
    }),
    t0 = Date.now();
  await Promise.all(
    Array.from({ length: Math.max(1, availableParallelism() - 4) }, () => {
      const w = new Worker(new URL(import.meta.url), { workerData: { start, drifts, next, planets, n } });
      return new Promise((ok, bad) => w.on('error', bad).on('exit', ok));
    }),
  );
  console.log(`simulated in ${((Date.now() - t0) / 1000).toFixed(0)} s`);

  const out = new DataView(new ArrayBuffer(ROW * n));
  let cut = 0;
  rows.forEach((r, i) => {
    const el = start.subarray(6 * i, 6 * i + 6),
      p = ROW * i;
    out.setFloat32(p, el[0], true);
    out.setUint32(p + 4, Math.round(((((el[5] % TAU) + TAU) % TAU) / TAU) * 2 ** 32) % 2 ** 32, true);
    for (let k = 0; k < 4; k++) {
      const x = Math.round(el[1 + k] / STEP.tilt),
        y = Math.round(drifts[4 * i + k] / STEP.drift);
      out.setUint16(p + 8 + 3 * k, x & 65535, true);
      out.setInt8(p + 10 + 3 * k, x >> 16);
      if (Math.abs(y) > 32767) cut++;
      out.setInt16(p + 20 + 2 * k, clamp(y, -32767, 32767), true);
    }
    const number = +r[at.pdes];
    out.setUint16(p + 28, number % 65536, true);
    out.setUint8(p + 30, Math.floor(number / 65536));
    out.setUint8(p + 31, typeOf(r[at.spec_B], r[at.spec_T]));
    out.setUint8(p + 32, clamp(Math.round(r[at.H] * 16), 0, 255));
    out.setUint8(p + 33, r[at.albedo] ? clamp(Math.round(r[at.albedo] * 250), 1, 255) : 0);
    out.setUint16(p + 34, toLog(+r[at.diameter]), true);
    out.setUint16(p + 36, toLog(+r[at.rot_per]), true);
  });
  console.log(`${cut} drift numbers did not fit into two bytes`);
  const bytes = new Uint8Array(out.buffer),
    names = rows.map((r) => r[at.name] || '').join('\n');
  check(unpackBelt(bytes, names), start, planets, n);
  if (some) return;

  const folder = new URL('../../site/data/', import.meta.url);
  writeFileSync(new URL('asteroids.b64', folder), Buffer.from(bytes).toString('base64') + '\n');
  writeFileSync(new URL('asteroid-names.txt', folder), names.trimEnd() + '\n');
  const old = new URL('small-bodies.json', folder),
    small = JSON.parse(readFileSync(old, 'utf8'));
  if (small.counts.main) {
    small.data = Buffer.from(small.data, 'base64')
      .subarray(24 * small.counts.main)
      .toString('base64');
    delete small.counts.main;
    writeFileSync(old, JSON.stringify(small));
  }
}

function work({ start, drifts, next, planets, n }) {
  for (let i; (i = Atomics.add(next, 0, 1)) < n;) {
    const el = start.subarray(6 * i, 6 * i + 6);
    drifts.set(drift(el, follow(el, planets)), 4 * i);
  }
  parentPort.close();
}

// Days since the epoch, position and mean longitude of the asteroid every 145 days.
function follow(el, planets) {
  const samples = [];
  for (const [side, table] of planets.entries()) {
    const dt = side ? DAYS : -DAYS,
      s = onOrbit(...el, new Float64Array(6)),
      size = 3 * PLANETS;
    for (let j = 1; j * size <= table.length; j++) {
      step(s, dt, table, size * (j - 1));
      if (j % EVERY === 0) samples.push([dt * j, s[0], s[1], s[2], longitude(s)]);
    }
  }
  return samples.sort((x, y) => x[0] - y[0]);
}
// Mean longitude from position and speed, the reverse of onOrbit().
function longitude([x, y, z, u, v, w]) {
  const r = Math.hypot(x, y, z),
    a = 1 / (2 / r - (u * u + v * v + w * w) / MU),
    N = [y * w - z * v, z * u - x * w, x * v - y * u],
    size = Math.hypot(...N),
    p = N[0] / (size + N[2]),
    q = -N[1] / (size + N[2]),
    W = 1 / (1 + p * p + q * q),
    f = [(1 - p * p + q * q) * W, 2 * p * q * W, -2 * p * W],
    g = [2 * p * q * W, (1 + p * p - q * q) * W, 2 * q * W],
    dot = (A, B) => A[0] * B[0] + A[1] * B[1] + A[2] * B[2],
    e = [(v * N[2] - w * N[1]) / MU - x / r, (w * N[0] - u * N[2]) / MU - y / r, (u * N[1] - v * N[0]) / MU - z / r],
    k = dot(e, f),
    h = dot(e, g),
    X = dot([x, y, z], f),
    Y = dot([x, y, z], g),
    root = Math.sqrt(1 - h * h - k * k),
    b = 1 / (1 + root),
    c = k + ((1 - k * k * b) * X - h * k * b * Y) / (a * root),
    s = h + ((1 - h * h * b) * Y - h * k * b * X) / (a * root);
  return Math.atan2(s, c) - k * s + h * c;
}

// How far the asteroid runs ahead of its orbit of 2026: the coefficients of T, T², T³ and T⁴ that fit best.
function drift(el, samples) {
  const n = GAUSS / Math.pow(Math.fround(el[0]), 1.5),
    ahead = new Float64Array(samples.length),
    now = samples.findIndex((s) => s[0] > 0);
  const unwind = (i, last) => {
    const x = samples[i][4] - el[5] - n * samples[i][0];
    return (ahead[i] = x + TAU * Math.round((last - x) / TAU));
  };
  for (let i = now, last = 0; i < samples.length; i++) last = unwind(i, last);
  for (let i = now - 1, last = 0; i >= 0; i--) last = unwind(i, last);
  const A = Array.from({ length: 4 }, () => new Float64Array(5));
  samples.forEach((s, i) => {
    const T = s[0] / 36525;
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) A[r][c] += T ** (r + c + 2);
      A[r][4] += T ** (r + 1) * ahead[i];
    }
  });
  for (let c = 0; c < 4; c++)
    // the matrix is symmetric and positive, so no swapping of rows is needed
    for (let r = 0; r < 4; r++) {
      const x = r === c ? 0 : A[r][c] / A[c][c];
      for (let k = c; k < 5; k++) A[r][k] -= x * A[c][k];
    }
  return A.map((row, r) => row[4] / row[r]);
}

// How far the dots are from the simulation, for some hundred asteroids.
function check(B, start, planets, n) {
  const all = [],
    soon = [];
  for (let i = 0; i < n; i += Math.ceil(n / 400))
    for (const [t, x, y, z] of follow(start.subarray(6 * i, 6 * i + 6), planets)) {
      const p = asteroidAt(B, i, EPOCH + t),
        off = Math.hypot(p[0] - x, p[1] - y, p[2] - z) / Math.hypot(x, y, z) / DEG;
      all.push(off);
      if (Math.abs(t) < 1000) soon.push(off);
    }
  for (const [what, list] of Object.entries({ '1900 to 2100': all, '2024 to 2029': soon })) {
    list.sort((x, y) => x - y);
    const part = (x) => list[Math.floor(x * (list.length - 1))].toFixed(2);
    console.log(
      `dots, ${what}: half are off by less than ${part(0.5)}°, 95% by less than ${part(0.95)}°, all by ${part(1)}°`,
    );
  }
}

if (isMainThread) await main();
else work(workerData);
