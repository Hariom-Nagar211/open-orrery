// Makes site/data/apollo11-descent.json: the last 138 seconds of Apollo 11's landing, second by second.
// NASA reconstructed them in 2022 from the plots of 1970 (J. A. Grauer, NASA/TM-20220007267, figure 14, public domain,
// https://ntrs.nasa.gov/citations/20220007267). The report has no table, but its curves are drawn as lines,
// so their points can be read exactly; the grid lines of the figure are the ruler.
// Usage (needs poppler): pdftocairo -svg -f 30 -l 30 report.pdf page.svg && node tools/data/read-descent.js page.svg
import { readFileSync, writeFileSync } from 'node:fs';

const svg = readFileSync(process.argv[2], 'utf8'),
  FOOT = 0.3048,
  SECOND = 1043.5 / 140, // units of the drawing
  BOTTOM = 2030;
// Where each diagram begins, and the value of its lowest line and of one unit upward.
const PLOTS = {
  height: { left: 1998, low: 0, per: 400 / 657.5, unit: FOOT },
  tilt: { left: 3678, low: -5, per: 25 / 739.5, unit: 1 }, // degrees
};
const lines = [...svg.matchAll(/<path[^>]*?stroke-width[^>]*?>/g)]
  .map(([tag]) => [...tag.match(/\sd="([^"]*)"/)[1].matchAll(/-?\d+\.?\d*/g)].map(Number))
  .filter((n) => n.length > 60);
const out = { from: '1969-07-20T20:15:20Z' };
for (const [name, { left, low, per, unit }] of Object.entries(PLOTS)) {
  const points = lines
    .flatMap((n) => Array.from({ length: n.length / 2 }, (_, i) => [n[2 * i], n[2 * i + 1]]))
    .filter(([x, y]) => x >= left - 1 && x <= left + 1050 && y > BOTTOM - 1 && y < BOTTOM + 745)
    .map(([x, y]) => [(x - left) / SECOND, (low + (y - BOTTOM) * per) * unit])
    .sort((a, b) => a[0] - b[0]);
  out[name] = Array.from({ length: 139 }, (_, t) => {
    const at = points.findIndex((p) => p[0] >= t),
      i = at < 0 ? points.length - 1 : Math.max(1, at),
      [a, b] = [points.at(i - 1), points.at(i)];
    const k = b[0] > a[0] ? Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))) : 0;
    return +(a[1] + (b[1] - a[1]) * k).toFixed(2);
  });
}

// How fast it flew forward. The report took this from a tiny plot, and its speeds contradict what Aldrin read from his
// instruments (42 feet per second where he said 13). But the lander slows down exactly as its tilted engine pushes back,
// and the tilt was recorded. With only the speed at the start fitted, that gives his eight calls back, off by 2.8 feet per
// second on average, and the distance of the plot within 3 percent. So the way forward is worked out from the
// tilt, and led through his calls.
const GRAVITY = 1.62,
  LATE = 3, // seconds from reading an instrument to saying it
  SAID = [
    [26, 47],
    [47, 19],
    [56, 13],
    [63, 11],
    [73, 9],
    [85, 9],
    [94, 6],
    [125, 4],
  ]; // seconds, feet per second
const { height, tilt } = out,
  last = height.length - 1,
  slower = [0];
for (let t = 1; t <= last; t++) {
  const lift = (height[Math.min(last, t + 2)] - 2 * height[t] + height[Math.max(0, t - 2)]) / 4;
  slower[t] = slower[t - 1] + (GRAVITY + lift) * Math.tan((tilt[t] * Math.PI) / 180);
}
const start = SAID.reduce((sum, [t, feet]) => sum + feet * FOOT + slower[t - LATE], 0) / SAID.length,
  // What is left between the two, spread evenly from one call to the next. At touchdown it stands still.
  known = [...SAID.map(([t, feet]) => [t - LATE, feet * FOOT]), [last, 0]].map(([t, v]) => [
    t,
    v - (start - slower[t]),
  ]),
  speed = slower.map((x, t) => {
    const i = known.findIndex(([at]) => at >= t),
      [b, a] = [known[i], known[Math.max(0, i - 1)]];
    return start - x + (b[0] > a[0] ? a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]) : b[1]);
  });
out.ahead = Array(last + 1).fill(0);
for (let t = last - 1; t >= 0; t--) out.ahead[t] = +(out.ahead[t + 1] + (speed[t] + speed[t + 1]) / 2).toFixed(2);
writeFileSync(new URL('../../site/data/apollo11-descent.json', import.meta.url), JSON.stringify(out) + '\n');
for (const t of [0, 30, 60, 90, 120, 138])
  console.log(t, 's', out.ahead[t], 'm to go', out.height[t], 'm high', out.tilt[t], 'degrees');
