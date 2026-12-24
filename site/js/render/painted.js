import * as THREE from 'three';
import { DEG, clamp, hex, mulberry32, smooth } from '../core/constants.js';
import { MAX_ANISO, TEX } from './maps.js';
import { renderer } from './renderer.js';

const glc = (h) => {
  const c = hex(h);
  return `vec3(${c.map((v) => v.toFixed(4)).join(', ')})`;
};
const v3 = (h) => new THREE.Vector3(...hex(h)); // raw sRGB triplet (the bake shader linearizes at the end)

// CPU Perlin noise, still used for the 1-D ring profiles.
function makePerlin(seed) {
  const rnd = mulberry32(seed);
  const perm = new Uint8Array(256);
  for (let i = 0; i < 256; i++) perm[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const t = perm[i];
    perm[i] = perm[j];
    perm[j] = t;
  }
  const p = new Uint8Array(512);
  for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const lerp = (t, a, b) => a + t * (b - a);
  const grad = (h, x, y, z) => {
    const u = h < 8 ? x : y;
    const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
    return (h & 1 ? -u : u) + (h & 2 ? -v : v);
  };
  return function noise(x, y, z) {
    let X = Math.floor(x),
      Y = Math.floor(y),
      Z = Math.floor(z);
    x -= X;
    y -= Y;
    z -= Z;
    X &= 255;
    Y &= 255;
    Z &= 255;
    const u = fade(x),
      v = fade(y),
      w = fade(z);
    const A = p[X] + Y,
      AA = p[A] + Z,
      AB = p[A + 1] + Z,
      B = p[X + 1] + Y,
      BA = p[B] + Z,
      BB = p[B + 1] + Z;
    return lerp(
      w,
      lerp(
        v,
        lerp(u, grad(p[AA] & 15, x, y, z), grad(p[BA] & 15, x - 1, y, z)),
        lerp(u, grad(p[AB] & 15, x, y - 1, z), grad(p[BB] & 15, x - 1, y - 1, z)),
      ),
      lerp(
        v,
        lerp(u, grad(p[AA + 1] & 15, x, y, z - 1), grad(p[BA + 1] & 15, x - 1, y, z - 1)),
        lerp(u, grad(p[AB + 1] & 15, x, y - 1, z - 1), grad(p[BB + 1] & 15, x - 1, y - 1, z - 1)),
      ),
    );
  };
}

// 3-D simplex noise (Ashima Arts / Stefan Gustavson, MIT) for the Sun's animated surface.
export const GLSL_SNOISE = /* glsl */ `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 10.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.5 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 105.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}`;

const BAKE_VS = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// Noise in the bake shaders is one lookup into a tileable 3-D noise texture (made once, below).
// Hundreds of inlined analytic noise calls would take the Direct3D shader compiler tens of seconds.
const NOISE_VOX = 160,
  NOISE_PERIOD = 32,
  NOISE_RANGE = 2.5;
const NOISE3D_FS = /* glsl */ `
varying vec2 vUv;
uniform float uLayer;
vec4 hash44(vec4 p4) {
  p4 = fract(p4 * vec4(0.1031, 0.1030, 0.0973, 0.1099));
  p4 += dot(p4, p4.wzxy + 33.33);
  return fract((p4.xxyz + p4.yzzw) * p4.zywx);
}
vec3 grad(vec3 c) { return normalize(hash44(vec4(mod(c, ${NOISE_PERIOD}.0), 17.0)).xyz * 2.0 - 1.0 + 1e-4); }
void main() {
  vec3 q = vec3(vUv, (uLayer + 0.5) / ${NOISE_VOX}.0) * ${NOISE_PERIOD}.0;   // periodic gradient (Perlin) noise
  vec3 i0 = floor(q), f = q - i0;
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float n = 0.0;
  for (int k = 0; k < 8; k++) {
    vec3 o = vec3(float(k & 1), float((k >> 1) & 1), float(k >> 2));
    vec3 w = mix(1.0 - u, u, o);
    n += w.x * w.y * w.z * dot(grad(i0 + o), f - o);
  }
  float v = clamp(n * 1.4 / ${NOISE_RANGE.toFixed(1)} + 0.5, 0.0, 1.0) * 255.0;
  gl_FragColor = vec4(floor(v) / 255.0, fract(v), 0.0, 1.0);   // 16-bit value split over two 8-bit channels
}`;

