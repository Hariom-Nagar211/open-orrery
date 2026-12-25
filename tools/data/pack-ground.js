// Makes the ground around the stops of site/js/data/stops.js: heights in rings (site/ground/<stop>.bin) and how bright the
// ground is (site/ground/<stop>.jpg, one row per ring, half gray = as bright as its surroundings), from measured heights and photographs:
//   Moon, NASA/GSFC/Arizona State University (public domain), https://data.lroc.im-ldi.com/lroc/view_rdr_product/NAC_DTM_APOLLO17_2M
//   Mars, USGS / JPL-Caltech / University of Arizona / MSSS, https://doi.org/10.5066/P9REJ9JN and https://doi.org/10.5066/P906QQT8
//
// Usage: npm install --no-save sharp && node tools/data/pack-ground.js path/to/folder [stop ...]
// The folder keeps what was downloaded, about 1 GB; the files themselves are far larger, and only the rows in reach are fetched.
import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';
import { STOPS } from '../../site/js/data/stops.js';
import { AROUND, FAR, OUT, ringRadius, skyline, sunk, writeGround } from '../../site/js/astro/rings.js';
import { openTiff } from './tiff-rows.js';

const [folder, ...only] = process.argv.slice(2);
const DEG = Math.PI / 180;
const LROC = 'https://pds.lroc.im-ldi.com/data/LRO-L-LROC-5-RDR-V1.0/LROLRC_2001/',
  M20 = 'https://asc-pds-services.s3.us-west-2.amazonaws.com/mosaic/mars2020_trn/';
// `half`: fetched this far north and south of every stop, in meters. `blocks`: [from latitude, to latitude, one row in so many].
const WORLDS = {
  moon: {
    radius: 1737.4,
    upright: 20, // latitude at which the map is true to scale
    middle: 180,
    heights: [
      { url: `${LROC}DATA/SDP/NAC_DTM/APOLLO17_2M/NAC_DTM_APOLLO17_2M.TIF`, half: 1000 },
      {
        url: `${LROC}DATA/SDP/NAC_DTM/APOLLO17/NAC_DTM_APOLLO17.TIF`,
        blocks: [
          [20.42, 20.06, 1],
          [20.6, 20.42, 1],
          [20.06, 19.8, 1],
        ],
      },
    ],
    photos: [{ url: `${LROC}EXTRAS/BROWSE/NAC_DTM/APOLLO17_2M/NAC_DTM_APOLLO17_2M_MOSAIC_60CM.TIF`, half: 300 }],
  },
  mars: {
    radius: 3396.19,
    upright: 0,
    middle: 0,
    heights: [
      {
        url: `${M20}HiRISE/JEZ_hirise_soc_006_DTM_MOLAtopography_DeltaGeoid_1m_Eqc_latTs0_lon0_blend40.tif`,
        half: 600,
      },
      {
        url: `${M20}CTX/ScienceInvestigationMaps_JPL/M20_JezeroCrater_CTXDEM_20m.tif`,
        upright: 18.4663,
        blocks: [[90, -90, 1]],
      },
    ],
    photos: [
      { url: `${M20}HiRISE/JEZ_hirise_soc_006_orthoMosaic_25cm_Eqc_latTs0_lon0_first.tif`, half: 150 },
      {
        url: `${M20}CTX/ScienceInvestigationMaps_JPL/M20_JezeroCrater_CTXortho_mosaic_5m.tif`,
        upright: 18.4663,
        blocks: [[90, -90, 4]],
      },
    ],
  },
};

