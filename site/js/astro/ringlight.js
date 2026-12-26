/* =====================================================================
   RINGS OF THE GIANT PLANETS, without graphics
   Saturn's main rings: how much light they stop, kilometer by kilometer, as Cassini measured it when a star
   passed behind them (tools/data/pack-rings.js). How bright their material is comes from one of its photos
   (tools/data/pack-ring-albedo.js), and its color from Hubble.
   Narrow rings, here and at the other giants, are ellipses that slowly turn, with published sizes.
   ===================================================================== */
import { DEG } from '../core/constants.js';

// ---------- Saturn's main rings ----------
export const START = 74480, // km from the center of Saturn: the inner edge of the C ring is at 74,500
  COUNT = 65536; // one value per km
export const ALBEDO_KM = 32; // the brightness of the material has one value per 32 km
// A value is the square root of the share of light stopped by the ring seen from straight above, times 255.
export const pack = (depth) => Math.round(255 * Math.sqrt(1 - Math.exp(-Math.max(0, depth))));
export const stopped = (value) => (value / 255) ** 2;
export const depthOf = (value) => -Math.log(1 - Math.min(stopped(value), 0.997));

// Color of the ring material, relative to green: French et al. 2007, PASP 119, 623, table 5.
const C = { tint: [1.048, 1, 0.956] };
export const REGIONS = [
  { name: 'C ring', to: 91980, ...C },
  { name: 'B ring', to: 117580, tint: [1.071, 1, 0.821] },
  { name: 'Cassini Division', to: 122050, ...C }, // not measured in that paper; other work finds it much like the C ring
  { name: 'A ring', to: 136780, tint: [1.058, 1, 0.844] },
];
export const regionAt = (km) => REGIONS.find((r) => km < r.to) || REGIONS.at(-1);

// Particles like the icy moons send most light back to where it came from (Dones et al. 1993: a power of the angle).
export const POWER = 3.092;
export const NORM = 0.15327; // makes the average over all directions 1
export const phaseLaw = (angle) => NORM * Math.pow(Math.max(0, Math.PI - angle), POWER);
// With the Sun exactly behind you the rings get brighter still, by this share, in a spot this many degrees in size
// (same table: 0.37 to 0.55, and 0.13 to 0.15).
export const SURGE = 0.42,
  SURGE_WITHIN = 0.143;
// Fine dust throws light forward instead: seen against the Sun it shines.
export const DUST_AIM = 0.6;
export const dustLaw = (angle) =>
  (1 - DUST_AIM ** 2) / Math.pow(1 + DUST_AIM ** 2 + 2 * DUST_AIM * Math.cos(angle), 1.5); // angle 0 = Sun behind you

// Sunlight scattered once in a layer. `sun` and `eye`: sines of their heights above the ring. Relative to a white sheet
// facing the Sun. `through`: the Sun and the eye are on opposite sides.
export function scattered(depth, sun, eye, through) {
  if (!through) return (sun / (sun + eye)) * (1 - Math.exp(-depth * (1 / sun + 1 / eye)));
  if (Math.abs(sun - eye) < 1e-3) return (depth / sun) * Math.exp(-depth / sun);
  return (sun / (sun - eye)) * (Math.exp(-depth / sun) - Math.exp(-depth / eye));
}
export const brightness = (depth, sun, eye, angle, albedo, through = false) =>
  0.25 * albedo * phaseLaw(angle) * scattered(depth, sun, eye, through);

// All rings as one row of numbers for the graphics card: first every km, then averages over 2, 4, 8 … km, so that rings
// far away do not flicker. The level that averages 2^k km begins at levelStart(k). Four bytes each: color × albedo, value.
export const LEVELS = 13;
export const levelStart = (k) => 2 * COUNT - ((2 * COUNT) >> k);
export function pyramid(profile, albedo) {
  const out = new Uint8Array(4 * 2 * COUNT);
  let now = new Float32Array(4 * COUNT);
  for (let i = 0; i < COUNT; i++) {
    const { tint } = regionAt(START + i),
      s = Math.min(Math.max((i + 0.5) / ALBEDO_KM - 0.5, 0), albedo.length - 1),
      k = Math.floor(s),
      white = (albedo[k] + (s - k) * (albedo[Math.min(k + 1, albedo.length - 1)] - albedo[k])) / 255;
    for (let c = 0; c < 3; c++) now[4 * i + c] = Math.min(1, tint[c] * white);
    now[4 * i + 3] = stopped(profile[i]);
  }
  for (let k = 0, n = COUNT; k < LEVELS; k++, n >>= 1) {
    const at = 4 * levelStart(k);
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < 3; c++) out[at + 4 * i + c] = Math.round(255 * now[4 * i + c]);
      out[at + 4 * i + 3] = Math.round(255 * Math.sqrt(now[4 * i + 3]));
    }
    const half = new Float32Array(2 * n);
    for (let i = 0; i < n / 2; i++) {
      const a = 8 * i,
        b = a + 4,
        wa = now[a + 3] + 1e-6, // color counts by how much ring there is
        wb = now[b + 3] + 1e-6;
      for (let c = 0; c < 3; c++) half[4 * i + c] = (now[a + c] * wa + now[b + c] * wb) / (wa + wb);
      half[4 * i + 3] = (now[a + 3] + now[b + 3]) / 2;
    }
    now = half;
  }
  return out;
}