const BAKE_PRELUDE = /* glsl */ `
precision highp sampler3D;
varying vec2 vUv;
uniform float uSrgbOut;
uniform float uSeed;
uniform int uOne;     // always 1: dynamic loop bounds stop the D3D shader compiler from unrolling
uniform sampler3D uNoise3;
#define DEG 0.017453292519943295
#define PI_ 3.141592653589793
float snoise(vec3 p) {
  vec4 t = texture(uNoise3, p * ${(1 / NOISE_PERIOD).toFixed(6)});
  return (t.r + t.g * (1.0 / 255.0) - 0.5) * ${NOISE_RANGE.toFixed(1)};
}
float sq(float x) { return x * x; }
// smoothstep that also accepts edge0 > edge1 (GLSL's own is undefined there)
float sstep(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
vec4 hash44(vec4 p4) {
  p4 = fract(p4 * vec4(0.1031, 0.1030, 0.0973, 0.1099));
  p4 += dot(p4, p4.wzxy + 33.33);
  return fract((p4.xxyz + p4.yzzw) * p4.zywx);
}
float fbm(vec3 p, int oct) {
  float a = 0.5, s = 0.0, n = 0.0;
  for (int i = 0; i < oct * uOne; i++) {   // uOne keeps the loop rolled at every call site
    s += a * snoise(p); n += a;
    p = p * 2.02 + vec3(1.7, -2.3, 0.9); a *= 0.5;
  }
  return 1.25 * s / n;
}
float ridged(vec3 p, int oct) {
  float a = 0.5, s = 0.0, n = 0.0;
  for (int i = 0; i < oct * uOne; i++) {   // uOne keeps the loop rolled at every call site
    float r = 1.0 - abs(snoise(p));
    s += a * r * r; n += a;
    p = p * 2.03 + vec3(3.1, 1.3, -2.2); a *= 0.5;
  }
  return s / n;
}
vec3 sph(float latD, float lonD) { float la = latD * DEG, lo = lonD * DEG; return vec3(cos(la) * cos(lo), sin(la), cos(la) * sin(lo)); }
float angBetween(vec3 a, vec3 b) { return 2.0 * asin(clamp(length(a - b) * 0.5, 0.0, 1.0)); }
// Local east / north coordinates of p in the tangent plane at c.
vec2 tangentXY(vec3 p, vec3 c) {
  vec3 e = vec3(-c.z, 0.0, c.x);
  float el = length(e);
  e = el > 1e-5 ? e / el : vec3(0.0, 0.0, 1.0);
  vec3 n = cross(e, c);
  return vec2(dot(p, e), dot(p, n));
}
// Elliptical distance (1 at the edge) from a patch centered at (lat, lon), radii in degrees.
float blobE(vec3 p, float latD, float lonD, float rLatD, float rLonD) {
  vec3 c = sph(latD, lonD);
  if (dot(p, c) < 0.05) return 99.0;
  vec2 t = tangentXY(p, c);
  return length(vec2(t.x / (rLonD * DEG), t.y / (rLatD * DEG)));
}
// Angular distance from p to the great-circle arc A–B.
float arcDist(vec3 p, vec3 A, vec3 B) {
  vec3 n = cross(A, B);
  float nl = length(n);
  if (nl < 1e-6) return angBetween(p, A);
  n /= nl;
  float pn = dot(p, n);
  vec3 q = p - n * pn;
  float ql = length(q);
  if (ql < 1e-6) return 1.5707963;
  q /= ql;
  if (angBetween(q, A) + angBetween(q, B) <= angBetween(A, B) + 1e-3) return asin(clamp(abs(pn), 0.0, 1.0));
  return min(angBetween(p, A), angBetween(p, B));
}
vec3 srgbToLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec4 surface(vec3 p, float lat, float lon, vec2 uv);
void main() {
  float lon = (vUv.x - 0.5) * 2.0 * PI_;
  float lat = (vUv.y - 0.5) * PI_;
  vec3 p = vec3(cos(lat) * cos(lon), sin(lat), cos(lat) * sin(lon));
  vec4 s = surface(p, lat, lon, vUv);
  vec3 c = clamp(s.rgb, 0.0, 1.0);
  if (uSrgbOut > 0.5) c = srgbToLinear(c);
  gl_FragColor = vec4(c, clamp(s.a, 0.0, 1.0));
}`;

