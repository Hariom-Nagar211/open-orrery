// Works out the light of the Martian sky and writes site/data/mars-sky.json.
//
// The sky of Mars is lit by dust. How a grain scatters light follows from its size and what it is made of (Mie theory):
//   grains with an effective radius of 1.4 µm and variance 0.35, feldspar with 3% hematite, which scatter and absorb
//   20.93 / 25.39 / 30.67 and 9.33 / 5.25 / 1.26 parts at 440 / 550 / 680 nm: Schneegans et al. 2024, Computer Graphics
//   Forum 43, https://doi.org/10.1111/cgf.15010, Table 1 and Figure 8, after Ehlers et al. 2014 and Shaposhnikov et al. 2018.
//   Dust thins out by a factor e every 11.1 km (Collienne et al. 2013). Seen straight up it takes away light with an optical
//   depth of 0.5, as on an ordinary day at the Pathfinder site (Tomasko et al. 1999, https://doi.org/10.1029/1998JE900016).
// Then light is followed from the eye back to the Sun, through the round layer of dust, over many bounces.
//
// Usage: node tools/data/mars-sky.js [paths per direction]
import { writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const WAVES = [0.68, 0.55, 0.44], // red, green, blue, in µm
  SCATTERED = [30.67, 25.39, 20.93],
  ABSORBED = [1.26, 5.25, 9.33],
  SOLID = 1.52, // refractive index of feldspar
  DEPTH = 0.5,
  LAYER = 11.1,
  R = 3389.5, // km
  TOP = 90,
  GROUND = [0.24, 0.13, 0.07]; // share of the light the soil gives back
const DEG = Math.PI / 180;
export const SUNS = [-9, -7, -5.5, -4, -3, -2, -1, 0, 1, 2, 3.5, 5, 7, 10, 15, 22, 30, 42, 58, 75, 90],
  UPS = 17, // directions from the horizon to straight up, and from the Sun's side to the far side, both squared
  SIDES = 17;
const ANGLES = 361; // every half degree

// One sphere: how much it scatters and takes away, and into which angles (Bohren & Huffman 1983, appendix A).
function mie(x, n, k, mus) {
  const stop = Math.ceil(x + 4 * Math.cbrt(x) + 2),
    mx = [n * x, k * x],
    N = Math.ceil(Math.max(stop, Math.hypot(...mx)) + 16),
    D = Array(N + 1).fill([0, 0]),
    div = (a, b) => {
      const s = b[0] * b[0] + b[1] * b[1];
      return [(a[0] * b[0] + a[1] * b[1]) / s, (a[1] * b[0] - a[0] * b[1]) / s];
    };
  for (let i = N; i > 0; i--) {
    const q = div([i, 0], mx),
      t = div([1, 0], [D[i][0] + q[0], D[i][1] + q[1]]);
    D[i - 1] = [q[0] - t[0], q[1] - t[1]];
  }
  let p0 = Math.cos(x),
    p1 = Math.sin(x),
    c0 = -Math.sin(x),
    c1 = Math.cos(x),
    ext = 0,
    sca = 0;
  const S1 = mus.map(() => [0, 0]),
    S2 = mus.map(() => [0, 0]),
    a0 = mus.map(() => 0),
    a1 = mus.map(() => 1);
  for (let i = 1; i <= stop; i++) {
    const p = ((2 * i - 1) * p1) / x - p0,
      c = ((2 * i - 1) * c1) / x - c0,
      part = (d) => {
        const t = [d[0] + i / x, d[1]];
        return div([t[0] * p - p1, t[1] * p], [t[0] * p - p1 + t[1] * c, t[1] * p - (t[0] * c - c1)]);
      },
      A = part(div(D[i], [n, k])),
      B = part([n * D[i][0] - k * D[i][1], n * D[i][1] + k * D[i][0]]),
      f = (2 * i + 1) / (i * (i + 1));
    ext += (2 * i + 1) * (A[0] + B[0]);
    sca += (2 * i + 1) * (A[0] ** 2 + A[1] ** 2 + B[0] ** 2 + B[1] ** 2);
    for (let j = 0; j < mus.length; j++) {
      const pi = a1[j],
        tau = i * mus[j] * pi - (i + 1) * a0[j];
      for (const q of [0, 1]) {
        S1[j][q] += f * (A[q] * pi + B[q] * tau);
        S2[j][q] += f * (A[q] * tau + B[q] * pi);
      }
      a1[j] = ((2 * i + 1) * mus[j] * pi - (i + 1) * a0[j]) / i;
      a0[j] = pi;
    }
    [p0, p1, c0, c1] = [p1, p, c1, c];
  }
  return { ext, sca, S: mus.map((_, j) => (S1[j][0] ** 2 + S1[j][1] ** 2 + S2[j][0] ** 2 + S2[j][1] ** 2) / 2) };
}
// Many sizes together. For a log-normal spread: effective variance = exp(s²) − 1, effective radius = median · exp(2.5 s²).
function dust(wave, k, mus) {
  const s2 = Math.log(1 + 0.35),
    middle = 1.4 * Math.exp(-2.5 * s2),
    S = mus.map(() => 0);
  let ext = 0,
    sca = 0;
  for (let i = 0; i < 120; i++) {
    const u = -3 + (i / 119) * 7.2, // in widths of the spread
      r = middle * Math.exp(u * Math.sqrt(s2)),
      m = mie((2 * Math.PI * r) / wave, SOLID, k, mus),
      w = Math.exp((-u * u) / 2);
    ext += w * m.ext;
    sca += w * m.sca;
    m.S.forEach((v, j) => (S[j] += w * v));
  }
  return { left: sca / ext, S };
}
function grains(c) {
  // How strongly the grains absorb, so that they give back the published share of the light.
  const want = SCATTERED[c] / (SCATTERED[c] + ABSORBED[c]);
  let a = 0,
    b = 0.05;
  for (let i = 0; i < 14; i++) {
    const m = (a + b) / 2;
    if (dust(WAVES[c], m, []).left > want) a = m;
    else b = m;
  }
  const mus = Array.from({ length: ANGLES }, (_, i) => Math.cos((i / (ANGLES - 1)) * Math.PI)),
    { S } = dust(WAVES[c], (a + b) / 2, mus);
  // A mean of 1 over all directions.
  let sum = 0;
  for (let i = 1; i < ANGLES; i++) sum += ((S[i] + S[i - 1]) / 2) * (mus[i - 1] - mus[i]);
  return { k: (a + b) / 2, left: want, phase: S.map((v) => (2 * v) / sum) };
}

// The same chances for all three colors, so that what is left of the randomness does not turn into colored patches.
let seed = 1;
function random() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
// Light that has bounced more than once changes slowly over the sky: a smooth surface through its logarithm takes the grain out.
function smoothed(list, D) {
  const legendre = (x) => {
      const p = [1, x];
      for (let n = 2; n <= D; n++) p.push(((2 * n - 1) * x * p[n - 1] - (n - 1) * p[n - 2]) / n);
      return p;
    },
    rows = [];
  for (let e = 0; e < UPS; e++)
    for (let z = 0; z < SIDES; z++) {
      const a = legendre((2 * e) / (UPS - 1) - 1),
        b = legendre(Math.cos(up(z, SIDES) * Math.PI)),
        r = [];
      for (let i = 0; i <= D; i++) for (let j = 0; i + j <= D; j++) r.push(a[i] * b[j]);
      rows.push(r);
    }
  const n = rows[0].length,
    mean = list.reduce((q, v) => q + v, 0) / list.length;
  let fit = list.map(() => Math.log(mean));
  // Rounds of a fit whose mean, not whose logarithm, follows the light: a few very bright paths carry much of it.
  for (let round = 0; round < 30; round++) {
    const y = fit.map((v, i) => v + Math.max(-1, Math.min(1.5, list[i] / Math.exp(v) - 1))),
      M = Array.from({ length: n }, (_, i) => [
        ...Array.from({ length: n }, (_, j) => rows.reduce((q, r) => q + r[i] * r[j], 0)),
        rows.reduce((q, r, k) => q + r[i] * y[k], 0),
      ]);
    for (let i = 0; i < n; i++) {
      let p = i;
      for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k;
      [M[i], M[p]] = [M[p], M[i]];
      for (let k = 0; k < n; k++) {
        if (k === i) continue;
        const q = M[k][i] / M[i][i];
        for (let j = i; j <= n; j++) M[k][j] -= q * M[i][j];
      }
    }
    fit = rows.map((r) => r.reduce((q, v, i) => q + (v * M[i][n]) / M[i][i], 0));
  }
  // Straight up is one direction, whatever the side.
  const top = fit.slice(-SIDES).reduce((q, v) => q + v, 0) / SIDES;
  let off = 0;
  fit.forEach((v, i) => (off += Math.abs(list[i] / Math.exp(v) - 1)));
  return { list: fit.map((v, i) => Math.exp(i >= fit.length - SIDES ? top : v)), off: off / fit.length };
}

const depthOf = (c) => (DEPTH * (SCATTERED[c] + ABSORBED[c])) / (SCATTERED[1] + ABSORBED[1]);
const up = (i, n) => (i / (n - 1)) ** 2;
function follow({ c, phase, left, suns, paths }) {
  const s0 = depthOf(c) / (LAYER * (1 - Math.exp(-TOP / LAYER))),
    dense = (h) => s0 * Math.exp(-h / LAYER),
    HS = 48,
    CS = 400;
  // What is left of sunlight at a height, by the cosine of the Sun's distance from straight up.
  const table = new Float32Array((HS + 1) * (CS + 1));
  const reach = (r, m, to) => -r * m + Math.sqrt(Math.max(0, r * r * (m * m - 1) + to * to));
  for (let i = 0; i <= HS; i++)
    for (let j = 0; j <= CS; j++) {
      const r = R + (i / HS) ** 2 * TOP + 1e-3,
        m = -0.35 + (1.35 * j) / CS;
      if (m < 0 && r * r * (1 - m * m) < R * R) continue; // the ground is in the way
      const L = reach(r, m, R + TOP);
      let t = 0;
      for (let q = 0; q < 200; q++) {
        const d = ((q + 0.5) / 200) * L;
        t += dense(Math.sqrt(r * r + d * d + 2 * r * d * m) - R);
      }
      table[i * (CS + 1) + j] = Math.exp((-t * L) / 200);
    }
  const sunlight = (h, m) => {
    const x = Math.sqrt(Math.min(1, Math.max(0, h / TOP))) * HS,
      y = Math.min(CS, Math.max(0, ((m + 0.35) / 1.35) * CS)),
      i = Math.min(HS - 1, x | 0),
      j = Math.min(CS - 1, y | 0),
      u = x - i,
      v = y - j,
      k = i * (CS + 1) + j;
    return (
      (table[k] * (1 - v) + table[k + 1] * v) * (1 - u) + (table[k + CS + 1] * (1 - v) + table[k + CS + 2] * v) * u
    );
  };
  const into = (m) => {
    const x = (Math.acos(Math.max(-1, Math.min(1, m))) / Math.PI) * (ANGLES - 1),
      i = Math.min(ANGLES - 2, x | 0);
    return phase[i] + (phase[i + 1] - phase[i]) * (x - i);
  };
  const sum = [0];
  for (let i = 1; i < ANGLES; i++) {
    const a = ((i - 1) / (ANGLES - 1)) * Math.PI,
      b = (i / (ANGLES - 1)) * Math.PI;
    sum.push(sum[i - 1] + ((phase[i] + phase[i - 1]) / 4) * (Math.cos(a) - Math.cos(b)));
  }
  const turn = () => {
    const u = random() * sum[ANGLES - 1];
    let a = 0,
      b = ANGLES - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (sum[m] > u) b = m;
      else a = m;
    }
    return Math.cos(((a + (u - sum[a]) / (sum[b] - sum[a] || 1)) / (ANGLES - 1)) * Math.PI);
  };
  const bend = (d, m) => {
    const f = random() * 2 * Math.PI,
      s = Math.sqrt(Math.max(0, 1 - m * m)),
      a = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    let u = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]];
    const l = Math.hypot(...u);
    u = u.map((x) => x / l);
    const w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
    return [0, 1, 2].map((i) => d[i] * m + s * (u[i] * Math.cos(f) + w[i] * Math.sin(f)));
  };
  const once = [],
    more = [];
  for (const alt of suns)
    for (let e = 0; e < UPS; e++)
      for (let z = 0; z < SIDES; z++) {
        const sun = [Math.cos(alt * DEG), 0, Math.sin(alt * DEG)],
          el = Math.max(0.05, up(e, UPS) * 90) * DEG,
          az = up(z, SIDES) * Math.PI,
          eye = [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)],
          L = reach(R, eye[2], R + TOP);
        let t = 0,
          first = 0;
        for (let q = 0; q < 160; q++) {
          const d = ((q + 0.5) / 160) ** 2 * L,
            w = ((2 * (q + 0.5)) / 160 / 160) * L,
            p = [d * eye[0], d * eye[1], R + d * eye[2]],
            r = Math.hypot(...p),
            b = dense(r - R) * w,
            m = (p[0] * sun[0] + p[2] * sun[2]) / r;
          first += (Math.exp(-t - b / 2) * b * left * sunlight(r - R, m)) / (4 * Math.PI);
          t += b;
        }
        once.push(first);
        let all = 0;
        seed = 1 + e * SIDES + z;
        for (let n = 0; n < paths; n++) {
          let p = [0, 0, R + 0.002],
            d = eye,
            w = 1,
            got = 0;
          for (let hop = 0; hop < 40; hop++) {
            // On to the next grain, in a layer that thins out upward.
            let r = Math.hypot(...p),
              down = false,
              out = false;
            for (;;) {
              const s = -Math.log(1 - random()) / s0,
                m = (p[0] * d[0] + p[1] * d[1] + p[2] * d[2]) / r,
                low = m < 0 && r * r * (1 - m * m) < R * R ? -r * m - Math.sqrt(R * R - r * r * (1 - m * m)) : Infinity;
              if (low < s) {
                p = p.map((x, i) => x + low * d[i]);
                down = true;
                break;
              }
              p = p.map((x, i) => x + s * d[i]);
              r = Math.hypot(...p);
              if (r > R + TOP) {
                out = true;
                break;
              }
              if (random() * s0 < dense(r - R)) break;
            }
            if (out) break;
            r = Math.hypot(...p);
            const m = (p[0] * sun[0] + p[2] * sun[2]) / r;
            if (down) {
              const n1 = p.map((x) => x / r);
              w *= GROUND[c];
              if (m > 0) got += (w * m * sunlight(0.001, m)) / Math.PI;
              const q = Math.sqrt(random());
              d = bend(n1, q);
              p = n1.map((x) => x * (R + 0.002));
            } else {
              w *= left;
              if (hop) got += (w * into(d[0] * sun[0] + d[2] * sun[2]) * sunlight(r - R, m)) / (4 * Math.PI);
              d = bend(d, turn());
            }
            if (w < 0.05) {
              if (random() < 0.5) break;
              w *= 2;
            }
          }
          all += got;
        }
        more.push(all / paths);
      }
  return { once, more };
}

