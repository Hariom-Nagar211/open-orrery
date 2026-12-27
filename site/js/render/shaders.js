/* =====================================================================
   SHADERS
   All shaders work in coordinates relative to the body's center, computed in
   double precision on the CPU, so lighting stays precise at any scale.
   ===================================================================== */
import { ARC_SPANS, COUNT, DUST_AIM, LEVELS, NORM, POWER, START, SURGE, SURGE_WITHIN } from '../astro/ringlight.js';
import { GLSL_SNOISE } from './painted.js';

const number = (x) => x.toFixed(6);

const GLSL_OCCLUSION = /* glsl */ `
uniform vec4 uOcc[4];      // occluders: xyz = center relative to this body, w = radius
uniform int uOccN;
uniform float uSunAng;     // true angular radius of the Sun seen from this body
// Fraction of the solar disk visible from P (soft umbra / penumbra / antumbra).
float occlusion(vec3 P, vec3 L) {
  float vis = 1.0;
  for (int k = 0; k < 4; k++) {
    if (k >= uOccN) break;
    vec3 C = uOcc[k].xyz - P;
    float dc = length(C);
    float along = dot(C, L);
    float rc = uOcc[k].w;
    if (along <= 0.0 || dc <= rc) continue;
    float ac = asin(rc / dc);
    float sep = asin(clamp(length(cross(C, L)) / dc, 0.0, 1.0));
    float sa = uSunAng;
    float hi = ac + sa;
    if (sep >= hi) continue;
    float lo = abs(ac - sa);
    float minV = ac >= sa ? 0.0 : 1.0 - (ac * ac) / (sa * sa);
    vis *= mix(minV, 1.0, smoothstep(lo, hi, sep));
  }
  return vis;
}`;

// Saturn's main rings from the row of numbers made by pyramid() in astro/ringlight.js, at r km from the center and averaged
// over so many km: color × albedo, and the share of light stopped by the ring seen from straight above.
const GLSL_RING_PROFILE = /* glsl */ `
uniform highp sampler2D uProfile;
vec4 ringLevel(float km, int k) {
  int n = ${COUNT} >> k, start = ${2 * COUNT} - (${2 * COUNT} >> k);
  float s = clamp(km / float(1 << k) - 0.5, 0.0, float(n - 1));
  int a = start + int(s), b = min(a + 1, start + n - 1), w = textureSize(uProfile, 0).x;
  return mix(texelFetch(uProfile, ivec2(a % w, a / w), 0), texelFetch(uProfile, ivec2(b % w, b / w), 0), fract(s));
}
vec4 ringProfile(float r, float over) {
  float km = r - ${number(START)}, level = clamp(log2(max(over, 1.0)), 0.0, ${number(LEVELS - 1.001)});
  int k = int(level);
  vec4 s = mix(ringLevel(km, k), ringLevel(km, k + 1), fract(level));
  return vec4(s.rgb, s.a * s.a);
}
// Share of a stretch around r that lies on the main rings at all
float ringCover(float r, float over) {
  float km = r - ${number(START)}, h = 0.5 * max(over, 0.01);
  return clamp((min(km + h, ${number(COUNT)}) - max(km - h, 0.0)) / (2.0 * h), 0.0, 1.0);
}
float ringDepth(float stopped) { return -log(1.0 - min(stopped, 0.997)); }`;

// Sunlight scattered once on its way through the air, plus a rough share for light scattered more often. Lengths are in
// radii of the world; see looks.js for the numbers. Air thins out as exp(-height / scale height), so its thickness
// along a straight line toward the Sun has a closed form (Schüler's approximation of the Chapman function).
const GLSL_AIR = /* glsl */ `
uniform vec3 uClear;      // optical thickness looking straight up: clear air,
uniform vec3 uHaze;       // and haze,
uniform vec3 uHazeWhite;  // its share of light given back,
uniform vec3 uHazeAim;    // and how strongly it throws light forward
uniform vec3 uAir;        // scale height, top, and how much the air is thinned where it is drawn deeper than it is
uniform vec3 uPole;
uniform float uSquash;    // polar / equatorial radius
// Stretch along the pole so that a flattened planet becomes a sphere.
vec3 unsquash(vec3 v) { return v + uPole * dot(v, uPole) * (1.0 / uSquash - 1.0); }
float towardSun(float height, float mu) {   // relative to straight up from the ground
  float X = 1.0 / uAir.x, h = height * X, c = sqrt(1.5707963 * (X + h));
  if (mu >= 0.0) return c / ((c - 1.0) * mu + 1.0) * exp(-h);
  float s = sqrt(1.0 - mu * mu), low = s * (X + h);   // the ray first dips to its lowest point
  return 2.0 * sqrt(1.5707963 * low) * exp(min(X - low, 60.0)) - c / ((c - 1.0) * -mu + 1.0) * exp(-h);
}
// Light arriving at a from direction d over the given length. even > 0.5: densest halfway, else densest at the far end.
vec3 airlight(vec3 a, vec3 d, float len, float even, vec3 L, out vec3 through) {
  float cs = dot(d, L), depth = 0.0, last = 0.0;
  vec3 g = uHazeAim, all = uClear + uHaze, sum = vec3(0.0);
  vec3 once = uClear * 0.1875 * (1.0 + cs * cs) + uHaze * uHazeWhite * 0.25 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * cs, vec3(1.5));
  vec3 often = (uClear + uHaze * uHazeWhite * uHazeWhite) * 0.16;
  for (int i = 0; i < AIR_STEPS; i++) {
    float f = (float(i) + 1.0) / float(AIR_STEPS), u = 2.0 * f - 1.0;
#ifdef THICK
    float t = len * f, dt = t - last;       // nothing deep down is visible, so spread the steps evenly
#else
    float t = len * (even > 0.5 ? 0.5 + 0.5 * u * (0.35 + 0.65 * u * u) : f * (2.0 - f)), dt = t - last;
#endif
    vec3 p = a + d * (last + 0.5 * dt);
    last = t;
    float r = length(p), h = max(r - 1.0, 0.0), n = uAir.z * exp(-h / uAir.x) * dt / uAir.x;
    depth += 0.5 * n;
    vec3 lost = all * (depth + uAir.z * max(towardSun(h, dot(p, L) / r), 0.0));
    sum += n * (once * exp(-lost) + often * exp(-0.4 * lost));
    depth += 0.5 * n;
  }
  through = exp(-all * depth);
  return sum;
}`;

