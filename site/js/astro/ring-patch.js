/* =====================================================================
   A PATCH OF SATURN'S RINGS, piece by piece, without graphics
   A box that travels around Saturn with the ring. x points away from Saturn, y ahead, z north, all in meters and seconds.
   Three things move the pieces: Saturn's pull in this moving box (Hill's equations, solved exactly), the pull of the pieces
   on each other, and soft collisions. The box has endless copies around it. Copies farther out travel more slowly, so
   they slide past.
   Heavy pieces do all of this. Light ones are pulled and pushed by the heavy ones, but are too small to matter to them.
   ===================================================================== */
export const G = 6.6743e-11,
  GM = 3.7931206e16; // Saturn, m³/s²
export const orbitRate = (km) => Math.sqrt(GM / (km * 1000) ** 3); // radians per second

// Measured numbers of the four places. `q`: how much more small pieces there are (number ~ radius^-q); `least`, `most`: radii
// in meters; `mass`: kg per m², or `density` of the pieces in kg/m³ where the mass is not measured; `box`: meters; `orbits`: until it has settled.
// Sizes: Jerousek et al. 2016 (A, B) and 2020 (C, Cassini Division). The largest size is not measured well in A and B. With 3 m
// in B, clumps form as Cassini saw them there; with 5 m, which suits A, they hardly do.
export const PLACES = {
  c: { km: 84000, q: 3.16, least: 0.0041, most: 10, density: 300, box: 200, orbits: 80 },
  b: { km: 95000, q: 2.75, least: 0.01, most: 3, mass: 500, box: 120, orbits: 20 },
  division: { km: 119500, q: 3, least: 0.0041, most: 12, density: 200, box: 200, orbits: 100 },
  a: { km: 128000, q: 2.75, least: 0.01, most: 5, mass: 400, box: 160, orbits: 20 },
};
export const HEAVY = 0.5,
  LIGHT = 0.25; // smallest radii of the two kinds, m

// Pieces per m² with a radius between lo and hi, if all of them together stop light like `depth`.
const integral = (n, lo, hi) =>
  Math.abs(n + 1) < 1e-9 ? Math.log(hi / lo) : (hi ** (n + 1) - lo ** (n + 1)) / (n + 1);
export const scaleOf = (P, depth) => depth / (Math.PI * integral(2 - P.q, P.least, P.most));
export const countIn = (P, depth, lo, hi) => scaleOf(P, depth) * integral(-P.q, lo, hi);
export const depthIn = (P, depth, lo, hi) => scaleOf(P, depth) * Math.PI * integral(2 - P.q, lo, hi);
export const densityOf = (P, depth) =>
  P.density ?? P.mass / (scaleOf(P, depth) * ((4 * Math.PI) / 3) * integral(3 - P.q, P.least, P.most));
// Radii spread evenly over the law, so that a small box has its fair share of large pieces.
export function radii(P, n, lo, hi) {
  const p = 1 - P.q;
  return Float64Array.from({ length: n }, (_, i) => {
    const u = (i + 0.5) / n;
    return (lo ** p + u * (hi ** p - lo ** p)) ** (1 / p);
  });
}

// Ice bounces less the faster it hits: Bridges, Hatzes and Lin 1984, Nature 309, 333.
export const bounce = (v) => Math.min(1, 0.32 * Math.pow(Math.max(v, 1e-9) * 100, -0.234));

// s: { n, heavy, x, y, z, vx, vy, vz, r, m } with the heavy pieces first; W: orbit rate; L: box; t: seconds, for the copies.
export function makePatch(n, heavy, W, L) {
  const list = () => new Float64Array(n);
  return {
    n,
    heavy,
    W,
    L,
    t: 0,
    turn: 0,
    x: list(),
    y: list(),
    z: list(),
    vx: list(),
    vy: list(),
    vz: list(),
    r: list(),
    m: list(),
  };
}
const wrap = (v, L) => v - L * Math.round(v / L);
// How far the next copy outside has fallen behind by now.
export const slide = (s) => wrap(1.5 * s.W * s.L * s.t, s.L);