// ---------- Rocky & icy bodies: one shader, per-body features chosen by uBody ----------
const ROCKY_SRC = /* glsl */ `
#define B_MIRANDA 10
#define B_TITANIA 11
#define B_OBERON 12
uniform int uBody;
uniform vec3 uDark;
uniform vec3 uLight;
uniform vec3 uTint;
uniform float uTintAmt;
uniform float uAlbVar;
uniform float uNoiseFreq;
uniform float uHScale;
uniform vec4 uCraterField;   // base frequency, density, octaves, depth
uniform vec3 uCraterLook;    // fraction of fresh craters, ejecta brightness, floor darkening
uniform vec4 uMaria[32];     // dark patches: lat, lon, rLat, amount
uniform vec4 uMariaS[32];    // rLon, edge noise, flattening
uniform int uMariaN;
uniform vec4 uBright[16];    // bright patches / basins: lat, lon, rLat, rLon
uniform vec2 uBrightX[16];   // albedo change, height change
uniform int uBrightN;
uniform vec4 uNamed[12];     // named craters: lat, lon, radius (deg), depth
uniform vec2 uNamedX[12];    // fresh (0/1)
uniform int uNamedN;
uniform vec4 uRays[6];       // ray systems: lat, lon, crater radius, ray length (deg)
uniform vec2 uRaysX[6];      // brightness, angular frequency
uniform int uRaysN;
uniform vec4 uVolc[8];       // shield volcanoes: lat, lon, radius (deg), height
uniform int uVolcN;
uniform vec2 uPoly[12];      // canyon polyline (lon, lat)
uniform int uPolyN;
uniform vec2 uPolyX;         // width (deg), depth

float craterProfile(float t, float big) {
  float h = 0.0;
  if (t < 1.0) h = t * t - 1.0 + big * 0.45 * exp(-sq(t / 0.13));   // bowl + central peak
  h += 0.34 * exp(-sq((t - 1.0) / 0.2));                             // raised rim
  if (t > 1.0) h += 0.06 * max(0.0, 2.3 - t) / 1.3;                  // ejecta blanket
  return h;
}
// Cellular crater field: each octave scatters jittered craters on a 3-D lattice.
void craterField(vec3 p, float latD, inout float alb, inout float h) {
  int oct = int(uCraterField.z + 0.5);
  float dens = uCraterField.y;
  if (dens <= 0.0) return;
  float freq = uCraterField.x;
  for (int o = 0; o < oct; o++) {
    vec3 q = p * freq;
    vec3 iq = floor(q);
    float depth = uCraterField.w * pow(0.6, float(o));
    for (int x = -uOne; x <= uOne; x++)
    for (int y = -uOne; y <= uOne; y++)
    for (int z = -uOne; z <= uOne; z++) {
      vec3 cell = iq + vec3(float(x), float(y), float(z));
      vec4 hs = hash44(vec4(cell, uSeed + float(o) * 7.13));
      if (hs.w > dens) continue;
      vec3 c = cell + 0.15 + 0.7 * hs.xyz;
      float r = 0.16 + 0.3 * fract(hs.w * 13.7 + hs.x * 7.1);
      float t = length(q - c) / r;
      if (t > 2.3) continue;
      float fresh = step(fract(hs.y * 31.7 + hs.z * 11.3), uCraterLook.x);
      float big = (o == 0 && r > 0.36) ? 1.0 : 0.0;
      if (t < 1.0) h *= 0.35 + 0.65 * t;
      h += depth * craterProfile(t, big);
      alb += fresh * (uCraterLook.y * exp(-sq((t - 1.0) / 0.55)) + (t < 1.0 ? 0.04 : 0.0));
      alb -= (1.0 - fresh) * (t < 1.0 ? 0.035 * uCraterLook.z : 0.0);
    }
    freq *= 2.0;
  }
}

void midHook(vec3 p, float latD, float lonD, inout float alb, inout float h) {
#ifdef HOOK_MIRANDA
  if (uBody == B_MIRANDA) {
    for (int i = 0; i < uOne * 3; i++) {                                                // coronae
      vec3 cc = i == 0 ? vec3(-20.0, 75.0, 30.0) : (i == 1 ? vec3(-30.0, -105.0, 32.0) : vec3(-65.0, -30.0, 22.0));
      float t = angBetween(p, sph(cc.x, cc.y)) / (cc.z * DEG);
      float s = sstep(1.0, 0.7, t);
      alb += 0.22 * sin(t * 28.0) * s;
      h += 0.25 * sin(t * 28.0 + 1.0) * s;
    }
  }
#endif
#ifdef HOOK_TITANIA
  if (uBody == B_TITANIA) {
    for (int i = 0; i < uOne * 6; i++) {                                                // fault canyons
      vec4 r = hash44(vec4(float(i), 23.0, 1.0, 2.0));
      float a1 = (r.x - 0.5) * 100.0, o1 = (r.y - 0.5) * 360.0;
      float a2 = clamp(a1 + (r.z - 0.5) * 70.0, -85.0, 85.0), o2 = o1 + (r.w - 0.5) * 90.0;
      float w = exp(-sq(arcDist(p, sph(a1, o1), sph(a2, o2)) / DEG));
      h -= 0.6 * w; alb -= 0.1 * w;
    }
  }
#endif
}

vec4 surface(vec3 p, float lat, float lon, vec2 uv) {
  float latD = lat / DEG, lonD = lon / DEG;
  float alb = 0.5 + uAlbVar * fbm(p * uNoiseFreq + 11.0, 5) + 0.1 * fbm(p * 22.0, 3);
  float h = 0.3 * fbm(p * 5.0 + 3.0, 6);
  float mw = 0.0, mf = 0.0;
  for (int i = 0; i < uMariaN; i++) {
    vec4 m = uMaria[i];
    vec4 ms = uMariaS[i];
    float w = 1.0 - sstep(0.5, 1.15, blobE(p, m.x, m.y, m.z, ms.x) + ms.y * (snoise(p * 2.5 + 13.7) + 0.5 * snoise(p * 6.0 + 2.1)));
    mw = max(mw, m.w * w);
    mf = max(mf, ms.z * w);
  }
  alb -= mw;
  h = h * (1.0 - mf) - 0.12 * mf;
  for (int i = 0; i < uBrightN; i++) {
    vec4 b = uBright[i];
    float w = 1.0 - sstep(0.6, 1.1, blobE(p, b.x, b.y, b.z, b.w) + 0.15 * snoise(p * 4.0 + 13.7));
    alb += uBrightX[i].x * w;
    h += uBrightX[i].y * w;
  }
  for (int i = 0; i < uVolcN; i++) {
    vec4 v = uVolc[i];
    float t = angBetween(p, sph(v.x, v.y)) / (v.z * DEG);
    float vv = max(0.0, 1.0 - t);
    vv = vv * vv * (3.0 - 2.0 * vv);
    h += v.w * vv - v.w * 0.25 * exp(-sq(t / 0.12));   // shield + summit caldera
    alb += 0.04 * vv;
  }
  if (uPolyN > 1) {
    float dmin = 10.0;
    for (int i = 0; i < uPolyN - 1; i++) {
      dmin = min(dmin, arcDist(p, sph(uPoly[i].y, uPoly[i].x), sph(uPoly[i + 1].y, uPoly[i + 1].x)));
    }
    float w = exp(-sq(dmin / (uPolyX.x * DEG)));
    h -= uPolyX.y * w;
    alb -= 0.18 * w;
  }
  craterField(p, latD, alb, h);
  for (int i = 0; i < uNamedN; i++) {
    vec4 c = uNamed[i];
    float t = angBetween(p, sph(c.x, c.y)) / (c.z * DEG);
    if (t > 2.3) continue;
    float fresh = uNamedX[i].x;
    if (t < 1.0) h *= 0.35 + 0.65 * t;
    h += c.w * craterProfile(t, c.z > 3.0 ? 1.0 : 0.0);
    alb += fresh * (uCraterLook.y * exp(-sq((t - 1.0) / 0.55)) + (t < 1.0 ? 0.04 : 0.0));
    alb -= (1.0 - fresh) * (t < 1.0 ? 0.035 * uCraterLook.z : 0.0);
  }
  for (int i = 0; i < uRaysN; i++) {
    vec4 r = uRays[i];
    vec2 rx = uRaysX[i];
    vec3 c = sph(r.x, r.y);
    float d = angBetween(p, c);
    float rr = r.z * DEG, len = r.w * DEG;
    if (d < rr || d > len) continue;
    vec2 t = tangentXY(p, c);
    float ang = atan(t.y, t.x);
    float n = 0.75 * snoise(vec3(cos(ang) * rx.y + 7.3, sin(ang) * rx.y, float(i) * 3.3));
    float n2 = 0.75 * snoise(vec3(cos(ang) * rx.y * 3.0, sin(ang) * rx.y * 3.0, 9.1));
    float ray = pow(max(0.0, n * 1.7 + n2 * 0.5), 2.0);
    alb += rx.x * ray * exp(-3.2 * (d - rr) / (len - rr)) + rx.x * 0.3 * exp(-sq((d - rr) / (rr * 1.6)));
  }
  midHook(p, latD, lonD, alb, h);
  float a = clamp(alb, 0.0, 1.15);
  vec3 col = mix(uDark, uLight, a);
  if (uTintAmt > 0.0) col = mix(col, uTint * a, sstep(-0.3, 0.5, 0.75 * snoise(p * 1.7 + 40.0)) * uTintAmt);
  return vec4(col, 0.5 + h * uHScale);
}`;