export const PLANET_VS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
varying vec3 vRel;
varying vec3 vN;
varying vec3 vT;
void main() {
  vUv = uv;
  mat3 m = mat3(modelMatrix);
  vRel = m * position;
  vN = normalize(transpose(inverse(m)) * normal);
  vT = m * vec3(position.z, 0.0, -position.x);   // eastward tangent of the UV sphere
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}`;

export const PLANET_FS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec2 vUv;
uniform sampler2D uMap;
uniform vec3 uSunRel;
uniform vec3 uCamRel;
uniform float uAmbient;
uniform vec3 uUmbraTint;
uniform float uDrift;     // turns the map against the ground, for clouds
uniform float uGain;
uniform float uLunar;
uniform vec4 uShine;      // light from the planet this moon goes around: strength, direction
#ifdef HAS_DETAIL
// Three windows of map tiles around the point below the camera, coarse to fine (see detail.js).
uniform sampler2D uTiles0, uTiles1, uTiles2;
uniform sampler2D uReady0, uReady1, uReady2;   // one texel per tile: 1 = loaded
uniform vec4 uWindow[3];                       // columns, rows, center (in tiles)
uniform vec3 uBlur;
uniform float uGrid;
// A map enlarged far beyond its own pixels shows them, and the 8-pixel blocks of its compression. Four lookups
// placed between the pixels blend 16 of them into a smooth picture.
vec4 smoothly(sampler2D map, vec2 uv, float lod) {
  vec2 size = vec2(textureSize(map, int(lod + 0.5))), at = uv * size - 0.5, f = fract(at), i = at - f;
  vec2 g = 1.0 - f, w0 = g * g * g / 6.0, w3 = f * f * f / 6.0, w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 a = w0 + w1, b = w2 + w3, p = (i - 0.5 + w1 / a) / size, q = (i + 1.5 + w3 / b) / size;
  float l = floor(lod + 0.5);
  return a.y * (a.x * textureLod(map, vec2(p.x, p.y), l) + b.x * textureLod(map, vec2(q.x, p.y), l)) +
         b.y * (a.x * textureLod(map, vec2(p.x, q.y), l) + b.x * textureLod(map, vec2(q.x, q.y), l));
}
vec3 sharpen(vec3 color, vec3 base, sampler2D tiles, sampler2D ready, vec4 w, float blur, vec2 gx, vec2 gy) {
  if (w.x == 0.0) return color;
  vec2 d = vec2((fract(vUv.x - w.z / w.x + 0.5) - 0.5) * w.x, (1.0 - vUv.y) * w.y - w.w);
  float far = max(abs(d.x), abs(d.y)), reach = uGrid * 0.5;
  if (far > reach) return color;
  vec2 at = (w.zw + d) / uGrid, k = vec2(w.x, -w.y) / uGrid;
  float seen = texelFetch(ready, ivec2(mod(floor(w.zw + d), uGrid)), 0).r * (1.0 - smoothstep(reach - 1.0, reach - 0.55, far));
  if (seen == 0.0) return color;
  vec4 fine = textureGrad(tiles, at, gx * k, gy * k);
  vec4 soft = textureLod(tiles, at, blur);
  if (fine.a < 0.05 || soft.a < 0.05) return color;
  vec3 ratio = (fine.rgb / fine.a + 0.02) / (soft.rgb / soft.a + 0.02);
  return mix(color, base * clamp(ratio, 0.25, 3.0), seen * smoothstep(0.2, 0.7, soft.a));
}
#endif
#ifdef HAS_RELIEF
uniform sampler2D uRelief;
uniform float uReliefOn;
#endif
#ifdef HAS_BUMP
uniform sampler2D uBump;
uniform float uBumpScale;
#endif
#ifdef IS_EARTH
uniform sampler2D uAux;     // water mask
uniform sampler2D uNight;   // city lights
uniform sampler2D uClouds;
uniform float uCloudy;      // 0 = clouds switched off
uniform sampler2D uDay0, uDay1;   // Earth as photographed on a day (color, cloudiness), and the day after it in a cross-fade
uniform vec2 uDay;          // how far such a day replaces the built-in map and clouds, and how far uDay1 replaces uDay0
vec4 photo(sampler2D map, float lod) { return lod < -0.3 ? smoothly(map, vUv, 0.0) : texture2D(map, vUv); }
const float CLOUD_TOP = 0.0016;   // 10 km
// The cloud map repeated smaller, folded back and forth between 36° north and south.
vec2 smaller(vec2 uv, float times) { return vec2(uv.x * times, 0.3 + 0.4 * abs(fract(uv.y * times * 1.25) * 2.0 - 1.0)); }
#endif
#ifdef HAS_RINGSHADOW
uniform vec3 uRingN;
uniform float uRingKm;    // km per unit of length
${GLSL_RING_PROFILE}
#endif
varying vec3 vRel;
varying vec3 vN;
varying vec3 vT;
${GLSL_OCCLUSION}
#ifdef HAS_AIR
${GLSL_AIR}
#endif
#ifdef HAS_RINGSHADOW
float ringShadow(vec3 P, vec3 L) {
  float dn = dot(L, uRingN), steep = max(abs(dn), uSunAng * 0.5);
  float t = -dot(P, uRingN) / (dn < 0.0 ? -steep : steep);
  // Behind us there is no shadow; counting on toward the center keeps its edge smooth.
  float r = (t > 0.0 ? length(P + L * t) : length(P) + t) * uRingKm;
  // The Sun is not a point: the farther the rings, the softer their shadow.
  float soft = max(2.0 * abs(t) * uSunAng / steep * uRingKm, fwidth(r));
  return 1.0 - ringCover(r, soft) * (1.0 - exp(-ringDepth(ringProfile(r, soft).a) / steep));
}
#endif
void main() {
  #include <logdepthbuf_fragment>
  vec3 N0 = normalize(vN);
  vec3 N = N0;
#if defined(HAS_BUMP) || defined(HAS_RELIEF)
  vec3 T = vT;
  if (dot(T, T) > 1e-12) {
    T = normalize(T);
  #ifdef HAS_BUMP
    vec2 texel = 1.0 / vec2(textureSize(uBump, 0));
    vec3 B = cross(N0, T);
    float h0 = texture2D(uBump, vUv).BUMP_CH;
    float hu = texture2D(uBump, vUv + vec2(texel.x, 0.0)).BUMP_CH;
    float hv = texture2D(uBump, vUv + vec2(0.0, texel.y)).BUMP_CH;
    N = normalize(N0 - uBumpScale * ((hu - h0) * T + (hv - h0) * B));
  #endif
  #ifdef HAS_RELIEF
    #ifdef HAS_SHAPE
    vec3 up = normalize(vRel);   // slopes of an uneven world are measured from its center, not from the drawn ground
    #else
    vec3 up = N0;
    #endif
    vec2 g = texture2D(uRelief, vUv).rg * 2.0 - 1.0;   // slopes toward east and north, as signed square roots
    g *= abs(g);
    N = normalize(mix(N, normalize(up - g.x * T - g.y * cross(up, T)), uReliefOn));
  #endif
  }
#endif
  vec3 L = normalize(uSunRel - vRel);
  vec3 V = normalize(uCamRel - vRel);
  float geo = dot(N0, L);
  float occ = occlusion(vRel, L);
  float shadow = occ;
#ifdef HAS_RINGSHADOW
  shadow *= ringShadow(vRel, L);
#endif
  vec3 albedo = texture2D(uMap, vec2(vUv.x + uDrift, vUv.y)).rgb;
#ifdef IS_EARTH
  vec4 day = vec4(albedo, 0.0);
  float dayLod = log2(length(fwidth(vUv) * vec2(textureSize(uDay0, 0))));
  if (uDay.x > 0.0) {
    day = photo(uDay0, dayLod);
    if (uDay.y > 0.0) day = mix(day, photo(uDay1, dayLod), uDay.y);
    albedo = mix(albedo, day.rgb, uDay.x);
  }
#endif
#ifdef HAS_DETAIL
  if (uGrid > 0.0) {
    vec2 gx = dFdx(vUv), gy = dFdy(vUv), size = vec2(textureSize(uMap, 0));
    // Close up, sharper tiles go on a softened map, or its own pixels and compression blocks would show through.
    float ease = clamp(-log2(max(length(gx * size), length(gy * size))), 0.0, 1.0);
    vec3 base = ease > 0.0 ? mix(albedo, smoothly(uMap, vUv, 1.0).rgb, ease) : albedo, blur = uBlur + ease;
#ifdef IS_EARTH
    base = mix(base, day.rgb, uDay.x);
#endif
    albedo = sharpen(albedo, base, uTiles0, uReady0, uWindow[0], blur.x, gx, gy);
    albedo = sharpen(albedo, base, uTiles1, uReady1, uWindow[1], blur.y, gx, gy);
    albedo = sharpen(albedo, base, uTiles2, uReady2, uWindow[2], blur.z, gx, gy);
  }
#endif
  albedo *= uGain;
  float mu0 = max(dot(N, L), 0.0), mu = max(dot(N0, V), 0.0);
  // Rough, dark ground hides its own shadows when the Sun is behind you: the disk looks flat (McEwen's lunar-Lambert
  // law), and brightest right opposite the Sun.
  float phase = degrees(acos(clamp(dot(L, V), -1.0, 1.0)));
  float flatness = uLunar * clamp(1.0 - 0.019 * phase + 2.42e-4 * phase * phase - 1.46e-6 * phase * phase * phase, 0.0, 1.0);
  float diff = mix(mu0, 2.0 * mu0 / max(mu0 + mu, 1e-3), flatness) * (1.0 + 0.25 * uLunar * exp(-phase / 5.0));
  diff *= smoothstep(-0.03, 0.06, geo);
  vec3 light = vec3(diff * shadow);
#ifdef HAS_AIR
  // Light reaching the ground is reddened by the air; what the air takes out comes back as skylight, also after sunset.
  vec3 q = normalize(unsquash(vRel)), Ls = normalize(unsquash(L)), Vs = normalize(unsquash(V));
  vec3 dim = uClear + 0.3 * uHaze;
  light *= exp(-dim * max(towardSun(0.0, geo), 0.0));
  vec3 sky = 0.45 * (1.0 - exp(-2.0 * (uClear + 0.3 * uHaze * uHazeWhite))) * pow(smoothstep(-0.13, 0.35, geo), 1.5) * occ;
  light += sky;
#endif
  vec3 col;
#ifdef IS_EARTH
  float water = texture2D(uAux, vUv).r, cover = 0.0, lod = log2(length(fwidth(vUv) * vec2(textureSize(uClouds, 0))));
  float upwind = 0.0, shade = 0.0;
  if (uCloudy > 0.0) {
    // Clouds float above the ground: look them up where the line of sight, or the sunbeam, crosses their height.
    vec3 E = normalize(vT + vec3(1e-9)), Nn = cross(N0, E);
    float squeeze = max(length(cross(uPole, N0)), 0.05);
    vec3 toEye = V / max(mu, 0.12) * CLOUD_TOP, toSun = L / max(geo, 0.12) * CLOUD_TOP;
    vec2 scale = vec2(0.15915494 / squeeze, 0.31830989);
    vec2 sunward = vec2(dot(toSun, E), dot(toSun, Nn)) * scale, at = vUv;
    if (uDay.x < 1.0) {
      at += vec2(dot(toEye, E), dot(toEye, Nn)) * scale;
      cover = lod < -0.3 ? smoothly(uClouds, at, 0.0).r : texture2D(uClouds, at).r;
      upwind = textureLod(uClouds, at + sunward, lod).r;
      shade = textureLod(uClouds, vUv + sunward, max(lod, 1.0)).r;
    }
    if (uDay.x > 0.0) {
      // In a photograph, ground and clouds lie in one plane already.
      vec2 there = vec2(textureLod(uDay0, vUv + sunward, dayLod).a, textureLod(uDay0, vUv + sunward, max(dayLod, 1.0)).a);
      if (uDay.y > 0.0) there = mix(there, vec2(textureLod(uDay1, vUv + sunward, dayLod).a, textureLod(uDay1, vUv + sunward, max(dayLod, 1.0)).a), uDay.y);
      cover = mix(cover, day.a, uDay.x);
      upwind = mix(upwind, there.x, uDay.x);
      shade = mix(shade, there.y, uDay.x);
    }
    // Beyond the sharpness of the map, small structure is invented, only where the real clouds are ragged.
    float fray = clamp(-0.4 * lod, 0.0, 1.0), known = cover;
    if (fray > 0.0) {
      float bits = textureLod(uClouds, smaller(at, 13.0), lod + 3.7).r + 0.7 * textureLod(uClouds, smaller(at, 47.0), lod + 5.6).r - 0.5;
      cover = clamp(cover + fray * 2.6 * cover * (1.0 - cover) * bits, 0.0, 1.0);
    }
    // The photograph shows the clouds in their own colors.
    albedo = mix(albedo, day.rgb, day.a * uDay.x);
    albedo = mix(albedo, vec3(0.85), max(cover - known, 0.0) * uDay.x);
    cover *= uCloudy;
  }
  // The sea looks dark blue from space whatever its depth; the sea floor of the map shows up close or without clouds.
  float high = uCloudy * smoothstep(0.05, 0.9, length(uCamRel) / length(vRel) - 1.0);
  albedo = mix(albedo, vec3(0.006, 0.022, 0.05), water * mix(0.25 + 0.6 * high, 0.85 * (1.0 - smoothstep(0.0, 0.5, cover)), uDay.x));
  col = albedo * (light + uAmbient);
  // Sunlight mirrored by waves (slopes after Cox and Munk, light wind): a broad soft patch, not a spot.
  vec3 H = normalize(L + V);
  float ch = max(dot(N0, H), 0.0), c2 = ch * ch, fr = 0.02 + 0.98 * pow(1.0 - max(dot(V, H), 0.0), 5.0);
  float waves = exp((1.0 - 1.0 / max(c2, 1e-3)) / 0.03) / (0.03 * c2 * c2);
  float glint = water * min(fr * waves / (4.0 * max(mu, 0.12) * max(geo, 0.12)), 1.2) * max(geo, 0.0);
  col *= 1.0 - 0.6 * shade * uCloudy;
  glint *= 1.0 - shade * uCloudy;
  // Cloud tops stand in clearer air than the ground, and tall clouds shade their neighbors when the Sun is low.
  float relief = 1.0 - 0.55 * clamp(upwind * uCloudy - cover, 0.0, 1.0);
  vec3 tops = vec3((max(geo, 0.0) + 0.04) * smoothstep(-0.05, 0.04, geo) * shadow * relief) * exp(-dim * max(towardSun(0.0012, geo), 0.0)) + sky;
  col = mix(col + vec3(1.0, 0.95, 0.85) * glint * light, mix(vec3(1.05), 1.15 * albedo, uDay.x) * (tops + uAmbient), smoothstep(0.0, 1.0, cover) * 0.97);
  // City lights come on through dusk, and shine only faintly through cloud.
  float night = (1.0 - smoothstep(-0.16, 0.02, geo)) + (1.0 - occ) * smoothstep(-0.1, 0.1, geo);
  if (night > 0.0) col += vec3(1.0, 0.66, 0.33) * pow(lod < 1.0 ? smoothly(uNight, vUv, 0.0).r : texture2D(uNight, vUv).r, 1.4) * min(night, 1.0) * (1.0 - 0.85 * cover);
#else
  col = albedo * (light + uAmbient);
#endif
  // Light refracted through Earth's atmosphere reddens the Moon during a lunar eclipse.
  col += albedo * uUmbraTint * (1.0 - occ) * max(geo, 0.0);
  // A planet lights the night side of its moons, most when they see it full.
  col += albedo * uShine.x * max(dot(N, uShine.yzw), 0.0) * (0.5 - 0.5 * dot(L, uShine.yzw));
#ifdef HAS_RINGSHADOW
  // Rings light up the night of the half of the planet that sees their sunlit face.
  float side = dot(L, uRingN);
  col += albedo * 0.035 * smoothstep(0.0, 0.5, dot(N0, uRingN) * sign(side)) * min(abs(side) * 4.0, 1.0);
#endif
#ifdef HAS_AIR
  // The air between the ground and the camera.
  float b = dot(q, Vs), top = 1.0 + uAir.y, len = -b + sqrt(max(b * b + top * top - 1.0, 0.0)), eye = length(unsquash(uCamRel - vRel)) / length(unsquash(vRel));
  len = min(len, eye);
  vec3 through, air = airlight(q + Vs * len, -Vs, len, 0.0, Ls, through);
  col = col * through + air * mix(occ, 1.0, 0.02);
#endif
  gl_FragColor = vec4(col, 1.0);
}`;