// Saturn's pull and the turning of the box, exactly, for dt seconds. Without anything else a piece stays on its orbit.
export function drift(s, dt) {
  const { W, L, x, y, z, vx, vy, vz } = s,
    a = W * dt,
    S = Math.sin(a),
    C = Math.cos(a);
  s.t += dt;
  const back = slide(s),
    slower = 1.5 * W * L;
  for (let i = 0; i < s.n; i++) {
    const X = x[i],
      Z = z[i],
      u = vx[i],
      v = vy[i],
      w = vz[i];
    x[i] = (4 - 3 * C) * X + (S / W) * u + ((2 * (1 - C)) / W) * v;
    y[i] += 6 * (S - a) * X - ((2 * (1 - C)) / W) * u + ((4 * S - 3 * a) / W) * v;
    vx[i] = 3 * W * S * X + C * u + 2 * S * v;
    vy[i] = -6 * W * (1 - C) * X - 2 * S * u + (4 * C - 3) * v;
    z[i] = C * Z + (S / W) * w;
    vz[i] = -W * S * Z + C * w;
    // Leaving on one side, a piece comes in on the other, as fast as its neighbors there.
    const k = Math.round(x[i] / L);
    if (k) {
      x[i] -= k * L;
      y[i] += k * back;
      vy[i] += k * slower;
    }
    y[i] -= L * Math.round(y[i] / L);
  }
}

// The pull of the heavy pieces, within half a box. The box is cut into square cells: pieces in cells nearby pull one by one,
// those farther away as one lump per cell, whose pull and its slope are worked out for the middle of each cell.
// Light pieces are looked at in turns, a part of them at a time.
const PARTS = 8,
  CELL = 8; // meters