// ---------- Banded gas / ice giants (and Titan's haze) ----------
const GIANT_SRC = /* glsl */ `
uniform int uBody;            // 1 = Saturn (polar hexagon), 2 = Neptune (cirrus streaks)
uniform float uStopLat[24];
uniform vec3 uStopCol[24];
uniform int uStopN;
uniform float uTurb;
uniform float uTF;
uniform float uStreak;
uniform vec4 uStorm[20];      // lat, lon, rLat, rLon
uniform vec4 uStormCore[20];  // core color, opacity
uniform vec4 uStormRing[20];  // collar color, opacity
uniform float uStormSwirl[20];
uniform int uStormN;
vec3 palette(float v) {
  if (v <= uStopLat[0]) return uStopCol[0];
  for (int i = 1; i < uStopN; i++) {
    if (v <= uStopLat[i]) return mix(uStopCol[i - 1], uStopCol[i], (v - uStopLat[i - 1]) / (uStopLat[i] - uStopLat[i - 1]));
  }
  return uStopCol[uStopN - 1];
}
vec4 surface(vec3 p, float lat, float lon, vec2 uv) {
  float latD = lat / DEG;
  float tf = uTF;
  // Turbulence stretched along longitude (high frequency across latitude) makes wavy belts and zones.
  float t1 = fbm(vec3(p.x * tf * 2.0 + 3.1, p.y * tf, p.z * tf * 2.0), 4);              // wavy belt edges
  float t2 = fbm(vec3(p.x * tf * 5.0 + 9.0, p.y * tf * 15.0, p.z * tf * 5.0), 4);       // fine mottling
  vec3 col = palette(latD + uTurb * (2.4 * t1 + 0.9 * t2));
  float streak = 0.45 * snoise(vec3(p.x * 5.0 + 20.0, p.y * 60.0, p.z * 5.0)) + 0.3 * snoise(vec3(p.x * 12.0, p.y * 120.0, p.z * 12.0));
  col *= 1.0 + uStreak * streak + 0.12 * t2;
  for (int i = 0; i < uStormN; i++) {
    vec4 s = uStorm[i];
    vec3 c = sph(s.x, s.y);
    if (angBetween(p, c) > max(s.z, s.w) * 1.9 * DEG) continue;
    vec2 t = tangentXY(p, c);
    vec2 uvw = vec2(t.x / (s.w * DEG), t.y / (s.z * DEG));
    float e = length(uvw);
    float ang = atan(uvw.y, uvw.x) + uStormSwirl[i] * (1.0 - min(1.0, e));
    float sw = 0.75 * snoise(vec3(cos(ang) * 2.5 * e + 5.0, sin(ang) * 2.5 * e, e * 3.0 + float(i)));
    float ee = e + 0.1 * sw;
    col = mix(col, uStormRing[i].rgb, exp(-sq((ee - 1.08) / 0.13)) * uStormRing[i].a);
    float w = 1.0 - sstep(0.75, 1.1, ee);
    col = mix(col, uStormCore[i].rgb * (0.85 + 0.25 * sw + 0.1 * (1.0 - ee)), w * uStormCore[i].a);
  }
  if (uBody == 1 && latD > 62.0) {
    float d = angBetween(p, vec3(0.0, 1.0, 0.0));
    float seg = mod(atan(p.z, p.x) + 0.3, PI_ / 3.0) - PI_ / 6.0;
    float rh = 12.0 * DEG * cos(PI_ / 6.0) / cos(seg);
    col = mix(col, ${glc('#7d8d8a')}, exp(-sq((d - rh) / (1.1 * DEG))) * 0.75);
    if (d < rh) col = mix(col, ${glc('#8fa0a0')}, 0.35 * sstep(rh, rh * 0.6, d));
    col = mix(col, ${glc('#55605f')}, exp(-sq(d / (1.6 * DEG))) * 0.8);
  }
  if (uBody == 2) {
    float band = exp(-sq((latD + 27.0) / 4.0)) + exp(-sq((latD + 42.0) / 2.5)) * 0.8 + exp(-sq((latD - 28.0) / 3.0)) * 0.6;
    float s = 0.75 * snoise(vec3(p.x * 4.0 + 3.0, p.y * 50.0, p.z * 4.0));
    col = mix(col, ${glc('#eef3ff')}, clamp(band, 0.0, 1.0) * sstep(0.35, 0.65, s) * 0.85);
  }
  return vec4(col, 0.5);
}`;

