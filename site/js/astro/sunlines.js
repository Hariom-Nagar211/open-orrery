/* =====================================================================
   LINES OF THE SUN'S FIELD: where glowing loops stand, and where clouds of cool gas can hang
   Hot gas can only move along the field, so loops on the Sun are field lines made visible. Lines begin at fixed places, more
   of them where the field is strong, so that the same loop stays the same loop from one day to the next.
   ===================================================================== */
import { mulberry32 } from '../core/constants.js';
import { N_LAT, N_LON, SOURCE, fieldAt, shell } from './sunfield.js';

export const POINTS = 40; // on each line
const PLACES = 14000,
  rnd = mulberry32(5);
// Evenly spread over the sphere, each with a rank of its own: the lower, the weaker the field that still gets a line there.
const places = Array.from({ length: PLACES }, (_, i) => {
  const y = 1 - (2 * (i + rnd())) / PLACES,
    a = i * 2.399963229728653,
    s = Math.sqrt(1 - y * y);
  return [s * Math.cos(a), y, s * Math.sin(a), rnd()];
});
const b = [0, 0, 0],
  c = [0, 0, 0];

// Follow the field from a point until it comes down again or leaves. `way`: 1 along the field, -1 against it.
export function follow(field, from, way) {
  const line = [from];
  let [x, y, z] = from;
  for (let n = 0; n < 700; n++) {
    const h = way * (0.004 + 0.035 * Math.max(0, Math.hypot(x, y, z) - 1));
    fieldAt(field, x, y, z, b);
    let k = h / 2 / (Math.hypot(...b) || 1);
    fieldAt(field, x + b[0] * k, y + b[1] * k, z + b[2] * k, c);
    k = h / (Math.hypot(...c) || 1);
    x += c[0] * k;
    y += c[1] * k;
    z += c[2] * k;
    line.push([x, y, z]);
    const r = Math.hypot(x, y, z);
    if (r < 1) return { line, open: false };
    if (r > SOURCE) return { line, open: true };
  }
  return { line, open: false, lost: true };
}
// The same number of points on every line, at equal distances.
function even(line, n = POINTS) {
  const sum = [0];
  for (let i = 1; i < line.length; i++)
    sum.push(
      sum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1], line[i][2] - line[i - 1][2]),
    );
  const length = sum.at(-1),
    out = new Float32Array(3 * n);
  for (let k = 0, i = 1; k < n; k++) {
    const want = (length * k) / (n - 1);
    while (i < line.length - 1 && sum[i] < want) i++;
    const f = Math.min(1, Math.max(0, (want - sum[i - 1]) / (sum[i] - sum[i - 1] || 1)));
    for (let a = 0; a < 3; a++) out[3 * k + a] = line[i - 1][a] + (line[i][a] - line[i - 1][a]) * f;
  }
  return { points: out, length };
}
// { points, length, open, strong (gauss at its foot), rank }, strongest places first. Yields often.
export function* linesOf(field, most = 520) {
  const starts = [];
  places.forEach(([x, y, z, rank], i) => {
    fieldAt(field, x, y, z, b);
    const out = b[0] * x + b[1] * y + b[2] * z,
      strong = Math.abs(out),
      worth = strong / (0.02 + rank) ** 1.25;
    // The dark cores of spots are too cool for loops that glow.
    if (worth > 30 && strong < 650) starts.push({ x, y, z, i, rank, strong, worth, way: out > 0 ? 1 : -1 });
  });
  yield;
  starts.sort((p, q) => q.worth - p.worth);
  const lines = [];
  let open = 0;
  for (let k = 0; k < starts.length && lines.length < most; k++) {
    const s = starts[k];
    if (k % 6 === 5) yield;
    const got = follow(field, [s.x * 1.001, s.y * 1.001, s.z * 1.001], s.way);
    if (got.lost || (got.open && open >= most * 0.2)) continue;
    const e = even(got.line);
    if (e.length < 0.07) continue;
    open += got.open;
    lines.push({ ...e, open: got.open, strong: s.strong, rank: s.rank });
  }
  return lines;
}

// ---------- Where clouds of cool gas hang ----------
// Along the border between fields pointing out and fields pointing in, a little above the surface. Pieces are cut at fixed
// meridians, so that each keeps its name (`id`) from day to day. { id, points, strong }, strongest first.
export function neutralLines(field, most = 14) {
  let k = 0;
  while (shell(k) < 1.07) k++;
  const from = k * N_LAT * N_LON,
    v = (j, i) => field.br[from + j * N_LON + ((i + N_LON) % N_LON)],
    place = (j, i) => {
      const t = ((j + 0.5) / N_LAT) * Math.PI,
        f = ((i + 0.5) / N_LON) * 2 * Math.PI;
      return [Math.sin(t) * Math.cos(f), Math.cos(t), -Math.sin(t) * Math.sin(f)];
    },
    ends = new Map(),
    links = [];
  // Marching squares: each cell the border crosses gives a short piece between two of its edges.
  const edge = (j, i, down) => {
    i = (i + N_LON) % N_LON;
    const p = v(j, i),
      q = down ? v(j + 1, i) : v(j, i + 1);
    if (p > 0 === q > 0) return null;
    const f = p / (p - q);
    return { key: (j * N_LON + i) * 2 + down, j: j + (down ? f : 0), i: i + (down ? 0 : f), steep: Math.abs(p - q) };
  };
  const top = Math.round(N_LAT * 0.14);
  for (let j = top; j < N_LAT - top; j++)
    for (let i = 0; i < N_LON; i++) {
      const cross = [edge(j, i, 0), edge(j, i + 1, 1), edge(j + 1, i, 0), edge(j, i, 1)].filter(Boolean);
      if (cross.length !== 2) continue;
      const n = links.push({ a: cross[0], b: cross[1], cell: Math.floor(i / (N_LON / 18)), used: false }) - 1;
      for (const c of cross) ends.set(c.key, [...(ends.get(c.key) || []), n]);
    }
  const pieces = [];
  for (const start of links) {
    if (start.used) continue;
    start.used = true;
    const chain = [start.a, start.b];
    for (const front of [false, true])
      for (;;) {
        const tip = front ? chain[0] : chain.at(-1),
          next = (ends.get(tip.key) || []).map((n) => links[n]).find((l) => !l.used && l.cell === start.cell);
        if (!next) break;
        next.used = true;
        const far = next.a.key === tip.key ? next.b : next.a;
        if (front) chain.unshift(far);
        else chain.push(far);
      }
    if (chain.length < 6) continue;
    const e = even(chain.map((c) => place(c.j, c.i)));
    if (e.length < 0.12) continue;
    const steep = chain.reduce((a, c) => a + c.steep, 0) / chain.length,
      mid = e.points.slice(3 * (POINTS / 2), 3 * (POINTS / 2) + 3);
    pieces.push({
      id: start.cell * 100 + Math.floor((mid[1] + 1) * 10),
      points: e.points,
      length: e.length,
      strong: steep,
      worth: steep * Math.min(0.4, e.length),
    });
  }
  return pieces.sort((p, q) => q.worth - p.worth).slice(0, most);
}