// Written as a generator, so that a page can do it in small portions between two pictures.
function* pulling(s, dt) {
  const { n, heavy, L, x, y, z, vx, vy, vz, r, m } = s,
    side = Math.floor(L / CELL),
    size = L / side,
    all = side * side,
    back = slide(s),
    g = G * dt,
    half = L / 2;
  const c = (s.cells ||= {
    of: new Int32Array(n),
    start: new Int32Array(all + 1),
    list: new Int32Array(heavy),
    lump: new Float64Array(4 * all), // mass and its middle
    field: new Float64Array(9 * all), // pull at the middle of the cell, then its slope: xx yy zz xy xz yz
    near: new Int32Array(40 * all), // cell, and which copy of it: 3 × (copy in x + 1)
    nears: new Int32Array(all),
  });
  const { of, start, list, lump, field, near, nears } = c,
    at = (v) => Math.min(side - 1, Math.max(0, Math.floor((v + half) / size)));
  start.fill(0);
  lump.fill(0);
  field.fill(0);
  for (let i = 0; i < n; i++) {
    const k = (of[i] = at(x[i]) * side + at(y[i]));
    if (i >= heavy) continue;
    start[k + 1]++;
    lump[4 * k] += m[i];
    lump[4 * k + 1] += m[i] * x[i];
    lump[4 * k + 2] += m[i] * y[i];
    lump[4 * k + 3] += m[i] * z[i];
  }
  for (let k = 0; k < all; k++) start[k + 1] += start[k];
  const fill = start.slice();
  for (let i = 0; i < heavy; i++) list[fill[of[i]]++] = i;
  for (let k = 0; k < all; k++) if (lump[4 * k]) for (let e = 1; e < 4; e++) lump[4 * k + e] /= lump[4 * k];

  for (let k = 0; k < all; k++) {
    if (k % 16 === 15) yield;
    const kx = Math.floor(k / side),
      ky = k % side,
      X = (kx + 0.5) * size - half,
      Y = (ky + 0.5) * size - half,
      F = 9 * k;
    nears[k] = 0;
    for (let q = 0; q < all; q++) {
      const M = lump[4 * q];
      if (!M) continue;
      let gx = Math.floor(q / side) - kx,
        gy = (q % side) - ky,
        copy = 0;
      if (gx > side / 2) copy = -1;
      else if (gx < -side / 2) copy = 1;
      gx += copy * side;
      gy = wrap(gy - (copy * back) / size, side);
      if (Math.abs(gx) < 2.4 && Math.abs(gy) < 2.4) {
        near[40 * k + nears[k]++] = 3 * q + copy + 1;
        continue;
      }
      if (gx * gx + gy * gy > (side * side) / 4) continue;
      const dx = lump[4 * q + 1] + copy * L - X,
        dy = wrap(lump[4 * q + 2] - copy * back - Y, L),
        dz = lump[4 * q + 3],
        d2 = dx * dx + dy * dy + dz * dz,
        f = M / (d2 * Math.sqrt(d2)),
        t = (3 * f) / d2;
      field[F] += f * dx;
      field[F + 1] += f * dy;
      field[F + 2] += f * dz;
      field[F + 3] += t * dx * dx - f;
      field[F + 4] += t * dy * dy - f;
      field[F + 5] += t * dz * dz - f;
      field[F + 6] += t * dx * dy;
      field[F + 7] += t * dx * dz;
      field[F + 8] += t * dy * dz;
    }
  }
  const one = (i, h) => {
    const k = of[i],
      F = 9 * k,
      X = x[i],
      Y = y[i],
      Z = z[i],
      R = r[i],
      ux = X - ((Math.floor(k / side) + 0.5) * size - half),
      uy = Y - (((k % side) + 0.5) * size - half);
    let fx = field[F] + field[F + 3] * ux + field[F + 6] * uy + field[F + 7] * Z,
      fy = field[F + 1] + field[F + 6] * ux + field[F + 4] * uy + field[F + 8] * Z,
      fz = field[F + 2] + field[F + 7] * ux + field[F + 8] * uy + field[F + 5] * Z;
    for (let e = 40 * k, end = e + nears[k]; e < end; e++) {
      const q = Math.floor(near[e] / 3),
        copy = (near[e] % 3) - 1,
        ox = copy * L - X,
        oy = -copy * back - Y;
      for (let a = start[q]; a < start[q + 1]; a++) {
        const j = list[a];
        if (j === i) continue;
        const dx = x[j] + ox,
          dy = wrap(y[j] + oy, L),
          dz = z[j] - Z,
          d = dx * dx + dy * dy + dz * dz,
          close = R + r[j],
          d2 = d < close * close ? close * close : d, // touching: no stronger than at the surface
          f = m[j] / (d2 * Math.sqrt(d2));
        fx += f * dx;
        fy += f * dy;
        fz += f * dz;
      }
    }
    vx[i] += h * fx;
    vy[i] += h * fy;
    vz[i] += h * fz;
  };
  for (let i = 0; i < heavy; i++) {
    one(i, g);
    if (i % 64 === 63) yield;
  }
  for (let i = heavy + (s.turn++ % PARTS), k = 1; i < n; i += PARTS, k++) {
    one(i, PARTS * g);
    if (k % 64 === 0) yield;
  }
}
export function pull(s, dt) {
  for (const _ of pulling(s, dt));
}