// Rings: a flat layer of particles. The same laws as in astro/ringlight.js, where they are explained and tested.
export const RING_VS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
uniform float uRadius;    // of the planet, km
varying vec3 vRel;
varying vec2 vAt;         // place in the plane of the rings, km
void main() {
  vAt = position.xz * uRadius;
  vRel = mat3(modelMatrix) * position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}`;

// The sheet close to the camera while you are inside the rings: in meters, x away from Saturn, y ahead, z north.
export const NEAR_SHEET_VS = /* glsl */ `
uniform vec3 uSpotRel;      // the camera from the middle of Saturn, in units of the scene
uniform vec3 uSpotOut;      // away from Saturn, and ahead, in the scene
uniform vec3 uSpotAhead;
uniform vec3 uRingN;
uniform float uUnit;        // units per meter
uniform float uKm;          // distance of the camera from the axis of Saturn, km
varying vec3 vRel;
varying vec2 vAt;
varying vec3 vToCam;
uniform float uAbove;
void main() {
  vec3 p = vec3(position.xy, -uAbove);   // from the camera
  vAt = vec2(uKm + p.x * 0.001, p.y * 0.001);
  vRel = uSpotRel + (uSpotOut * p.x + uSpotAhead * p.y) * uUnit;
  vToCam = -(uSpotOut * p.x + uSpotAhead * p.y + uRingN * p.z);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
export const RING_FS = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 uSunRel;
uniform vec3 uCamRel;
uniform vec3 uRingN;
uniform float uPR;            // planet radius (world units)
uniform float uRadius;        // the same in km
uniform float uSquash;        // polar / equatorial radius
uniform float uPlanetGlow;    // share of sunlight the planet sends back
uniform float uGain;
uniform vec4 uThin[THIN];     // narrow rings: distance, width (km), optical depth, share of dust
uniform vec3 uLean[THIN];     // how far they lean to one side (km, two directions), and how much wider that makes them
uniform vec3 uTint;           // color × albedo of narrow rings
uniform float uAbove;         // height of the camera over the ring plane, when it is close (units, or meters for NEAR_SHEET)
#ifdef NEAR_SHEET
uniform vec4 uLeft;           // share of the ring that is not drawn as pieces: up to x meters none, from y on z, from w on all
uniform float uEnd;           // the sheet farther out is drawn by the usual rings (meters)
varying vec3 vToCam;          // meters
#else
uniform float uHole;          // up to this distance from the camera another sheet is drawn, in meters; 0 for none
#endif
uniform float uEase;          // below 1: rings narrower than a pixel are drawn brighter than they are
uniform vec2 uArc;            // direction of the arcs of Neptune
uniform float uArcDepth;
varying vec3 vRel;
varying vec2 vAt;
${GLSL_OCCLUSION}
#ifdef HAS_PROFILE
${GLSL_RING_PROFILE}
#endif
float scattered(float depth, float sun, float eye, bool through) {
  if (!through) return sun / (sun + eye) * (1.0 - exp(-depth * (1.0 / sun + 1.0 / eye)));
  if (abs(sun - eye) < 1.0e-3) return depth / sun * exp(-depth / sun);
  return sun / (sun - eye) * (exp(-depth / sun) - exp(-depth / eye));
}
#ifdef HAS_ARCS
float arcs(vec2 u) {
  float a = degrees(atan(uArc.y * u.x - uArc.x * u.y, dot(uArc, u))), on = 0.0;   // ahead of the middle of Fraternité
${ARC_SPANS.map(([at, half]) => `  on = max(on, smoothstep(${number(half + 0.4)}, ${number(half - 0.4)}, abs(a - ${number(at)})));`).join('\n')}
  return on;
}
#endif
void main() {
#ifdef NEAR_SHEET
  vec3 toCam = vToCam;
  float away = length(toCam);
  float mine = 0.5 + (uEnd - away) / clamp(fwidth(away), 0.0001 * uEnd, 0.2 * uEnd);   // one pixel wide, both sheets blend
#else
  #include <logdepthbuf_fragment>
  vec3 toCam = uCamRel - vRel;
  float away = length(toCam), mine = 1.0;
  if (uHole > 0.0) mine = 0.5 + (away - uHole) / clamp(fwidth(away), 0.0001 * uHole, 0.2 * uHole);
#endif
  if (mine <= 0.0) discard;
  mine = min(mine, 1.0);
  float r = length(vAt), over = max(length(vec2(dFdx(r), dFdy(r))), 0.05);   // km, and km per pixel
  vec2 u = vAt / r;
  vec3 L = normalize(uSunRel - vRel), V = toCam / away;
  float sl = dot(uRingN, L), sv = dot(uRingN, V);
  if (uAbove != 0.0) sv = uAbove / away;   // so close, the difference of large numbers is too rough
  float sun = max(abs(sl), uSunAng * 0.5), eye = max(abs(sv), 0.004);
  bool through = sl * sv < 0.0;   // we look at the dark side, where light only leaks through
  float angle = atan(length(cross(L, V)), dot(L, V));   // 0 with the Sun behind us
  float ice = ${number(NORM)} * pow(${number(Math.PI)} - angle, ${number(POWER)}) * (1.0 + ${number(SURGE)} * exp(-degrees(angle) / ${number(SURGE_WITHIN)}));
  float dusty = ${number(1 - DUST_AIM ** 2)} / pow(${number(1 + DUST_AIM ** 2)} + ${number(2 * DUST_AIM)} * cos(angle), 1.5);

  // Shadow of the flattened planet, with an edge as soft as the Sun is wide, and shadows of its moons
  vec3 l = normalize(L + uRingN * sl * (1.0 / uSquash - 1.0));
  float b = dot(-vRel, l), light = occlusion(vRel, L);
  if (b > 0.0) {
    float w = max(b * uSunAng, uPR * 1.0e-5);
    light *= smoothstep(uPR - w, uPR + w, length(-vRel - l * b));
  }
  // Half of the planet stands above this side of the rings, and lights it wherever its day side can be seen.
  float h = max(r / uRadius, 1.001), q = sqrt(h * h - 1.0);
  float glow = uPlanetGlow * (atan(1.0 / q) - q / (h * h)) * 0.3183 * (0.5 + 0.5 * dot(normalize(vRel), L));

  vec3 col = vec3(0.0);
  float alpha = 0.0;
#ifdef HAS_PROFILE
  vec4 ring = ringProfile(r, over);
#ifdef NEAR_SHEET
  float left = mix(smoothstep(uLeft.x, uLeft.y, away) * uLeft.z, 1.0, smoothstep(uLeft.y, uLeft.w, away));
#else
  float left = 1.0;
#endif
  float depth = ringDepth(ring.a) * left, share = ringCover(r, over);
  alpha = share * (1.0 - exp(-depth / eye));
  col = ring.rgb * (share * 0.25 * ice * scattered(depth, sun, eye, through) * light + glow * alpha);
#endif
  for (int k = 0; k < THIN; k++) {
    float lean = dot(uLean[k].xy, u), at = uThin[k].x - lean, wide = uThin[k].y - lean * uLean[k].z;
    float cover = (min(r + 0.5 * over, at + 0.5 * wide) - max(r - 0.5 * over, at - 0.5 * wide)) / over;
    if (cover <= 0.0) continue;
    cover = pow(min(cover, 1.0), uEase);
    if (wide > 900.0) cover *= max(0.0, 1.0 - pow(2.0 * (r - at) / wide, 2.0));   // broad ones fade toward both edges
    float d = uThin[k].z, dust = uThin[k].w;
#ifdef HAS_ARCS
    if (k == THIN - 1) d = mix(d, uArcDepth, arcs(u));
#endif
    float a = (1.0 - exp(-d / eye)) * cover;
    float back = 0.25 * mix(ice, dusty, dust) * scattered(d, sun, eye, through) * cover * light + glow * a;
    col = col * (1.0 - a) + uTint * back;
    alpha += a * (1.0 - alpha);
  }
  if (alpha < 0.0005) discard;
  gl_FragColor = vec4(col * uGain, alpha) * mine;   // already multiplied by its own share
}`;

// The air beyond the edge of the disk: a shell seen from inside, traced along the line of sight.
export const HALO_VS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vRel;
void main() {
  vRel = mat3(modelMatrix) * position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}`;
export const HALO_FS = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 uCamRel;
uniform vec3 uSunRel;
uniform float uR;
uniform vec2 uLayer;      // height and brightness of a thin separate layer of haze
varying vec3 vRel;
${GLSL_OCCLUSION}
${GLSL_AIR}
void main() {
  #include <logdepthbuf_fragment>
  // Everything is measured from the shell, not from the camera, which may be a million radii away.
  vec3 D = normalize(unsquash(vRel - uCamRel)), P = unsquash(vRel) / uR, L = normalize(unsquash(uSunRel));
  vec3 C = P - D * dot(P, D);                  // closest point of the line of sight to the center
  float d = length(C), top = 1.0 + uAir.y;
  float ahead = -dot(unsquash(uCamRel) / uR, D);   // how far in front of the camera that point lies
  if (d >= top || (d < 0.98 && ahead > 0.0)) discard;   // above all air, or behind the ground: no need to trace it
  C *= max(d, 1.0) / d;
  float half_ = sqrt(max(top * top - max(d, 1.0) * max(d, 1.0), 0.0)), near = min(half_, ahead);
  vec3 through;
  vec3 col = airlight(C - D * near, D, near + half_, 1.0, L, through);
  if (uLayer.y > 0.0) {
    // Looking through a thin shell, its edge is the brightest part.
    float in_ = (1.0 + uLayer.x - d) / 0.012;
    float mu = dot(C, L) / length(C);
    col += vec3(0.42, 0.48, 1.0) * uLayer.y * smoothstep(-1.2, 0.4, in_) / sqrt(1.0 + 2.0 * max(in_, 0.0)) * smoothstep(-0.6, 0.1, mu);
  }
  col *= occlusion(C * uR, normalize(uSunRel));
  gl_FragColor = vec4(col, dot(1.0 - through, vec3(0.333)));
}`;

export const SUN_VS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vObj;
varying vec3 vN;
varying vec3 vRel;
void main() {
  vObj = position;
  vN = normalize(mat3(modelMatrix) * normal);
  vRel = mat3(modelMatrix) * position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}`;
export const SUN_FS = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float uTime;
uniform float uGlow;
uniform vec3 uCamRel;
uniform sampler2D uGrain;     // boiling gas: bright cells between dark lanes
uniform vec4 uSpots[SPOTS];   // direction, radius
uniform int uSpotN;
varying vec3 vObj;
varying vec3 vN;
varying vec3 vRel;
${GLSL_SNOISE}
float grain(vec3 p, vec3 w, vec2 shift) {
  return dot(w, vec3(texture2D(uGrain, p.yz + shift).r, texture2D(uGrain, p.zx + shift).r, texture2D(uGrain, p.xy + shift).r)) - 0.5;
}
void main() {
  #include <logdepthbuf_fragment>
  vec3 p = normalize(vObj), w = p * p;
  w *= w;
  w /= w.x + w.y + w.z;
  float mu = clamp(dot(normalize(vN), normalize(uCamRel - vRel)), 0.0, 1.0), t = uTime * 0.004;
  // Two layers drifting apart, so that cells form and dissolve.
  float cells = grain(p * 26.0, w, vec2(t, 0.3)) + grain(p.yzx * 31.0, w.yzx, vec2(0.7, -t));
  float broad = snoise(p * 9.0 + vec3(0.0, t, 0.0)) + 0.6 * snoise(p * 24.0 - vec3(t));
  float umbra = 0.0, penumbra = 0.0, busy = 0.0, streaks = 0.0;
  for (int i = 0; i < SPOTS; i++) {
    if (i >= uSpotN) break;
    vec4 s = uSpots[i];
    float d = length(p - s.xyz);
    if (d > s.w * 6.0) continue;
    busy = max(busy, exp(-d * d / (s.w * s.w * 5.0)));
    if (d > s.w * 1.5) continue;
    // A lumpy outline, and fine threads running outward through the gray border, both in proportion to the spot.
    vec3 q = (p - s.xyz) / s.w;
    float lumps = 0.2 * snoise(q * 1.4 + s.xyz * 40.0) + 0.09 * snoise(q * 4.0 + s.yzx * 40.0), e = d / s.w + lumps;
    float threads = snoise(vec3(normalize(q + 1e-5) * 11.0) + vec3(d / s.w * 1.5));
    umbra = max(umbra, 1.0 - smoothstep(0.38, 0.47, e + 0.05 * threads));
    penumbra = max(penumbra, 1.0 - smoothstep(0.9, 1.0, e + 0.07 * threads));
    streaks = threads;
  }
  // Darkening toward the edge as measured, stronger in blue than in red.
  vec3 col = vec3(1.2, 0.9, 0.5) * (1.0 - vec3(0.5, 0.65, 0.82) * (1.0 - mu)) * (1.0 + 0.6 * cells * (1.0 - penumbra) + 0.03 * broad);
  // Around spots the surface is brighter, which shows near the edge.
  col *= 1.0 + busy * smoothstep(-0.1, 0.35, cells + 0.12 * broad) * (1.0 - mu) * 0.5;
  col *= mix(vec3(1.0), vec3(0.64, 0.57, 0.5) * (1.0 + 0.14 * streaks), penumbra);
  col *= mix(vec3(1.0), vec3(0.2, 0.13, 0.09), umbra);
  gl_FragColor = vec4(col * uGlow, 1.0);
}`;

export const CORONA_VS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}`;
export const CORONA_FS = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float uTime;
uniform float uDisk;   // solar radius in units of the quad's half-size
varying vec2 vUv;
${GLSL_SNOISE}
void main() {
  #include <logdepthbuf_fragment>
  vec2 c = vUv - 0.5;
  float r = length(c) * 2.0;
  if (r > 1.0) discard;
  float x = max(r / uDisk, 1.0);
  float ang = atan(c.y, c.x);
  float edge = (1.0 - smoothstep(0.55, 1.0, r));
  // Broad streamers of uneven length, wider than they are bright, as seen during total eclipses.
  float st = snoise(vec3(cos(ang), sin(ang), uTime * 0.01) * 1.4) * 0.5 + snoise(vec3(cos(ang), sin(ang), 5.0 + uTime * 0.015) * 3.1) * 0.25 + 0.5;
  float glow = pow(1.0 / x, mix(4.6, 2.4, clamp(st, 0.0, 1.0)));
  float halo = exp(-(x - 1.0) * 7.0);
  float far = (1.0 - smoothstep(0.02, 0.15, uDisk));      // starburst glare when seen from afar
  float spikes = pow(abs(cos(ang * 2.0)), 60.0) + pow(abs(sin(ang * 2.0)), 60.0);
  vec3 col = (vec3(1.0, 0.86, 0.68) * glow * 0.42 + vec3(1.0, 0.78, 0.5) * halo * 0.5) * (1.0 - smoothstep(0.35, 1.0, r));
  col += vec3(1.0, 0.9, 0.75) * far * (exp(-r * 9.0) * 1.2 + spikes * exp(-r * 4.0) * 0.35);
  gl_FragColor = vec4(col, 1.0);
}`;

export const ORBIT_VS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aFrac;
varying float vF;
void main() {
  vF = aFrac;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}`;
export const ORBIT_FS = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 uColor;
uniform float uOpacity;
uniform float uCur;
varying float vF;
void main() {
  #include <logdepthbuf_fragment>
  float behind = fract(uCur - vF);      // 0 just behind the body, rising around the orbit
  float a = uOpacity * (0.2 + 0.8 * pow(1.0 - behind, 2.2));
  gl_FragColor = vec4(uColor, a);
}`;

// Asteroids & Kuiper belt objects: Kepler's equation is solved per particle on the graphics chip, as in onOrbit() in
// astro/asteroids.js. How bright a dot is follows from its size, its distance from the Sun and from you, and how much of its
// sunlit side you see. The steps between bright and faint are made smaller, or nearly all would be invisible.
export const BELT_VS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 aOrb;    // a (AU), mean longitude at the epoch, mean motion (rad/day), absolute magnitude
attribute vec4 aTilt;   // e·sin ϖ, e·cos ϖ, tan(i/2)·sin Ω, tan(i/2)·cos Ω
attribute vec4 aDrift;  // slow drift along the orbit: coefficients of T, T², T³, T⁴ (T in centuries)
attribute vec3 aCol;
uniform float uDays;    // days since the epoch of the orbits
uniform float uScaleT;
uniform float uCompK;
uniform float uAUTrue;
uniform float uPR;
uniform float uExposure; // apparent magnitude that gives a dot of middling brightness
uniform float uGuest;   // the asteroid being visited has a place of its own, worked out exactly
uniform vec4 uGuestAt;  // that place in AU, and how much of the dot is left once its real shape can be seen
varying vec3 vCol;
void main() {
  float a = aOrb.x, h = aTilt.x, k = aTilt.y, p = aTilt.z, q = aTilt.w;
  float T = clamp(uDays / 36525.0, -1.2644, 0.7357);
  float L = mod(aOrb.y + aOrb.z * uDays + T * (aDrift.x + T * (aDrift.y + T * (aDrift.z + T * aDrift.w))), 6.28318530718);
  float F = L + k * sin(L) - h * cos(L);
  for (int j = 0; j < 5; j++) F -= (F - k * sin(F) + h * cos(F) - L) / (1.0 - k * cos(F) - h * sin(F));
  float s = sin(F), c = cos(F), b = 1.0 / (1.0 + sqrt(1.0 - h * h - k * k)), w = 2.0 / (1.0 + p * p + q * q);
  float X = a * ((1.0 - h * h * b) * c + h * k * b * s - k), Y = a * ((1.0 - k * k * b) * s + h * k * b * c - h);
  vec3 at = vec3(X * (1.0 - w * p * p) + Y * w * p * q, X * w * p * q + Y * (1.0 - w * q * q), w * (Y * q - X * p));
  float left = 1.0;
  if (float(gl_VertexID) == uGuest) {
    at = uGuestAt.xyz;
    left = uGuestAt.w;
  }
  float scale = exp(mix(log(uCompK / sqrt(a)), log(uAUTrue), uScaleT));
  vec4 mv = modelViewMatrix * vec4(vec3(at.x, at.z, -at.y) * scale, 1.0);
  gl_Position = projectionMatrix * mv;

  // Magnitude: size, distance from the Sun, distance from the camera, and the share of the sunlit side that shows
  // (the H, G law of the IAU with G = 0.15).
  vec3 toSun = (viewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz - mv.xyz;
  float far = max(length(mv.xyz) / scale, 1e-6);
  float lit = clamp(dot(normalize(toSun), normalize(-mv.xyz)), -1.0, 1.0);
  float t = sqrt(max(1.0 - lit, 0.0) / max(1.0 + lit, 1e-4)); // tangent of half the angle between Sun and camera
  float phase = 0.85 * exp(-3.33 * pow(t, 0.63)) + 0.15 * exp(-1.87 * pow(t, 1.22));
  float mag = aOrb.w + 2.17147 * log(length(at) * far) - 1.08574 * log(max(phase, 1e-6));
  float light = exp2(clamp(0.5 * (uExposure - mag), -9.0, 2.4)); // each magnitude counts 1.4 times instead of 2.5
  gl_PointSize = (1.25 + 1.05 * log2(1.0 + light)) * uPR;
  vCol = aCol * min(0.62 * light, 1.5) * left;
  #include <logdepthbuf_vertex>
}`;
export const POINT_FS = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float uOpacity;
varying vec3 vCol;
void main() {
  #include <logdepthbuf_fragment>
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c) * 2.0;
  if (r > 1.0) discard;
  float f = exp(-r * r * 4.0);
  gl_FragColor = vec4(vCol * f * uOpacity, 1.0);
}`;
export const STAR_VS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aSize;
attribute vec3 aCol;
uniform float uPR;
varying vec3 vCol;
void main() {
  vCol = aCol;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uPR;
  #include <logdepthbuf_vertex>
}`;

