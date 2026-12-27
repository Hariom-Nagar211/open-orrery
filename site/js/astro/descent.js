/* =====================================================================
   THE LAST THREE AND A HALF MINUTES OF APOLLO 11: where the lander was, second by second. No graphics.
   `t` counts seconds from 20:15:20 UTC (102:43:20 on the mission's clock), when Armstrong took over the engine.
   From there on the path is NASA's reconstruction (tools/data/read-descent.js). Before, no full record is known to us:
   heights are the ones Aldrin called out, joined smoothly, and marked as estimated on the page.
   ===================================================================== */
export const TAKEOVER = Date.UTC(1969, 6, 20, 20, 15, 20),
  START = -66, // "3000 feet", and the GO for landing
  CONTACT = 139.9, // 102:45:39.9, NASA SP-4029
  ENGINE_OFF = 141.4,
  STEP_OUT = [185, 197]; // after "The Eagle has landed" the view goes down to where an astronaut's eyes would be
const J2000 = Date.UTC(2000, 0, 1, 12),
  FOOT = 0.3048,
  WINDOW = 4.9, // the eyes of the crew above the ground, once they stood on it
  OUTSIDE = 1.6;
export const secondsAt = (days) => days * 86400 - (TAKEOVER - J2000) / 1000;
export const daysAt = (t) => (t + (TAKEOVER - J2000) / 1000) / 86400;

// A curve through points [t, value] that never swings beyond them (Fritsch and Carlson).
export function through(points) {
  const n = points.length,
    d = Array.from({ length: n - 1 }, (_, i) => (points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0])),
    m = points.map((_, i) =>
      i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]),
    );
  return (t) => {
    if (t <= points[0][0]) return points[0][1];
    if (t >= points[n - 1][0]) return points[n - 1][1];
    let i = 0;
    while (points[i + 1][0] < t) i++;
    const w = points[i + 1][0] - points[i][0],
      u = (t - points[i][0]) / w,
      v = 1 - u;
    return (
      points[i][1] * v * v * (1 + 2 * u) +
      points[i + 1][1] * u * u * (1 + 2 * v) +
      w * u * v * (m[i] * v - m[i + 1] * u)
    );
  };
}
// `path`: site/data/apollo11-descent.json. Gives at(t): meters east of the landing point and above it, meters per second,
// and how far the lander leans back, in degrees.
export function descent(path) {
  const last = path.height.length - 1,
    first = path.ahead[0] - path.ahead[1],
    // Feet, three seconds before each call.
    before = through([
      [START - 3, 3100 * FOOT],
      [START, 2900 * FOOT],
      [-52, 2000 * FOOT],
      [-22, 750 * FOOT],
      [-12, 588 * FOOT],
      [0, path.height[0]],
    ]),
    // The plot of 1970 has 5200 feet left to the later landing point at a height of 1050 feet.
    pace = through([
      [START - 3, 56],
      [-30, 32.6],
      [0, first],
    ]),
    lean = through([
      [START, 35],
      [-52, 32],
      [-22, 23],
      [-16, 21.5],
      [0, path.tilt[0]],
    ]);
  const way = [path.ahead[0]]; // meters to go, 0, 1, 2 ... seconds before the takeover
  for (let s = 1; s <= 3 - START; s++) way.push(way[s - 1] + pace(0.5 - s));
  // Between the seconds of a list, without corners.
  const read = (list, s) => {
    const i = Math.min(list.length - 2, Math.floor(s)),
      u = s - i,
      b = list[i],
      c = list[i + 1],
      a = list[i - 1] ?? 2 * b - c,
      d = list[i + 2] ?? 2 * c - b;
    return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
  };
  const heightAt = (t) =>
      t < 0 ? before(t) : t >= last ? 0 : Math.max(0, read(path.height, t) - path.height[last] * (t / last)),
    eastAt = (t) => (t < 0 ? read(way, Math.min(-t, way.length - 1)) : t >= last ? 0 : read(path.ahead, t));
  return (when) => {
    const t = Math.max(START, when),
      still = when < START || t >= last,
      out = Math.max(0, Math.min(1, (t - STEP_OUT[0]) / (STEP_OUT[1] - STEP_OUT[0])));
    return {
      t: when,
      east: eastAt(t),
      height: heightAt(t),
      eye: heightAt(t) + WINDOW + (OUTSIDE - WINDOW) * out * out * (3 - 2 * out),
      forward: still ? 0 : eastAt(t - 0.5) - eastAt(t + 0.5),
      sink: still ? 0 : heightAt(t - 0.5) - heightAt(t + 0.5),
      lean: t < 0 ? lean(t) : t >= last ? 0 : read(path.tilt, t),
      estimated: t < 0,
    };
  };
}