// A layer answers value(lat, lon): between the four nearest measurements, or NaN.
async function layer(world, L, stops) {
  const t = await openTiff(L.url, folder),
    k = world.radius * 1000 * DEG,
    c = Math.cos((L.upright ?? world.upright) * DEG),
    line = (lat) => (t.corner[4] - lat * k) / t.scale[1],
    clip = (y) => Math.max(0, Math.min(t.height, y));
  let parts;
  if (L.blocks)
    parts = L.blocks.map(([a, b, step]) => {
      const at = (lat) => clip(L.blocks.length > 1 ? Math.floor(line(lat) / 16) * 16 : line(lat) < 0 ? 0 : t.height);
      return [at(a), Math.abs(b) === 90 ? t.height : at(b), step];
    });
  else {
    const h = L.half / t.scale[1],
      list = stops.map((s) => [Math.floor(line(s.lat) - h), Math.ceil(line(s.lat) + h), 1]).sort((a, b) => a[0] - b[0]);
    parts = [];
    for (const p of list)
      if (parts.length && p[0] <= parts.at(-1)[1]) parts.at(-1)[1] = Math.max(parts.at(-1)[1], p[1]);
      else parts.push(p);
  }
  const held = [];
  for (const [from, to, step] of parts.sort((a, b) => a[0] - b[0])) {
    const raw = await t.rows(from, to, step),
      last = held.at(-1);
    // Blocks that touch become one.
    if (last && t.bits === 32 && last.step === step && last.from + last.n * step === from) {
      const v = new Float32Array(last.v.length + raw.length / 4);
      v.set(last.v);
      v.set(new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), last.v.length);
      Object.assign(last, { v, n: last.n + raw.length / t.size });
      continue;
    }
    held.push({
      from,
      step,
      n: raw.length / t.size,
      v: t.bits === 32 ? new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)) : raw,
    });
  }
  const empty = t.bits === 32 ? (v) => !(v > -30000 && v < 30000) : (v) => v === 0;
  return (lat, lon) => {
    const x = ((lon - world.middle) * k * c - t.corner[3]) / t.scale[0] - 0.5,
      line0 = line(lat) - 0.5,
      x0 = Math.floor(x);
    if (x0 < 0 || x0 + 1 >= t.width) return NaN;
    for (const p of held) {
      const y = (line0 - p.from) / p.step,
        y0 = Math.floor(y);
      if (y0 < 0 || y0 + 1 >= p.n) continue;
      const i = y0 * t.width + x0,
        q = [p.v[i], p.v[i + 1], p.v[i + t.width], p.v[i + t.width + 1]];
      if (q.some(empty)) return NaN;
      const u = x - x0,
        w = y - y0;
      return (q[0] * (1 - u) + q[1] * u) * (1 - w) + (q[2] * (1 - u) + q[3] * u) * w;
    }
    return NaN;
  };
}
// The place at a distance and direction from the stop.
function going(stop, radius) {
  const f = stop.lat * DEG,
    sf = Math.sin(f),
    cf = Math.cos(f);
  return (meters, az) => {
    const d = meters / (radius * 1000),
      s = sf * Math.cos(d) + cf * Math.sin(d) * Math.cos(az);
    return [Math.asin(s) / DEG, stop.lon + Math.atan2(Math.sin(az) * Math.sin(d) * cf, Math.cos(d) - sf * s) / DEG];
  };
}
// One value per ring and direction: the mean of what lies in that patch of ground.
function rings(value, to) {
  const out = new Float32Array(AROUND * OUT),
    wide = ringRadius(1) / ringRadius(0),
    turn = (2 * Math.PI) / AROUND;
  for (let r = 0; r < OUT; r++)
    for (let a = 0; a < AROUND; a++) {
      let sum = 0,
        n = 0;
      for (const i of [-0.375, -0.125, 0.125, 0.375])
        for (const j of [-0.25, 0.25]) {
          const v = value(...to(ringRadius(r) * wide ** i, (a + j) * turn));
          if (!Number.isNaN(v)) ((sum += v), n++);
        }
      out[r * AROUND + a] = n > 3 ? sum / n : NaN;
    }
  return out;
}
const median = (list) => list.sort((a, b) => a - b)[list.length >> 1];
// Mean over a patch `reach` rings and the same length sideways, three times over; gaps are left out.
function soft(a, reach) {
  const turns = Math.max(1, Math.round((reach * Math.log(ringRadius(1) / ringRadius(0))) / ((2 * Math.PI) / AROUND)));
  let v = Float32Array.from(a, (x) => (Number.isNaN(x) ? 0 : x)),
    w = Float32Array.from(a, (x) => (Number.isNaN(x) ? 0 : 1));
  for (let pass = 0; pass < 2; pass++)
    [v, w] = [v, w].map((s) => {
      const side = new Float32Array(s.length),
        out = new Float32Array(s.length),
        sum = new Float64Array(3 * AROUND + 1);
      for (let r = 0; r < OUT; r++) {
        for (let x = 0; x < 3 * AROUND; x++) sum[x + 1] = sum[x] + s[r * AROUND + (x % AROUND)];
        for (let x = 0; x < AROUND; x++) side[r * AROUND + x] = sum[x + AROUND + turns + 1] - sum[x + AROUND - turns];
      }
      for (let x = 0; x < AROUND; x++) {
        for (let r = 0; r < OUT; r++) sum[r + 1] = sum[r] + side[r * AROUND + x];
        for (let r = 0; r < OUT; r++)
          out[r * AROUND + x] = sum[Math.min(OUT, r + reach + 1)] - sum[Math.max(0, r - reach)];
      }
      return out;
    });
  return v.map((x, i) => (w[i] > 0 ? x / w[i] : NaN));
}
// Takes the light of the day of the photograph out: the part of the brightness that follows the slopes, neighborhood by neighborhood.
function unshaded(photo, heights) {
  const n = photo.length,
    gx = new Float32Array(n),
    gy = new Float32Array(n);
  for (let r = 0; r < OUT; r++) {
    const d = ringRadius(r),
      r0 = Math.max(0, r - 1),
      r1 = Math.min(OUT - 1, r + 1);
    for (let a = 0; a < AROUND; a++) {
      const i = r * AROUND + a,
        out = (heights[r1 * AROUND + a] - heights[r0 * AROUND + a]) / (ringRadius(r1) - ringRadius(r0)),
        side =
          ((heights[r * AROUND + ((a + 1) % AROUND)] - heights[r * AROUND + ((a + AROUND - 1) % AROUND)]) * AROUND) /
          (4 * Math.PI * d),
        az = (a / AROUND) * 2 * Math.PI;
      gx[i] = out * Math.sin(az) + side * Math.cos(az);
      gy[i] = out * Math.cos(az) - side * Math.sin(az);
      if (Number.isNaN(gx[i]) || Number.isNaN(photo[i])) gx[i] = gy[i] = photo[i] = NaN;
    }
  }
  const log = photo.map((v) => Math.log(v)),
    mean = (f) =>
      soft(
        Float32Array.from({ length: n }, (_, i) => f(i)),
        40,
      ),
    [p, x, y, px, py, xx, yy, xy] = [
      (i) => log[i],
      (i) => gx[i],
      (i) => gy[i],
      (i) => log[i] * gx[i],
      (i) => log[i] * gy[i],
      (i) => gx[i] * gx[i],
      (i) => gy[i] * gy[i],
      (i) => gx[i] * gy[i],
    ].map(mean);
  return log.map((v, i) => {
    const A = xx[i] - x[i] * x[i] + 2e-4,
      B = yy[i] - y[i] * y[i] + 2e-4,
      C = xy[i] - x[i] * y[i],
      u = px[i] - p[i] * x[i],
      w = py[i] - p[i] * y[i],
      det = A * B - C * C;
    return v - ((u * B - w * C) / det) * (gx[i] - x[i]) - ((w * A - u * C) / det) * (gy[i] - y[i]);
  });
}