// Stars in three dimensions, in parsecs from the Sun. Each is drawn in the direction in which the camera sees it, never at
// its real distance, which would be far too large a number. Seen from home, sizes and brightness equal those of STAR_VS.
export const DEEP_STAR_VS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aAbs; // absolute magnitude
attribute vec3 aTint;
uniform vec3 uCam; // parsecs from the Sun
uniform float uPR;
varying vec3 vCol;
void main() {
  vec3 d = position - uCam;
  float pc = max(length(d), 1.0e-7), m = aAbs + 5.0 * log(pc / 10.0) / log(10.0);
  float seen = 1.0 - smoothstep(6.5, 6.54, m); // as faint as the eye can see, like the flat sky
  vCol = aTint * seen * clamp(0.22 + pow(10.0, -0.4 * (m - 5.0)) * 0.5, 0.18, 0.95);
  gl_Position = seen <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(d / pc * 5.0e6, 1.0);
  #include <logdepthbuf_vertex>
  // Brighter than any star seen from home: it goes on growing, slowly.
  gl_PointSize = uPR * (clamp(1.4 + (6.5 - m) * 0.45, 1.2, 5.2) + clamp((-1.95 - m) * 0.6, 0.0, 9.0));
}`;

// A bubble around home, seen from outside: brightest along its rim, where the line of sight passes through most of it.
export const SHELL_FS = /* glsl */ `
varying vec2 vUv;
uniform vec3 uColor;
uniform float uOpacity;
void main() {
  float r = length(vUv - 0.5) * 2.0;
  if (r > 1.0) discard;
  float rim = min(0.03 / max(1.0 - r * r, 1.0e-3), 1.0) * smoothstep(1.0, 0.985, r);
  gl_FragColor = vec4(uColor * rim * uOpacity, 1.0);
}`;

// ---------- The sky from the ground ----------
// Daylight: one scattering of sunlight along each line of sight through a round, layered atmosphere (air, dust,
// ozone), stored in a small texture: across = angle from the Sun along the horizon, up = altitude.
export const DAYLIGHT_VS = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
export const DAYLIGHT_FS = /* glsl */ `
varying vec2 vUv;
uniform float uSunAlt;
const float R = 6371.0, TOP = 6471.0;
const vec3 AIR = vec3(5.8e-3, 13.5e-3, 33.1e-3), OZONE = vec3(1.0e-3, 2.8e-3, 0.12e-3);
const float DUST = 4.0e-3;
vec3 density(float h) { return vec3(exp(-h / 8.0), exp(-h / 1.2), max(0.0, 1.0 - abs(h - 25.0) / 15.0)); }
float toTop(vec3 p, vec3 d) { float b = dot(p, d); return -b + sqrt(max(0.0, b * b - dot(p, p) + TOP * TOP)); }
vec3 thin(vec3 o) { return exp(-(AIR * o.x + vec3(DUST * 1.1 * o.y) + OZONE * o.z)); }
void main() {
  float az = vUv.x * 3.14159265, al = vUv.y * vUv.y * 1.5707963;
  vec3 v = vec3(cos(al) * cos(az), sin(al), cos(al) * sin(az)), s = vec3(cos(uSunAlt), sin(uSunAlt), 0.0);
  vec3 p0 = vec3(0.0, R + 0.02, 0.0), od = vec3(0.0), sum = vec3(0.0), dust = vec3(0.0), soft = vec3(0.0);
  float far = toTop(p0, v), last = 0.0, mu = dot(v, s);
  for (int i = 1; i <= 40; i++) {
    float f = float(i) / 40.0, t = far * f * f, dt = t - last;
    vec3 p = p0 + v * (last + dt * 0.5); last = t;
    float r = length(p), b = dot(p, s);
    vec3 n = density(r - R) * dt; od += n * 0.5;
    float close = sqrt(max(0.0, r * r - b * b));            // how near the sunbeam passes to the ground
    float lit = b > 0.0 ? 1.0 : smoothstep(R - 3.0, R + 3.0, close);
    if (lit > 0.0) {
      vec3 o = vec3(0.0); float len = toTop(p, s) / 10.0;
      for (int j = 0; j < 10; j++) o += density(max(0.0, length(p + s * len * (float(j) + 0.5)) - R)) * len;
      vec3 T = thin(od + o) * lit;
      sum += T * n.x; dust += T * n.y; soft += T * n.x;
    }
    od += n * 0.5;
  }
  float g = 0.76, air = 0.0597 * (1.0 + mu * mu), haze = 0.1194 * (1.0 - g * g) / (2.0 + g * g) * (1.0 + mu * mu) / pow(1.0 + g * g - 2.0 * g * mu, 1.5);
  gl_FragColor = vec4(AIR * sum * air + DUST * dust * haze + AIR * soft * 0.045, 1.0);
}`;
// Seen through the air: dims and reddens whatever is near the horizon, and the ground hides the rest.
export const GROUND_VS = /* glsl */ `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = 0.0; }`;
export const THROUGH_AIR_FS = /* glsl */ `
varying vec3 vDir;
uniform vec3 uUp;
void main() {
  float s = dot(normalize(vDir), uUp), h = max(degrees(asin(clamp(s, -1.0, 1.0))), 0.0);
  float X = min(1.0 / (sin(radians(h)) + 0.50572 * pow(h + 6.07995, -1.6364)), 13.0);
  float sky = smoothstep(-0.0004, 0.0004, s);
  gl_FragColor = vec4(exp(-vec3(0.115, 0.185, 0.33) * (X - 1.0)) * sky, 1.0);
}`;
export const SKYLIGHT_FS = /* glsl */ `
varying vec3 vDir;
uniform vec3 uUp, uSun, uMoon;
uniform sampler2D uDay;
uniform float uGain, uCity, uMoonlight, uTotality, uBlueHour;
uniform vec4 uSunGlare, uMoonGlare;          // color, and apparent radius (rad)
vec3 glare(vec3 v, vec3 at, vec4 g) { float d = length(v - at) / g.w; return g.rgb * (exp(-d * d * 0.55) + 0.10 * exp(-d * 0.42) + 0.022 * exp(-d * 0.10)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 v = normalize(vDir); float s = dot(v, uUp), al = asin(clamp(s, 0.0, 1.0));
  vec3 hv = normalize(v - uUp * s + 1e-6), hs = normalize(uSun - uUp * dot(uSun, uUp) + 1e-6);
  vec2 at = vec2(acos(clamp(dot(hv, hs), -1.0, 1.0)) / 3.14159265, sqrt(al / 1.5707963));
  vec3 c = texture2D(uDay, at).rgb * uGain;
  c *= mix(vec3(1.0), vec3(0.42, 0.80, 1.75), uBlueHour * smoothstep(0.02, 0.55, al));   // light scattered more than once keeps the upper sky blue at dusk
  c = c / (1.0 + 0.55 * max(c.r, max(c.g, c.b)));                               // keep the glow around the Sun in range
  c += vec3(0.0016, 0.0021, 0.0034) * (1.0 + exp(-al * 5.0));                    // natural airglow
  c += uCity * vec3(0.075, 0.056, 0.040) * (0.28 + 0.9 * exp(-al * 3.2));         // street lights
  c += uMoonlight * vec3(0.010, 0.015, 0.025) * (1.0 + 2.5 * pow(max(dot(v, uMoon), 0.0), 60.0));
  c += uTotality * vec3(0.20, 0.10, 0.045) * exp(-al * 9.0);                      // sunset colors all around during totality
  c += glare(v, uSun, uSunGlare) + glare(v, uMoon, uMoonGlare);
  float below = 1.0 - smoothstep(-0.0004, 0.0004, s);
  vec3 light = texture2D(uDay, vec2(0.6, 0.55)).rgb * uGain;
  vec3 g = (vec3(0.105, 0.115, 0.075) * dot(light, vec3(0.5)) + vec3(0.0022, 0.0026, 0.0032) + uCity * vec3(0.012, 0.009, 0.006) + uMoonlight * vec3(0.0016, 0.002, 0.0026));
  g *= 1.0 + 0.9 * exp(s * 26.0);
  c = mix(c, g, below);
  gl_FragColor = vec4(c * (1.0 + 0.035 * (hash(gl_FragCoord.xy) - 0.5)), 1.0);
}`;
// Stars, planets and constellation figures: lifted by refraction, faded to what the eye can pick out.
const GLSL_LIFT = /* glsl */ `
uniform vec3 uUp;
vec3 lift(vec3 d) {
  float s = dot(d, uUp), h = degrees(asin(clamp(s, -1.0, 1.0))), x = max(h, -1.2);
  float r = 0.017 / tan(radians(x + 10.3 / (x + 5.11))) * smoothstep(-8.0, -1.2, h), a = radians(h + r);
  vec3 f = d - uUp * s; float l = length(f);
  return l < 1e-4 ? d : f / l * cos(a) + uUp * sin(a);
}`;
export const GROUND_STAR_VS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aMag;
attribute vec3 aTint;
uniform float uPR, uLimit, uLift, uSize;
varying vec3 vCol;
${GLSL_LIFT}
void main() {
  vec3 d = normalize(position); if (uLift > 0.5) d = lift(d);
  float seen = smoothstep(-0.4, 1.1, uLimit - aMag);
  vCol = aTint * seen * clamp(0.3 + 0.34 * (4.6 - aMag), 0.26, 1.7);
  gl_Position = seen < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(d * 5.0e6, 1.0);
  #include <logdepthbuf_vertex>
  gl_PointSize = uPR * uSize * clamp(2.0 + max(0.0, 4.6 - aMag) * 0.95, 2.0, 10.0);
}`;
export const GROUND_LINE_VS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
${GLSL_LIFT}
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(lift(normalize(position)) * 5.0e6, 1.0);
  #include <logdepthbuf_vertex>
}`;
export const GROUND_LINE_FS = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec4 uColor;
void main() {
  #include <logdepthbuf_fragment>
  gl_FragColor = uColor;
}`;