if (!isMainThread) parentPort.postMessage(follow(workerData));
else {
  const paths = +process.argv[2] || 3000,
    kinds = [0, 1, 2].map(grains);
  console.log(
    'absorption index',
    kinds.map((g) => g.k.toFixed(4)).join(' '),
    'light sent straight on',
    kinds.map((g) => g.phase[0].toFixed(0)).join(' '),
  );
  const jobs = [];
  for (const c of [0, 1, 2])
    for (const s of SUNS) jobs.push({ c, suns: [s], ...kinds[c], paths: s < -2 ? 3 * paths : paths });
  const done = Array(jobs.length);
  let next = 0;
  const work = async () => {
    while (next < jobs.length) {
      const i = next++;
      done[i] = await new Promise((yes, no) =>
        new Worker(new URL(import.meta.url), { workerData: jobs[i] }).on('message', yes).on('error', no),
      );
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 3) }, work));
  // Green sets the pattern. Red and blue differ from it only slowly from one side of the sky to the other.
  const at = (c, i) => done[c * SUNS.length + i];
  SUNS.forEach((_, i) => {
    const green = smoothed(at(1, i).more, 8);
    done[i].off = green.off;
    for (const c of [0, 2])
      at(c, i).more = smoothed(
        at(c, i).more.map((v, k) => v / green.list[k]),
        3,
      ).list.map((v, k) => v * green.list[k]);
    at(1, i).more = green.list;
  });
  console.log(
    'grain taken out, by height of the Sun:',
    SUNS.map((v, i) => `${v}°: ${(100 * done[i].off).toFixed(0)}%`).join(', '),
  );
  const short = (v) => +v.toPrecision(3),
    of = (key) => [0, 1, 2].map((c) => done.filter((_, i) => jobs[i].c === c).flatMap((d) => d[key].map(short)));
  await writeFile(
    new URL('../../site/data/mars-sky.json', import.meta.url),
    JSON.stringify({
      about: 'Light of the Martian sky for sunlight of 1, red, green and blue. See tools/data/mars-sky.js.',
      suns: SUNS,
      ups: UPS,
      sides: SIDES,
      depth: [0, 1, 2].map((c) => short(depthOf(c))),
      phase: kinds.map((g) => g.phase.map(short)),
      once: of('once'),
      more: of('more'),
    }),
  );
}