// Collisions. Two that overlap and still approach bounce off each other; a gentle push parts those that rest together.
export function collide(s, dt) {
  const { n, heavy, L, W, x, y, z, vx, vy, vz, r, m } = s,
    widest = 2 * r.reduce((a, b) => Math.max(a, b), 0),
    cells = Math.max(3, Math.floor(L / Math.max(widest, L / 64))),
    size = L / cells,
    back = slide(s),
    slower = 1.5 * W * L,
    first = new Int32Array(cells * cells).fill(-1),
    next = new Int32Array(heavy);
  const at = (v) => Math.min(cells - 1, Math.max(0, Math.floor((v + L / 2) / size)));
  for (let i = 0; i < heavy; i++) {
    const c = at(x[i]) * cells + at(y[i]);
    next[i] = first[c];
    first[c] = i;
  }
  let hits = 0;
  for (let i = 0; i < n; i++) {
    const light = i >= heavy,
      cx = Math.floor((x[i] + L / 2) / size);
    for (let a = cx - 1; a <= cx + 1; a++) {
      const k = a < 0 ? -1 : a >= cells ? 1 : 0, // in the copy inside or outside
        Y = y[i] + k * back, // where this piece stands as seen from that copy
        cy = Math.floor((wrap(Y, L) + L / 2) / size),
        row = (a - k * cells) * cells;
      for (let b = cy - 1; b <= cy + 1; b++) {
        for (let j = first[row + ((b + cells) % cells)]; j >= 0; j = next[j]) {
          if (!light && j <= i) continue;
          const dx = x[j] + k * L - x[i],
            dy = wrap(y[j] - Y, L),
            dz = z[j] - z[i],
            reach = r[i] + r[j],
            d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= reach * reach || d2 === 0) continue;
          const d = Math.sqrt(d2),
            nx = dx / d,
            ny = dy / d,
            nz = dz / d,
            v = (vx[j] - vx[i]) * nx + (vy[j] - k * slower - vy[i]) * ny + (vz[j] - vz[i]) * nz,
            part = Math.min(0.1 * (reach - d), 0.02 * Math.min(r[i], r[j])) / dt, // speed that ends the overlap
            want = Math.max(v < 0 ? -v * bounce(-v) : v, part);
          if (want <= v) continue;
          const J = want - v,
            wi = light ? 1 : m[j] / (m[i] + m[j]),
            wj = light ? 0 : 1 - wi;
          vx[i] -= J * wi * nx;
          vy[i] -= J * wi * ny;
          vz[i] -= J * wi * nz;
          vx[j] += J * wj * nx;
          vy[j] += J * wj * ny;
          vz[j] += J * wj * nz;
          hits++;
        }
      }
    }
  }
  return hits;
}
export function* stepping(s, dt) {
  drift(s, dt / 2);
  yield* pulling(s, dt);
  yield;
  collide(s, dt);
  drift(s, dt / 2);
}
export function step(s, dt) {
  for (const _ of stepping(s, dt));
}

// A fresh patch: everything at random places, on calm orbits. `random` gives numbers from 0 to 1.
export function scatter(P, depth, random) {
  const W = orbitRate(P.km),
    L = P.box,
    area = L * L,
    big = radii(P, Math.round(area * countIn(P, depth, HEAVY, P.most)), HEAVY, P.most).sort((a, b) => b - a),
    small = radii(P, Math.round(area * countIn(P, depth, LIGHT, HEAVY)), LIGHT, HEAVY),
    s = makePatch(big.length + small.length, big.length, W, L),
    density = densityOf(P, depth);
  s.r.set(big);
  s.r.set(small, big.length);
  const bell = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  for (let i = 0; i < s.n; i++) {
    s.x[i] = (random() - 0.5) * L;
    s.y[i] = (random() - 0.5) * L;
    s.z[i] = 2.5 * bell();
    s.vx[i] = 0.001 * bell();
    s.vy[i] = -1.5 * W * s.x[i] + 0.001 * bell();
    s.m[i] = i < s.heavy ? ((4 * Math.PI) / 3) * density * s.r[i] ** 3 : 0;
  }
  return s;
}

export const STEPS = 300; // in one orbit

// ---------- How a patch looks as a whole, to compare it with Cassini ----------
export function patchReport(s) {
  const { heavy, L, W, x, y, z, vx, vy, vz, m } = s;
  let M = 0,
    zz = 0,
    vv = 0;
  for (let i = 0; i < heavy; i++) {
    M += m[i];
    zz += m[i] * z[i] ** 2;
    vv += m[i] * (vx[i] ** 2 + (vy[i] + 1.5 * W * x[i]) ** 2 + vz[i] ** 2);
  }
  return {
    mass: M / (L * L), // heavy pieces only, kg per m²
    thick: Math.sqrt((12 * zz) / M), // m, as if evenly filled
    speed: 1000 * Math.sqrt(vv / M / 3), // mm/s in one direction, around the common motion
    ...clumps(s),
  };
}
// Clumps seen from above: how strongly the amount of ring varies, along which direction, and how far apart they are.
export function clumps(s) {
  const { heavy, L, x, y, m } = s,
    back = slide(s),
    K = 5;
  let best = { power: 0 },
    M2 = 0;
  for (let i = 0; i < heavy; i++) M2 += m[i] ** 2;
  for (let a = 0; a <= K; a++)
    for (let b = -K; b <= K; b++) {
      if (!a && b <= 0) continue;
      // Waves that fit the box and its copies, which have slid by `back`.
      const ky = (2 * Math.PI * b) / L,
        kx = (2 * Math.PI * a + ky * back) / L;
      let re = 0,
        im = 0;
      for (let i = 0; i < heavy; i++) {
        const p = kx * x[i] + ky * y[i];
        re += m[i] * Math.cos(p);
        im += m[i] * Math.sin(p);
      }
      const power = (re * re + im * im) / M2; // 1 for pieces placed at random
      if (power > best.power) best = { power, kx, ky };
    }
  const k = Math.hypot(best.kx, best.ky);
  const crest = (Math.atan2(-best.ky, best.kx) * 180) / Math.PI;
  return { power: best.power, apart: (2 * Math.PI) / k, crest: ((((crest + 90) % 180) + 180) % 180) - 90 };
}

