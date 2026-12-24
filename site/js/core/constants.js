/* =====================================================================
   CONSTANTS & SMALL HELPERS
   ===================================================================== */
export const DEG = Math.PI / 180;
export const TAU = Math.PI * 2;
export const AU_KM = 149597870.7;
const OBLIQUITY = 23.43928 * DEG; // J2000 obliquity of the ecliptic
export const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0); // JD 2451545.0
export const DAY_MS = 86400000;
export const R_SUN_KM = 695700;
export const C_KM_S = 299792.458;
export const MOON_MASS_FRACTION = 0.0121506; // M_moon / (M_earth + M_moon)
export const CHARON_MASS_FRACTION = 0.1088; // M_charon / (M_pluto + M_charon)

// Scale system. Every distance and radius has a "compressed" and a "true" value;
// the scene interpolates between them geometrically with state.scaleT in [0, 1].
export const KM_TRUE = 1 / 10000; // world units per km in True scale (1 unit = 10,000 km)
export const AU_TRUE = AU_KM * KM_TRUE; // ≈ 14,960 units per AU
export const COMP_K = 40; // compressed orbit radius = COMP_K · sqrt(a[AU])
export const COMP_R_EARTH = 0.8; // compressed radius of Earth
export const COMP_SUN_R = 6.0; // compressed radius of the Sun

export const geo = (a, b, t) => a * Math.pow(b / a, t); // geometric interpolation
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const wrapDeg = (x) => (((x % 360) + 540) % 360) - 180;
export const hex = (s) => {
  const v = parseInt(s.slice(1), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
};
export const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Ecliptic (x toward vernal equinox, z toward ecliptic north) → three.js (y up).
// The map (x, y, z) → (x, z, −y) is a proper rotation, so cross products survive.
export const eclToThree = (x, y, z, out) => out.set(x, z, -y);
// Equatorial (ICRF) → ecliptic J2000.
export function eqToEcl(v) {
  const c = Math.cos(OBLIQUITY),
    s = Math.sin(OBLIQUITY);
  return [v[0], c * v[1] + s * v[2], -s * v[1] + c * v[2]];
}

export function base64Bytes(b64) {
  const bin = atob(b64),
    out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