// ---------- Standing on the Moon or Mars ----------
export const STAND_VS = /* glsl */ `
varying vec2 vUv; varying vec3 vAt;
void main() { vUv = uv; vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = 0.0; }`;
// Where sunlight reaches the ground, worked out in the picture of the rings: from every patch toward the Sun, is a hill in the way?
export const STAND_SHADOW_FS = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uHeights;          // height divided by distance
uniform vec3 uSun;                   // east, up, north
uniform float uWide, uTop;           // apparent radius of the Sun (rad), highest ground (m)
const float GROW = ${Math.log(50000).toFixed(6)}, TURN = 6.28318531;
void main() {
  float d = exp(vUv.y * GROW), a = vUv.x * TURN, z = texture2D(uHeights, vUv).r * d;
  vec2 at = d * vec2(sin(a), cos(a)), way = normalize(uSun.xz + 1e-7);
  float slope = uSun.y / max(length(uSun.xz), 1e-4);
  float t0 = 0.012 * d + 0.3, t1 = clamp((uTop - z) / max(slope - uWide, 0.004), 2.0 * t0, 60000.0), most = -9.0;
  for (int i = 0; i < 96; i++) {
    float t = t0 * pow(t1 / t0, float(i) / 95.0);
    vec2 q = at + way * t;
    float r = max(length(q), 1.0), h = texture2D(uHeights, vec2(atan(q.x, q.y) / TURN + 1.0, log(r) / GROW)).r * r;
    if (r < 49000.0) most = max(most, (h - z) / t - slope);
  }
  gl_FragColor = vec4(vec3(1.0 - smoothstep(-uWide, uWide, most)), 1.0);
}`;
const MARS_SKY = /* glsl */ `
uniform sampler2D uOnce, uMore, uPhase;   // for the present height of the Sun: light scattered once (without the angle), more often; and by angle
uniform vec3 uSun;
uniform float uSkyGain;
vec3 marsSky(vec3 v) {
  float al = asin(clamp(v.y, 0.0, 1.0)) / 1.5707963;
  float side = acos(clamp(dot(normalize(v.xz + 1e-6), normalize(uSun.xz + 1e-6)), -1.0, 1.0)) / 3.14159265;
  vec2 at = (vec2(sqrt(side), sqrt(al)) * 16.0 + 0.5) / 17.0;
  float turn = acos(clamp(dot(v, uSun), -1.0, 1.0)) / 3.14159265;
  vec3 c = texture2D(uOnce, at).rgb * texture2D(uPhase, vec2((turn * 360.0 + 0.5) / 361.0, 0.5)).rgb + texture2D(uMore, at).rgb;
  c *= uSkyGain;
  return c / (1.0 + max(c.r, max(c.g, c.b))); // never white: the glow keeps its color
}`;
export const STAND_GROUND_FS = /* glsl */ `
varying vec2 vUv; varying vec3 vAt;
uniform sampler2D uSlopes, uLit, uTone;
uniform vec3 uSunLight, uFill, uSoil, uLamp, uLampLight;  // sunlight, light from all around, color of the ground, and Earth in the night
uniform float uDust;                                      // share of light lost per meter
#ifdef MARS
${MARS_SKY}
#else
uniform vec3 uSun;
#endif
void main() {
  vec2 g = texture2D(uSlopes, vUv).rg;
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y)), e = -normalize(vAt), at = vec3(vAt.x, vAt.y, -vAt.z);
  e.z = -e.z;
  float tone = pow(texture2D(uTone, vUv).r / 0.50196, 1.0), lit = texture2D(uLit, vUv).r;
  float m0 = max(dot(n, uSun), 0.0), m = max(dot(n, e), 0.02);
  vec3 soil = uSoil * tone;