// ---------- Stored patches ----------
// Two bytes for each number: places in 1/32000 of the box, speeds around the common motion in 1/32000 of 0.1 m/s.
const SPEED = 0.1 / 32000;
export function packPatch(s, depth) {
  const out = new Int16Array(6 * s.n),
    near = (v) => Math.max(-32767, Math.min(32767, Math.round(v)));
  for (let i = 0; i < s.n; i++)
    out.set(
      [
        (s.x[i] / s.L) * 32000,
        (s.y[i] / s.L) * 32000,
        (s.z[i] / s.L) * 32000,
        s.vx[i] / SPEED,
        (s.vy[i] + 1.5 * s.W * s.x[i]) / SPEED,
        s.vz[i] / SPEED,
      ].map(near),
      6 * i,
    );
  const bytes = new Uint8Array(out.buffer);
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return { depth, t: s.t % (1 / (1.5 * s.W)), data: btoa(text) };
}
// The sizes follow from the law, so only places and speeds are stored.
export function openPatch(P, { depth, t, data }) {
  const s = scatter(P, depth, () => 0.5),
    v = new Int16Array(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer);
  if (v.length !== 6 * s.n)
    throw new Error('ring-patches.json does not fit PLACES: run tools/data/make-ring-patches.js');
  s.t = t;
  for (let i = 0, k = 0; i < s.n; i++) {
    s.x[i] = (v[k++] / 32000) * s.L;
    s.y[i] = (v[k++] / 32000) * s.L;
    s.z[i] = (v[k++] / 32000) * s.L;
    s.vx[i] = v[k++] * SPEED;
    s.vy[i] = v[k++] * SPEED - 1.5 * s.W * s.x[i];
    s.vz[i] = v[k++] * SPEED;
  }
  return s;
}

// ---------- Where the patch is, and its light ----------
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => a.map((x) => x / Math.hypot(...a));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// Away from Saturn, ahead and north at `lon` degrees along the ring, counted from where the ring plane crosses the ecliptic.
// `pole` and the results are directions in the ecliptic frame.
export function patchFrame(pole, lon) {
  const north = unit(pole),
    node = unit(cross([0, 0, 1], north)),
    side = cross(north, node),
    a = (lon * Math.PI) / 180,
    out = node.map((x, i) => x * Math.cos(a) + side[i] * Math.sin(a));
  return { out, ahead: cross(north, out), north };
}
// How much of the Sun can be seen past Saturn from `at` (from its middle, in its radii). sun, pole: directions; squash: polar
// by equatorial radius; wide: how large the Sun looks from its middle to its edge, in radians.
export function sunPast(at, sun, pole, squash, wide) {
  // Stretched along the pole, Saturn is a ball.
  const stretch = (v) => v.map((x, i) => x + pole[i] * dot(v, pole) * (1 / squash - 1)),
    p = stretch(at),
    l = unit(stretch(sun)),
    b = -dot(p, l);
  if (b <= 0) return 1;
  const past = Math.hypot(...p.map((x, i) => x + l[i] * b)),
    w = Math.max(b * wide, 1e-6),
    e = Math.min(1, Math.max(0, (past - 1 + w) / (2 * w)));
  return e * e * (3 - 2 * e);
}
// Sunlight that Saturn sends to a place `far` radii from its middle, against full sunlight. phase: angle between the Sun and
// that place, seen from Saturn. 0.5 is how bright Saturn is face-on (NASA fact sheet).
export const saturnLight = (far, phase) =>
  (0.5 / far ** 2) * ((Math.sin(phase) + (Math.PI - phase) * Math.cos(phase)) / Math.PI);