// ---------- Earth: land mask & regional fields are drawn on 2-D canvases, then shaded here ----------
const MISC_SRC = /* glsl */ `
uniform int uMode;            // 0 Earth clouds, 1 Venus cloud deck, 2 Venus upper haze
uniform vec4 uCyc[8];         // cyclone axis (xyz) and radius (rad)
uniform float uCycS[8];       // cyclone twist (sign = hemisphere)
vec4 surface(vec3 p, float lat, float lon, vec2 uv) {
  float latD = lat / DEG;
  if (uMode == 0) {
    vec3 q = p;
    for (int i = 0; i < uOne * 8; i++) {
      vec3 ax = uCyc[i].xyz;
      float d = dot(q, ax);
      if (d > cos(uCyc[i].w)) {
        float t = 1.0 - angBetween(q, ax) / uCyc[i].w;
        float ang = uCycS[i] * t * t;
        q = q * cos(ang) + cross(ax, q) * sin(ang) + ax * d * (1.0 - cos(ang));   // Rodrigues swirl
      }
    }
    float q1 = fbm(q * 1.6 + 5.0, 3), q2 = fbm(q * 1.6 + vec3(9.0, 2.0, 0.0), 3);
    float cN = fbm(vec3(q.x * 3.0 + q1 * 1.6, q.y * 4.5 + q2 * 1.6, q.z * 3.0 + q1), 5);
    float L = abs(latD);
    // ITCZ band, clear subtropics, mid-latitude storm tracks
    float prof = 0.13 * exp(-sq(L / 7.0)) - 0.17 * exp(-sq((L - 24.0) / 9.0)) + 0.12 * exp(-sq((L - 57.0) / 12.0)) - 0.04 * sstep(75.0, 90.0, L);
    float v = sstep(0.0, 0.38, cN + prof + 0.06);
    v *= 0.72 + 0.28 * (snoise(q * 40.0) * 0.5 + 0.5);
    return vec4(vec3(pow(v, 1.15)), 1.0);
  }
  // Venus: cloud deck (1) and upper haze (2), sheared into the chevron "Y" pattern
  {
    float sh = uMode == 1 ? 1.5 : -1.2;                                           // chevron ("Y") shear
    float lo2 = lon + sh * abs(sin(lat));
    vec3 pp = vec3(cos(lat) * cos(lo2), p.y, cos(lat) * sin(lo2));
    if (uMode == 1) {
      float n = fbm(vec3(pp.x * 2.2 + 1.0, pp.y * 6.0, pp.z * 2.2), 5);
      float n2 = fbm(vec3(pp.x * 7.0, pp.y * 18.0, pp.z * 7.0), 3);
      float v = clamp(0.62 + 0.55 * n + 0.15 * n2 - 0.1 * pow(abs(sin(lat)), 3.0), 0.0, 1.0);
      return vec4(mix(${glc('#9c7a45')}, ${glc('#f3e2b8')}, v), 0.5);
    }
    float n = fbm(vec3(pp.x * 3.0, pp.y * 10.0, pp.z * 3.0), 5);
    return vec4(vec3(sstep(0.0, 0.5, n + 0.1) * 0.55), 1.0);
  }
}`;

// ---------- Bake machinery ----------
// All bake programs compile in parallel when the browser supports it.
const rockyDefines = { HOOK_MIRANDA: '', HOOK_TITANIA: '' };
let bakeScene = null,
  bakeCam = null,
  bakeQuad = null,
  noise3D = null;
const bakeMats = [];
function makeNoise3D() {
  const rt = new THREE.WebGL3DRenderTarget(NOISE_VOX, NOISE_VOX, NOISE_VOX);
  rt.depthBuffer = false;
  const t = rt.texture;
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  t.generateMipmaps = false;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  const mat = new THREE.ShaderMaterial({
    vertexShader: BAKE_VS,
    fragmentShader: NOISE3D_FS,
    uniforms: { uLayer: { value: 0 } },
    depthTest: false,
    depthWrite: false,
  });
  bakeQuad.material = mat;
  for (let z = 0; z < NOISE_VOX; z++) {
    mat.uniforms.uLayer.value = z;
    renderer.setRenderTarget(rt, z);
    renderer.render(bakeScene, bakeCam);
  }
  renderer.setRenderTarget(null);
  mat.dispose();
  return t;
}
function bakeMaterial(src, defines = {}) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: BAKE_VS,
    fragmentShader: BAKE_PRELUDE + src,
    defines,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  bakeMats.push(mat); // kept alive until all bakes finish so compiled programs are reused
  return mat;
}
function initBaker() {
  bakeScene = new THREE.Scene();
  bakeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  bakeQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  bakeQuad.frustumCulled = false;
  bakeScene.add(bakeQuad);
  noise3D = makeNoise3D();
}
// Compile every bake program up front, in parallel (KHR_parallel_shader_compile) where available.
export async function precompileBakers() {
  if (!bakeScene) initBaker();
  const sc = new THREE.Scene();
  const mats = [bakeMaterial(ROCKY_SRC, rockyDefines), bakeMaterial(GIANT_SRC), bakeMaterial(MISC_SRC)];
  for (const m of mats) {
    const q = new THREE.Mesh(bakeQuad.geometry, m);
    q.frustumCulled = false;
    sc.add(q);
  }
  const rt = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  renderer.setRenderTarget(rt); // program variants depend on the render target, so compile as they will be used
  const done = renderer.compileAsync
    ? renderer.compileAsync(sc, bakeCam)
    : (renderer.compile(sc, bakeCam), Promise.resolve());
  renderer.setRenderTarget(null);
  await done;
  rt.dispose();
}
async function bake(src, w, h, uniforms, srgb, defines = {}) {
  if (!bakeScene) initBaker();
  const mat = bakeMaterial(src, defines);
  const u = (mat.uniforms = {
    uSrgbOut: { value: srgb ? 1 : 0 },
    uSeed: { value: 0 },
    uOne: { value: 1 },
    uNoise3: { value: noise3D },
  });
  for (const k in uniforms) u[k] = { value: uniforms[k] };
  const rt = new THREE.WebGLRenderTarget(w, h, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    anisotropy: MAX_ANISO,
    colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace,
  });
  bakeQuad.material = mat;
  const bands = Math.max(1, Math.ceil((w * h) / (512 * 1024))); // at most ~0.5 Mpx per draw call
  const bh = Math.ceil(h / bands);
  rt.scissorTest = true;
  for (let i = 0; i < bands; i++) {
    rt.scissor.set(0, i * bh, w, Math.min(bh, h - i * bh));
    renderer.setRenderTarget(rt);
    renderer.render(bakeScene, bakeCam);
    renderer.getContext().flush();
  }
  rt.scissorTest = false;
  renderer.setRenderTarget(null);
  await new Promise((r) => setTimeout(r, 0));
  return rt.texture;
}
export function finishBaking() {
  for (const m of bakeMats) m.dispose();
  bakeMats.length = 0;
  noise3D?.dispose();
  noise3D = null;
}

