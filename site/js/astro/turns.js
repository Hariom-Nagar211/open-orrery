/* =====================================================================
   MANY TURNS AROUND A WORLD, IN FEW NUMBERS
   A spacecraft in orbit follows nearly the same ellipse for days. Instead of points along every turn, a path
   can keep the ellipse at chosen times: [a (km), h, k, p, q (its shape and tilt), mean longitude]. In between,
   the ellipse changes evenly and the longitude runs on at the speed Kepler's third law gives.
   ===================================================================== */
const DAY = 86400,
  TURN = 2 * Math.PI;
const speed = (mu, a) => Math.sqrt(mu / a ** 3) * DAY; // radians a day

// Row j of `v` is [time (unused), a, h, k, p, q, longitude]; rows i and i + 1 belong to times t0 and t1.
export function ellipseAt(v, i, j, t0, t1, d, mu) {
  const A = 7 * i,
    B = 7 * j,
    h = t1 - t0,
    s = (d - t0) / h,
    s2 = s * s,
    s3 = s2 * s,
    w0 = speed(mu, v[A + 1]),
    w1 = speed(mu, v[B + 1]);
  // The longitude is stored without whole turns; its speed tells how many there were.
  const L0 = v[A + 6],
    ran = ((w0 + w1) / 2) * h,
    L1 = v[B + 6] + TURN * Math.round((L0 + ran - v[B + 6]) / TURN);
  const e = [1, 2, 3, 4, 5].map((c) => v[A + c] + (v[B + c] - v[A + c]) * s);
  e.push((2 * s3 - 3 * s2 + 1) * L0 + (s3 - 2 * s2 + s) * h * w0 + (3 * s2 - 2 * s3) * L1 + (s3 - s2) * h * w1);
  return e;
}
// Kepler's equation, for the direction as seen from the center of the ellipse.
function eccentric([, h, k, , , L]) {
  let F = L;
  for (let i = 0; i < 30; i++) {
    const step = (F - k * Math.sin(F) + h * Math.cos(F) - L) / (1 - k * Math.cos(F) - h * Math.sin(F));
    F -= step;
    if (Math.abs(step) < 1e-9) break;
  }
  return F;
}
const axes = (p, q) => {
  const s = 1 + p * p + q * q;
  return [
    [(1 - p * p + q * q) / s, (2 * p * q) / s, (-2 * p) / s],
    [(2 * p * q) / s, (1 + p * p - q * q) / s, (2 * q) / s],
  ];
};
export function onEllipse(e) {
  const [a, h, k, p, q] = e,
    F = eccentric(e),
    c = Math.cos(F),
    s = Math.sin(F),
    b = 1 / (1 + Math.sqrt(1 - h * h - k * k)),
    x = a * ((1 - h * h * b) * c + h * k * b * s - k),
    y = a * ((1 - k * k * b) * s + h * k * b * c - h),
    [f, g] = axes(p, q);
  return [0, 1, 2].map((i) => x * f[i] + y * g[i]);
}
// Days in which the direction from the center turns by `angle`: short near the planet, long far out.
export function daysPerAngle(e, mu, angle) {
  const F = eccentric(e);
  return (angle * (1 - e[2] * Math.cos(F) - e[1] * Math.sin(F))) / speed(mu, e[0]);
}
// The other way around, for the packing script: position (km) and velocity (km/s) to ellipse.
export function toEllipse(r, v, mu) {
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const R = Math.hypot(...r),
    a = 1 / (2 / R - dot(v, v) / mu),
    H = cross(r, v),
    H1 = Math.hypot(...H),
    n = H.map((x) => x / H1),
    ecc = cross(v, H).map((x, i) => x / mu - r[i] / R),
    p = n[0] / (1 + n[2]),
    q = -n[1] / (1 + n[2]),
    [f, g] = axes(p, q),
    k = dot(ecc, f),
    h = dot(ecc, g),
    x = dot(r, f) / a,
    y = dot(r, g) / a,
    root = Math.sqrt(1 - h * h - k * k),
    b = 1 / (1 + root),
    c = k + ((1 - k * k * b) * x - h * k * b * y) / root,
    s = h + ((1 - h * h * b) * y - h * k * b * x) / root,
    F = Math.atan2(s, c);
  return [a, h, k, p, q, F - k * Math.sin(F) + h * Math.cos(F)];
}