const layers = {};
await mkdir(new URL('../../site/ground/', import.meta.url), { recursive: true });
for (const stop of STOPS) {
  if (only.length && !only.includes(stop.id)) continue;
  const world = WORLDS[stop.world],
    mine = STOPS.filter((s) => s.world === stop.world),
    to = going(stop, world.radius);
  const { heights, photos } = (layers[stop.world] ||= {
    heights: await Promise.all(world.heights.map((L) => layer(world, L, mine))),
    photos: await Promise.all(world.photos.map((L) => layer(world, L, mine))),
  });
  // Heights: the finer measurements nearby, fading into the coarser ones.
  const [fine, wide] = heights.map((h) => rings(h, to)),
    reach = world.heights[0].half,
    apart = [];
  for (let i = 0; i < fine.length; i++) {
    const d = ringRadius(Math.floor(i / AROUND));
    if (d > reach / 2 && d < reach && !Number.isNaN(fine[i] - wide[i])) apart.push(fine[i] - wide[i]);
  }
  const offset = median(apart),
    foot = heights[0](stop.lat, stop.lon),
    h = new Float32Array(fine.length);
  let gaps = 0,
    nearGaps = 0;
  for (let a = 0; a < AROUND; a++) {
    let last = 0;
    for (let r = 0; r < OUT; r++) {
      const i = r * AROUND + a,
        d = ringRadius(r),
        s = Math.max(0, Math.min(1, (d / reach - 0.75) / 0.23)),
        far = wide[i] + offset;
      let v = Number.isNaN(fine[i]) || s === 1 ? far : Number.isNaN(far) ? fine[i] : fine[i] * (1 - s) + far * s;
      if (Number.isNaN(v)) {
        gaps++;
        if (d < 2000) nearGaps++;
        v = last; // beyond the measurements the land goes on level
      }
      last = v;
      h[i] = v - foot - sunk(d, world.radius);
    }
  }
  // Which directions show land that was filled in?
  const measured = h.map((v, i) => (Number.isNaN(fine[i]) && Number.isNaN(wide[i]) ? NaN : v)),
    [all, sure] = [h, measured].map((x) => skyline(x, stop.eye)),
    filled = all.filter((v, a) => v > sure[a] + 0.02).length;
  // Brightness: the finest photograph, without the light of its day, over the coarser one, over nothing.
  let tone = new Float32Array(h.length).fill(0);
  for (const [k, photo] of [...photos.entries()].reverse()) {
    const v = unshaded(rings(photo, to), measured),
      around = soft(v, 60),
      end = world.photos[k].half ?? FAR,
      usual = median(Array.from(v.filter((x) => !Number.isNaN(x))));
    tone = tone.map((was, i) => {
      if (Number.isNaN(v[i])) return was;
      const s = Math.max(0, Math.min(1, (ringRadius(Math.floor(i / AROUND)) / end - 0.6) / 0.35));
      // With a coarser photograph below, only the detail is taken from the finer one.
      const mine = k < photos.length - 1 ? was + v[i] - around[i] : v[i] - usual;
      return mine * (1 - s) + was * s;
    });
  }
  const gray = Buffer.from(tone.map((v) => Math.max(0, Math.min(255, 128 * Math.exp(v)))));
  const file = (end) => new URL(`../../site/ground/${stop.id}.${end}`, import.meta.url),
    bin = await writeGround(h),
    jpg = await sharp(gray, { raw: { width: AROUND, height: OUT, channels: 1 } })
      .jpeg({ quality: 72, mozjpeg: true })
      .toBuffer();
  await writeFile(file('bin'), bin);
  await writeFile(file('jpg'), jpg);
  const sky = Array.from({ length: 24 }, (_, k) => all[Math.round((k / 24) * AROUND)].toFixed(1));
  console.log(
    `${stop.id}: ground at ${foot.toFixed(1)} m, layers ${offset.toFixed(1)} m apart, ${((100 * gaps) / h.length).toFixed(1)}% filled (${nearGaps} within 2 km), seen in ${filled} of ${AROUND} directions; ${(bin.length / 1024).toFixed(0)} + ${(jpg.length / 1024).toFixed(0)} KB\n  skyline every 15° from north: ${sky.join(' ')}`,
  );
}