const pad = (n, list, make, empty) => {
  const a = [];
  for (let i = 0; i < n; i++) a.push(i < list.length ? make(list[i]) : empty());
  return a;
};
const V4 = () => new THREE.Vector4(),
  V2 = () => new THREE.Vector2();
function rockyUniforms(c) {
  const maria = c.maria || [],
    bright = c.bright || [],
    named = c.named || [],
    rays = c.rays || [],
    volc = c.volc || [];
  const poly = c.poly ? c.poly.pts : [];
  return {
    uBody: c.body,
    uSeed: c.seed,
    uDark: v3(c.dark),
    uLight: v3(c.light),
    uTint: v3(c.tint || '#ffffff'),
    uTintAmt: c.tintAmt || 0,
    uAlbVar: c.albVar ?? 0.35,
    uNoiseFreq: c.noiseFreq ?? 3,
    uHScale: c.hScale ?? 0.3,
    uCraterField: new THREE.Vector4(...(c.craters || [0, 0, 0, 0])),
    uCraterLook: new THREE.Vector3(...(c.look || [0.12, 0.18, 1])),
    uMaria: pad(32, maria, (m) => new THREE.Vector4(m[0], m[1], m[2], m[4] ?? 0.32), V4),
    uMariaS: pad(32, maria, (m) => new THREE.Vector4(m[3] ?? m[2], m[5] ?? 0.16, m[6] ?? 0.6, 0), V4),
    uMariaN: maria.length,
    uBright: pad(16, bright, (b) => new THREE.Vector4(b[0], b[1], b[2], b[3]), V4),
    uBrightX: pad(16, bright, (b) => new THREE.Vector2(b[4], b[5]), V2),
    uBrightN: bright.length,
    uNamed: pad(
      12,
      named,
      (n) => new THREE.Vector4(n[0], n[1], n[2], n[4] ?? Math.pow(Math.min(1, n[2] / 8), 0.55)),
      V4,
    ),
    uNamedX: pad(12, named, (n) => new THREE.Vector2(n[3], 0), V2),
    uNamedN: named.length,
    uRays: pad(6, rays, (r) => new THREE.Vector4(r[0], r[1], r[2], r[3]), V4),
    uRaysX: pad(6, rays, (r) => new THREE.Vector2(r[4], r[5]), V2),
    uRaysN: rays.length,
    uVolc: pad(8, volc, (v) => new THREE.Vector4(...v), V4),
    uVolcN: volc.length,
    uPoly: pad(
      12,
      Array.from({ length: poly.length / 2 }, (_, i) => [poly[2 * i], poly[2 * i + 1]]),
      (q) => new THREE.Vector2(q[0], q[1]),
      V2,
    ),
    uPolyN: poly.length / 2,
    uPolyX: new THREE.Vector2(c.poly?.width ?? 1, c.poly?.depth ?? 0),
  };
}
function giantUniforms(c) {
  const stops = c.stops,
    storms = c.storms || [];
  return {
    uBody: c.body || 0,
    uSeed: c.seed,
    uStopLat: pad(
      24,
      stops,
      (s) => s[0],
      () => 0,
    ),
    uStopCol: pad(
      24,
      stops,
      (s) => v3(s[1]),
      () => new THREE.Vector3(),
    ),
    uStopN: stops.length,
    uTurb: c.turb,
    uTF: c.tf ?? 2,
    uStreak: c.streak,
    uStorm: pad(20, storms, (s) => new THREE.Vector4(s.lat, s.lon, s.rLat, s.rLon), V4),
    uStormCore: pad(20, storms, (s) => new THREE.Vector4(...hex(s.core), s.alpha ?? 1), V4),
    uStormRing: pad(
      20,
      storms,
      (s) => new THREE.Vector4(...hex(s.ring || '#000000'), s.ring ? (s.ringAlpha ?? 0.7) : 0),
      V4,
    ),
    uStormSwirl: pad(
      20,
      storms,
      (s) => s.swirl ?? 3,
      () => 0,
    ),
    uStormN: storms.length,
  };
}