// ---------- Narrow rings ----------
// a: mean distance (km); ae: how far the ellipse is off center (km); peri, turn: where it comes closest at `epoch`
// (degrees along the ring from where the planet's equator crosses the Earth's, J2000) and degrees per day;
// width (km), and `flare`: how much wider it is at its farthest point; depth: optical; dust: share of fine dust.
// `shown`: the depth it is drawn with instead, where the real one is far too thin for any eye.
const URANUS_EPOCH = -5095; // 1986 January 19, 12:00
const ring = (name, a, ae, peri, turn, width, depth, more) => ({
  name,
  a,
  ae,
  peri,
  turn,
  width,
  depth,
  dust: 0,
  ...more,
});
export const THIN = {
  // Orbit: Albers et al. 2012, as quoted by Hedman et al. 2016, arXiv 1608.07844; the passages of Beta Centauri behind the
  // ring agree with it within 20 km. Width and depth are those of the same passages. In truth it is braided and clumpy.
  saturn: [
    ring('F ring', 140221, 330, 25, 2.70025, 50, 0.1, { epoch: 0, dust: 0.5 }),
    ring('F ring, faint skirt', 140221, 330, 25, 2.70025, 500, 0.008, { epoch: 0, dust: 0.9 }),
  ],
  // Orbits and widths: French et al. 2024, Icarus 411, 115957, tables 5 and 14. Depths, and how the widths change:
  // NASA's Uranian Rings Fact Sheet.
  uranus: [
    ring('6', 41837.1, 42.5, 181.66, 2.76196, 2.3, 0.3),
    ring('5', 42234.9, 80.2, 176.82, 2.67158, 2.7, 0.5),
    ring('4', 42571.1, 45.3, 255.88, 2.59803, 3.2, 0.3),
    ring('α', 44718.5, 33.9, 206.07, 2.1855, 7.3, 0.4, { flare: 3 }),
    ring('β', 45661.1, 20.1, 317.93, 2.03082, 8.5, 0.3, { flare: 3 }),
    ring('η', 47176, 0, 0, 0, 2.2, 0.4),
    ring('γ', 47626.2, 5.3, 48.72, 1.75147, 3.3, 0.3),
    ring('δ', 48300.2, 0, 0, 0, 5, 0.5),
    ring('λ', 50026.6, 0, 0, 0, 2, 0.1, { dust: 0.9 }),
    ring('ε', 51149.3, 405.9, 307.08, 1.36326, 58.6, 1.4, { flare: 38 }),
  ].map((r) => ({ ...r, epoch: URANUS_EPOCH })),
  // De Pater et al. 2018, arXiv 1906.11728, table 5.1. The width of the Arago ring: NASA's Neptunian Rings Fact Sheet.
  neptune: [
    ring('Galle', 41900, 0, 0, 0, 2000, 0.0001, { dust: 0.7, shown: 0.012 }),
    ring('Le Verrier', 53200, 0, 0, 0, 100, 0.003, { dust: 0.6, shown: 0.08 }),
    ring('Lassell', 55200, 0, 0, 0, 4000, 0.0001, { dust: 0.7, shown: 0.008 }),
    ring('Arago', 57200, 0, 0, 0, 100, NaN, { dust: 0.7, shown: 0.03 }), // its depth is not known
    ring('Adams', 62933, 0, 0, 0, 15, 0.003, { dust: 0.3, shown: 0.15, arcs: true }),
  ],
  // NASA's Jovian Rings Fact Sheet: main ring and halo
  jupiter: [
    ring('Halo', 107200, 0, 0, 0, 30400, 0.000001, { dust: 1, shown: 0.01 }),
    ring('Main', 125700, 0, 0, 0, 6600, 0.000005, { dust: 0.8, shown: 0.05 }),
  ],
};
// The arcs of the Adams ring that are still there: Fraternité and Égalité. Liberté and Courage had faded away by 2009.
// Middle of Fraternité and speed: Souami et al. 2022, A&A 657, A134. Lengths: Voyager 2 in 1989, Porco 1991.
// That paper gives the time at which the light arrived, 4.01 hours after it left: `epoch` is when it left.
export const ARCS = { epoch: 6078.5647, at: 217.43, speed: 820.11178, depth: 0.1, shown: 0.8 };
export const ARC_SPANS = [
  [0, 5], // Fraternité: middle, relative to its own, and half its length, in degrees
  [10.5, 1.5], // Égalité 1
  [13.5, 0.5], // Égalité 2
];

// Directions along a ring as [x, z] in the frame the planet is drawn in: y is its north pole, x the direction in which its
// equator climbs through the Earth's (see render/frames.js). Rings turn the way the planet does, which at Uranus is
// against its north pole, as the IAU defines it.
export function along(id, degrees) {
  const back = id === 'uranus' ? -1 : 1; // seen from the other pole, the node lies opposite too
  return [back * Math.cos(degrees * DEG), -Math.sin(degrees * DEG)];
}
export const pericenter = (id, r, d) => along(id, (r.peri + r.turn * (d - (r.epoch || 0))) % 360);
export const arcLongitude = (d) => (((ARCS.at + ARCS.speed * (d - ARCS.epoch)) % 360) + 360) % 360;
// Distance of a narrow ring from the planet's center in a direction [x, z] (a unit vector), in km.
export function thinRadius(id, r, d, dir) {
  const p = pericenter(id, r, d);
  return r.a - r.ae * (p[0] * dir[0] + p[1] * dir[1]);
}