#ifdef MARS
  vec3 c = soil * (uSunLight * lit * m0 + uFill * (0.55 + 0.45 * n.y));
  float left = exp(-length(vAt) * uDust);
  vec3 far = normalize(vec3(at.x, max(at.y, 0.0) + 0.004 * length(at), at.z));
  c = c / (1.0 + max(c.r, max(c.g, c.b)));
  c = mix(marsSky(far), c, left);
#else
  // Lunar soil sends light back the way it came: no darkening toward the edge, and a glow around your own shadow.
  float turn = acos(clamp(dot(uSun, e), -1.0, 1.0)), back = (1.0 + 0.7 / (1.0 + tan(min(turn, 3.0) * 0.5) / 0.07)) * mix(1.0, 0.45, turn / 3.14159);
  float l0 = max(dot(n, uLamp), 0.0);
  vec3 c = soil * (uSunLight * lit * 2.0 * m0 / (m0 + m) * back + uLampLight * 2.0 * l0 / (l0 + m) + uFill);
  c = c / (1.0 + 0.6 * max(c.r, max(c.g, c.b)));
#endif
  gl_FragColor = vec4(c, 1.0);
}`;
// Laid over everything beyond the dust: dims it, and adds the light of the sky.
export const STAND_SKY_FS = /* glsl */ `
varying vec3 vDir;
uniform float uDepth, uWide;
${MARS_SKY}
void main() {
  vec3 v = normalize(vDir); v.z = -v.z;
  float h = max(degrees(asin(clamp(v.y, -1.0, 1.0))), 0.0);
  float X = min(1.0 / (sin(radians(h)) + 0.50572 * pow(h + 6.07995, -1.6364)), 24.0);
  float left = exp(-uDepth * X);
  // The Sun is some ten thousand times as bright as the sky, so its disk still shines through where nothing else does.
  float disk = 1.0 - smoothstep(uWide, uWide * 1.06, acos(clamp(dot(v, uSun), -1.0, 1.0)));
  gl_FragColor = vec4(marsSky(v), max(left, disk * 4000.0 * left / (1.0 + 4000.0 * left)));
}`;

// Spacecraft paths carry both the compressed and the true position of every point.
export const TRAIL_VS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 aComp;
attribute float aTime;
attribute float aLeg;
uniform float uScale;
varying float vT;
varying float vLeg;
varying vec3 vP;
void main() {
  vec3 p = aComp;
  if (uScale >= 1.0) p = position;
  else if (uScale > 0.0) {
    float a = max(length(aComp), 1e-9), b = max(length(position), 1e-9);
    p = normalize(mix(aComp / a, position / b, uScale)) * exp(mix(log(a), log(b), uScale));
  }
  vT = aTime; vLeg = aLeg; vP = p;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  #include <logdepthbuf_vertex>
}`;
export const TRAIL_FS = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 uColor;
uniform float uNow;       // time of the spacecraft on this path
uniform float uSkip;      // leg drawn by the local path instead
uniform vec3 uCraft;
uniform float uHide;
varying float vT;
varying float vLeg;
varying vec3 vP;
void main() {
  #include <logdepthbuf_fragment>
  if (abs(vLeg - uSkip) < 0.999) discard;
  float a = vT <= uNow ? 0.85 : 0.28;                        // flown, still to come
  a *= smoothstep(uHide * 0.3, uHide, distance(vP, uCraft)); // keep the line off the spacecraft itself
  gl_FragColor = vec4(uColor, a);
}`;
// Comet tail: each grain is placed around the comet, then squeezed by the same distance rule as the planets.
export const TAIL_VS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 aLook;    // color, brightness
attribute float aSize;   // AU
uniform vec3 uComet;     // Sun to comet (AU)
uniform float uScale, uCompK, uAUTrue, uView, uMaxPx;
varying vec4 vC;
vec3 drawn(vec3 p) { return p * (uCompK / sqrt(length(p))); }
void main() {
  vec3 near = drawn(uComet + position) - drawn(uComet), far = position * uAUTrue;
  float a = max(length(near), 1e-9), b = max(length(far), 1e-9);
  vec3 p = uScale <= 0.0 ? near : uScale >= 1.0 ? far : normalize(mix(near / a, far / b, uScale)) * exp(mix(log(a), log(b), uScale));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float unit = length(p) / max(length(position), 1e-9), px = aSize * unit * uView / max(-mv.z, 1e-6);
  gl_PointSize = clamp(px, 2.0, uMaxPx);
  vC = vec4(aLook.rgb, aLook.a * min(1.0, px * px / 4.0) * mix(1.0, 0.25, smoothstep(uMaxPx, uMaxPx * 8.0, px)));
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`;
export const TAIL_FS = /* glsl */ `
#include <logdepthbuf_pars_fragment>
varying vec4 vC;
void main() {
  #include <logdepthbuf_fragment>
  float r = length(gl_PointCoord - 0.5) * 2.0;
  if (r > 1.0) discard;
  float f = exp(-r * r * 3.2) - 0.0408;
  gl_FragColor = vec4(vC.rgb * vC.a * f, 1.0);
}`;
export const COMA_FS = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float uGain;
varying vec2 vUv;
void main() {
  #include <logdepthbuf_fragment>
  float r = length(vUv - 0.5) * 2.0;
  if (r > 1.0) discard;
  float f = 0.05 / (r + 0.05) * pow(1.0 - r, 2.0);         // gas and dust thin out as one over distance
  gl_FragColor = vec4(mix(vec3(0.62, 1.0, 0.86), vec3(1.0, 0.97, 0.9), smoothstep(0.25, 0.0, r)) * f * uGain, 1.0);
}`;
export const COMA_VS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}`;
export const DOT_VS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 aColor;
varying vec4 vC;
uniform float uSize;
void main() {
  vC = aColor;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = uSize;
  #include <logdepthbuf_vertex>
}`;
export const DOT_FS = /* glsl */ `
#include <logdepthbuf_pars_fragment>
varying vec4 vC;
void main() {
  #include <logdepthbuf_fragment>
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float a = vC.a * smoothstep(1.0, 0.35, r);
  if (a < 0.01) discard;
  gl_FragColor = vec4(vC.rgb, a);
}`;