// Rocky body recipes. Arrays: maria [lat, lon, rLat, rLon?, amount, edgeNoise, flatten],
// bright [lat, lon, rLat, rLon, albedo+, height+], named [lat, lon, r, fresh, depth?],
// rays [lat, lon, r, length, brightness, angular freq], volc [lat, lon, r, height].
const ROCKY = {
  miranda: {
    body: 10,
    seed: 1008,
    size: 1024,
    dark: '#6d6a65',
    light: '#cdc9c0',
    albVar: 0.2,
    craters: [3.5, 0.25, 5, 1],
  },
  titania: {
    body: 11,
    seed: 1009,
    size: 1024,
    dark: '#5f5852',
    light: '#b9b0a6',
    albVar: 0.2,
    craters: [3.5, 0.35, 6, 1],
  },
  eris: {
    body: 13,
    seed: 1013,
    size: 1024,
    dark: '#a89e91',
    light: '#f7f4ee',
    albVar: 0.45,
    craters: [3, 0.16, 5, 0.8],
    look: [0.1, 0.05, 1],
  },
  oberon: {
    body: 12,
    seed: 1010,
    size: 1024,
    dark: '#4f4741',
    light: '#ab9f94',
    albVar: 0.2,
    tint: '#a5856e',
    tintAmt: 0.3,
    craters: [3.5, 0.38, 6, 1],
    look: [0.15, 0.18, 4],
  },
};

const GIANTS = {
  saturn: {
    body: 1,
    seed: 606,
    size: 2048,
    turb: 1.4,
    tf: 2,
    streak: 0.05,
    stops: [
      [-90, '#8a8270'],
      [-72, '#a29773'],
      [-56, '#c3b089'],
      [-42, '#d6c496'],
      [-30, '#cdb17d'],
      [-19, '#e2cd9a'],
      [-9, '#ebd9aa'],
      [0, '#efddb0'],
      [8, '#e6d09d'],
      [15, '#d3b57e'],
      [22, '#e3cd99'],
      [32, '#c9ac79'],
      [45, '#d6c294'],
      [60, '#b9a681'],
      [72, '#9a9a8c'],
      [90, '#7b8a8f'],
    ],
  },
  uranus: {
    seed: 707,
    size: 1024,
    turb: 0.8,
    tf: 1.5,
    streak: 0.02,
    stops: [
      [-90, '#c4ecef'],
      [-60, '#b0e0e6'],
      [-35, '#9dd2d9'],
      [-15, '#93ccd4'],
      [0, '#8fc9d2'],
      [20, '#97ced7'],
      [45, '#a9dbe2'],
      [65, '#c2e9ed'],
      [90, '#d2f1f3'],
    ],
  },
  neptune: {
    body: 2,
    seed: 808,
    size: 1024,
    turb: 3.0,
    tf: 2,
    streak: 0.07,
    stops: [
      [-90, '#6793b7'],
      [-70, '#6d9cc2'],
      [-50, '#6a98be'],
      [-35, '#77aad5'],
      [-20, '#72a3cb'],
      [0, '#74a6cf'],
      [20, '#71a2cb'],
      [45, '#6d9cc3'],
      [70, '#6996bb'],
      [90, '#6793b7'],
    ],
    storms: [
      {
        lat: -20,
        lon: 10,
        rLat: 5.5,
        rLon: 11,
        core: '#3f6a94',
        ring: '#8fbbdc',
        swirl: 2.5,
        alpha: 0.9,
        ringAlpha: 0.3,
      }, // Great Dark Spot (Voyager 2, 1989)
      { lat: -55, lon: 120, rLat: 2.2, rLon: 3.5, core: '#4a769f', swirl: 2, alpha: 0.85 },
    ],
  },
  titan: {
    seed: 1005,
    size: 1024,
    turb: 4,
    tf: 1.5,
    streak: 0.03,
    stops: [
      [-90, '#a8713a'],
      [-50, '#c98f45'],
      [-10, '#d9a252'],
      [10, '#d9a454'],
      [50, '#c88c43'],
      [70, '#b07a3e'],
      [90, '#8f6a45'],
    ],
  },
};

export function bakeEarthClouds(size) {
  const cyc = [
    [54, -30, 13, 5],
    [-50, 60, 15, -5],
    [-48, -120, 12, -5],
    [46, 170, 14, 5],
    [17, -58, 5, 7],
    [-15, 82, 5, -7],
    [60, 100, 12, 4],
    [-58, 160, 14, -4],
  ];
  return bake(
    MISC_SRC,
    size,
    size / 2,
    {
      uMode: 0,
      uSeed: 99,
      uCyc: cyc.map(
        ([la, lo, r]) =>
          new THREE.Vector4(
            Math.cos(la * DEG) * Math.cos(lo * DEG),
            Math.sin(la * DEG),
            Math.cos(la * DEG) * Math.sin(lo * DEG),
            r * DEG,
          ),
      ),
      uCycS: cyc.map((c) => c[3]),
    },
    false,
  );
}
const MISC_EMPTY = { uCyc: pad(8, [], null, V4), uCycS: pad(8, [], null, () => 0) };
export async function bakeRocky(id, size) {
  const map = await bake(ROCKY_SRC, size, size / 2, rockyUniforms(ROCKY[id]), true, rockyDefines);
  TEX[id] = { map, bump: map };
}
export async function bakeGiant(id, size) {
  TEX[id] = { map: await bake(GIANT_SRC, size, size / 2, giantUniforms(GIANTS[id]), true) };
}
export const bakeMisc = (mode, w, srgb, seed) =>
  bake(MISC_SRC, w, w / 2, { ...MISC_EMPTY, uMode: mode, uSeed: seed }, srgb);

// ---------- Ring profiles (radial transparency + color) ----------
export function ringTexture(inner, outer, fn, N = 2048) {
  const d = new Uint8Array(N * 4),
    noise = makePerlin(4242),
    out = [0, 0, 0, 0];
  for (let i = 0; i < N; i++) {
    const x = inner + ((i + 0.5) / N) * (outer - inner);
    fn(x, noise, out);
    d[4 * i] = clamp(out[0] * 255, 0, 255);
    d[4 * i + 1] = clamp(out[1] * 255, 0, 255);
    d[4 * i + 2] = clamp(out[2] * 255, 0, 255);
    d[4 * i + 3] = clamp(out[3] * 255, 0, 255);
  }
  const t = new THREE.DataTexture(d, N, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}
export const RINGS = {
  // Saturn: radii in units of the equatorial radius (60,268 km)
  saturn: {
    inner: 1.11,
    outer: 2.35,
    fn: (x, n, o) => {
      const f = (s, off = 0) => 0.5 + 0.5 * n(x * s, 1.7 + off, 0.3);
      let a = 0,
        c = [0, 0, 0];
      if (x < 1.236) {
        a = 0.02 + 0.02 * f(300);
        c = [0.5, 0.46, 0.42];
      } // D ring
      else if (x < 1.527) {
        // C ring
        a = 0.08 + 0.1 * f(220) + 0.06 * Math.max(0, n(x * 900, 3, 1));
        c = [0.6, 0.55, 0.49];
        if (Math.abs(x - 1.29) < 0.004 || Math.abs(x - 1.452) < 0.0025) a = 0.01; // Colombo & Maxwell gaps
      } else if (x < 1.951) {
        // B ring
        const p = (x - 1.527) / 0.424;
        a =
          0.62 +
          0.33 * smooth(0, 0.3, p) -
          0.05 * smooth(0.85, 1, p) +
          0.12 * (f(700) - 0.5) +
          0.06 * (f(150, 2) - 0.5);
        const br = 0.88 + 0.12 * f(120, 5) + 0.06 * smooth(0.2, 0.6, p);
        c = [0.87 * br, 0.79 * br, 0.65 * br];
      } else if (x < 2.027) {
        // Cassini Division
        a = 0.05 + 0.06 * f(450);
        c = [0.45, 0.42, 0.39];
        if (x < 1.962) a = 0.012; // Huygens gap
      } else if (x < 2.269) {
        // A ring
        a = 0.62 - (0.14 * (x - 2.027)) / 0.242 + 0.08 * (f(600) - 0.5);
        c = [0.8, 0.73, 0.62];
        if (Math.abs(x - 2.2166) < 0.0028) a = 0.0; // Encke gap
        if (Math.abs(x - 2.265) < 0.0007) a = 0.0; // Keeler gap
      } else if (Math.abs(x - 2.326) < 0.0035) {
        a = 0.55 * (1 - Math.abs(x - 2.326) / 0.0035);
        c = [0.82, 0.78, 0.7];
      } // F ring
      o[0] = c[0];
      o[1] = c[1];
      o[2] = c[2];
      o[3] = clamp(a, 0, 1);
    },
  },
  // Uranus: narrow dark rings (6, 5, 4, α, β, η, γ, δ, λ, ε); widths exaggerated so they resolve on screen
  uranus: {
    inner: 1.6,
    outer: 2.04,
    fn: (x, n, o) => {
      const R = [
        [1.637, 0.0016, 0.45],
        [1.652, 0.0016, 0.45],
        [1.666, 0.0016, 0.45],
        [1.75, 0.002, 0.55],
        [1.786, 0.002, 0.55],
        [1.846, 0.0014, 0.35],
        [1.863, 0.0018, 0.5],
        [1.89, 0.002, 0.55],
        [1.957, 0.0014, 0.25],
        [2.001, 0.0045, 0.85],
      ];
      let a = 0;
      for (const [r, w, al] of R) a = Math.max(a, al * Math.exp(-(((x - r) / w) ** 2)));
      o[0] = 0.6;
      o[1] = 0.62;
      o[2] = 0.65;
      o[3] = a;
    },
  },
  neptune: {
    inner: 1.65,
    outer: 2.6,
    fn: (x, n, o) => {
      let a = 0.06 * Math.exp(-(((x - 1.692) / 0.04) ** 2)); // Galle
      a = Math.max(a, 0.35 * Math.exp(-(((x - 2.148) / 0.003) ** 2))); // Le Verrier
      if (x > 2.15 && x < 2.31) a = Math.max(a, 0.035); // Lassell
      a = Math.max(a, 0.2 * Math.exp(-(((x - 2.31) / 0.002) ** 2))); // Arago
      a = Math.max(a, 0.4 * Math.exp(-(((x - 2.541) / 0.003) ** 2))); // Adams
      o[0] = 0.62;
      o[1] = 0.6;
      o[2] = 0.6;
      o[3] = a;
    },
  },
  jupiter: {
    inner: 1.4,
    outer: 1.81,
    fn: (x, n, o) => {
      let a = 0.012 * smooth(1.4, 1.7, x); // halo
      if (x > 1.72) a = 0.06 + 0.02 * n(x * 300, 1, 1); // main ring
      o[0] = 0.62;
      o[1] = 0.52;
      o[2] = 0.44;
      o[3] = a;
    },
  },
};
