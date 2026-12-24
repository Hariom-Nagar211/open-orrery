/* =====================================================================
   SHADERS
   All shaders work in coordinates relative to the body's center, computed in
   double precision on the CPU, so lighting stays precise at any scale.
   ===================================================================== */
import { GLSL_SNOISE } from './painted.js';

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
  vT = m * vec3(normal.z, 0.0, -normal.x);   // eastward tangent of the UV sphere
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
uniform vec3 uAtmoColor;
uniform float uAtmoRim;
#ifdef HAS_DETAIL
// Three windows of map tiles around the point below the camera, coarse to fine (see detail.js).
uniform sampler2D uTiles0, uTiles1, uTiles2;
uniform sampler2D uReady0, uReady1, uReady2;   // one texel per tile: 1 = loaded
uniform vec4 uWindow[3];                       // columns, rows, center (in tiles)
uniform vec3 uBlur;
uniform float uGrid;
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
#endif
#ifdef HAS_RINGSHADOW
uniform vec3 uRingN;
uniform vec2 uRingR;
uniform sampler2D uRingTex;
#endif
#ifdef IS_CLOUDS
uniform float uOpacity;
#endif
varying vec3 vRel;
varying vec3 vN;
varying vec3 vT;
${GLSL_OCCLUSION}
#ifdef HAS_RINGSHADOW
float ringShadow(vec3 P, vec3 L) {
  float dn = dot(L, uRingN);
  if (abs(dn) < 1e-5) return 1.0;
  float t = -dot(P, uRingN) / dn;
  if (t <= 0.0) return 1.0;
  float r = length(P + L * t);
  float u = (r - uRingR.x) / (uRingR.y - uRingR.x);
  if (u < 0.0 || u > 1.0) return 1.0;
  return 1.0 - 0.92 * texture2D(uRingTex, vec2(u, 0.5)).a;
}
#endif
void main() {
  #include <logdepthbuf_fragment>
  vec3 N0 = normalize(vN);
  vec3 N = N0;
#ifdef HAS_BUMP
  vec3 T = vT;
  if (dot(T, T) > 1e-12) {
    vec2 texel = 1.0 / vec2(textureSize(uBump, 0));
    T = normalize(T);
    vec3 B = cross(N0, T);
    float h0 = texture2D(uBump, vUv).BUMP_CH;
    float hu = texture2D(uBump, vUv + vec2(texel.x, 0.0)).BUMP_CH;
    float hv = texture2D(uBump, vUv + vec2(0.0, texel.y)).BUMP_CH;
    N = normalize(N0 - uBumpScale * ((hu - h0) * T + (hv - h0) * B));
  #ifdef HAS_RELIEF
    vec2 g = texture2D(uRelief, vUv).rg * 2.0 - 1.0;   // slopes toward east and north, stored as signed square roots
    g *= abs(g) * 1.6;
    N = normalize(mix(N, normalize(N0 - g.x * T - g.y * B), uReliefOn));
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
#ifdef IS_CLOUDS
  vec3 albedo = vec3(0.96);
#else
  vec3 albedo = texture2D(uMap, vUv).rgb;
  #ifdef HAS_DETAIL
  if (uGrid > 0.0) {
    vec3 base = albedo;
    vec2 gx = dFdx(vUv), gy = dFdy(vUv);
    albedo = sharpen(albedo, base, uTiles0, uReady0, uWindow[0], uBlur.x, gx, gy);
    albedo = sharpen(albedo, base, uTiles1, uReady1, uWindow[1], uBlur.y, gx, gy);
    albedo = sharpen(albedo, base, uTiles2, uReady2, uWindow[2], uBlur.z, gx, gy);
  }
  #endif
#endif
#ifdef IS_EARTH
  float water = texture2D(uAux, vUv).r;
  albedo += water * vec3(0.006, 0.020, 0.045);   // light scattered back by the sea itself
#endif
  float diff = max(dot(N, L), 0.0) * smoothstep(-0.03, 0.06, geo);
  vec3 col = albedo * (diff * shadow + uAmbient);
  // Light refracted through Earth's atmosphere reddens the Moon during a lunar eclipse.
  col += albedo * uUmbraTint * (1.0 - occ) * max(geo, 0.0);
#ifdef IS_EARTH
  float lights = texture2D(uNight, vUv).r;
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N0, H), 0.0), 220.0) * water;
  spec *= mix(0.12, 1.0, smoothstep(0.1, 2.0, length(uCamRel) / length(vRel) - 1.0));   // spread out when seen from low down
  col += vec3(1.0, 0.93, 0.8) * spec * 0.7 * shadow * smoothstep(0.0, 0.1, geo);
  float night = (1.0 - smoothstep(-0.12, 0.1, geo)) + (1.0 - occ) * smoothstep(-0.1, 0.1, geo);
  col += vec3(1.0, 0.72, 0.38) * pow(lights, 1.3) * clamp(night, 0.0, 1.0) * 1.25;
#endif
  float rim = pow(1.0 - max(dot(N0, V), 0.0), 3.0);
  col += uAtmoColor * rim * uAtmoRim * smoothstep(-0.25, 0.45, geo) * occ;
#ifdef IS_CLOUDS
  float a = texture2D(uMap, vUv).r * uOpacity;
  gl_FragColor = vec4(col, a);
#else
  gl_FragColor = vec4(col, 1.0);
#endif
}`;

export const RING_VS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vRel;
varying float vR;
void main() {
  vR = length(position.xz);
  vRel = mat3(modelMatrix) * position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}`;

export const RING_FS = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform sampler2D uRingTex;
uniform vec2 uRange;          // inner, outer (planet radii)
uniform vec3 uSunRel;
uniform vec3 uCamRel;
uniform vec3 uRingN;
uniform float uPR;            // planet radius (world units)
uniform float uSunAng;
uniform float uGain;
varying vec3 vRel;
varying float vR;
void main() {
  #include <logdepthbuf_fragment>
  float u = (vR - uRange.x) / (uRange.y - uRange.x);
  if (u < 0.0 || u > 1.0) discard;
  vec4 t = texture2D(uRingTex, vec2(u, 0.5));
  float tau = t.a;
  if (tau < 0.002) discard;
  vec3 L = normalize(uSunRel - vRel);
  vec3 V = normalize(uCamRel - vRel);
  float sl = dot(uRingN, L), sv = dot(uRingN, V);
  // Shadow of the planet on the rings (soft edge from the Sun's angular size)
  float b = dot(-vRel, L);
  float sh = 1.0;
  if (b > 0.0) {
    float d = length(-vRel - L * b);
    float w = max(b * uSunAng, uPR * 0.003);
    sh = smoothstep(uPR - w, uPR + w, d);
  }
  float inc = smoothstep(0.0, 0.1, abs(sl));
  bool sameSide = sl * sv > 0.0;
  // Lit face reflects; the unlit face only glows where sunlight leaks through gaps.
  float bright = sameSide ? (0.45 + 0.55 * inc) : (1.0 - tau) * 0.75 * inc;
  float phase = max(dot(-V, L), 0.0);
  float fwd = pow(phase, 10.0) * tau * (1.0 - tau) * 2.5;
  vec3 col = t.rgb * (bright + fwd) * sh * uGain + t.rgb * 0.012;
  // Seen obliquely, light crosses more ring material: optical depth grows as 1/|cos|.
  float alpha = 1.0 - pow(1.0 - min(tau, 0.995), 1.0 / max(abs(sv), 0.03));
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}`;

// Atmospheric halo: a back-face shell whose brightness depends on how close the
// view ray passes to the limb (exponential density), lit side and forward scattering.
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
uniform vec3 uColor;
uniform float uR;
uniform float uH;
uniform float uIntensity;
uniform vec3 uPole;
uniform float uSquash;     // polar / equatorial radius
varying vec3 vRel;
// Stretch along the pole so a flattened planet becomes a sphere of radius uR.
vec3 unsquash(vec3 v) { return v + uPole * dot(v, uPole) * (1.0 / uSquash - 1.0); }
void main() {
  #include <logdepthbuf_fragment>
  vec3 cam = unsquash(uCamRel);
  vec3 D = normalize(unsquash(vRel) - cam);
  float tc = max(dot(-cam, D), 0.0);
  vec3 C = cam + D * tc;
  float dmin = length(C);
  float h = (dmin - uR) / uH;
  float dens = exp(-max(h, 0.0)) * smoothstep(-0.5, 0.0, h);
  vec3 Ls = normalize(uSunRel);
  float cosS = dot(normalize(C), Ls);
  float day = smoothstep(-0.3, 0.4, cosS);
  float fwd = pow(max(dot(D, Ls), 0.0), 8.0) * smoothstep(-0.7, 0.0, cosS);
  gl_FragColor = vec4(uColor * dens * (day + 2.0 * fwd) * uIntensity, 1.0);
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
uniform vec3 uCamRel;
varying vec3 vObj;
varying vec3 vN;
varying vec3 vRel;
${GLSL_SNOISE}
void main() {
  #include <logdepthbuf_fragment>
  vec3 p = normalize(vObj);
  float t = uTime;
  float gran = snoise(p * 55.0 + vec3(0.0, t * 0.06, 0.0)) * 0.55 + snoise(p * 110.0 - vec3(t * 0.09)) * 0.3;
  float sup = snoise(p * 7.0 + vec3(t * 0.01)) * 0.6 + snoise(p * 16.0 - vec3(0.0, t * 0.015, 0.0)) * 0.3;
  float act = (1.0 - smoothstep(0.15, 0.55, abs(p.y))) * smoothstep(0.02, 0.12, abs(p.y));   // sunspot belts
  float spotN = snoise(p * 4.0 + vec3(t * 0.002, 0.0, 0.0));
  float spots = smoothstep(0.74, 0.8, spotN) * act;
  float pen = smoothstep(0.67, 0.74, spotN) * act;
  float fac = smoothstep(0.35, 0.55, spotN) * act * (1.0 - pen);
  vec3 N = normalize(vN);
  vec3 V = normalize(uCamRel - vRel);
  float mu = clamp(dot(N, V), 0.0, 1.0);
  float limb = 0.36 + 0.64 * pow(mu, 0.55);                // limb darkening
  vec3 cool = vec3(1.0, 0.42, 0.08), hot = vec3(1.0, 0.8, 0.46);
  vec3 col = mix(cool, hot, clamp(0.55 + 0.45 * gran + 0.2 * sup, 0.0, 1.0));
  col *= mix(1.0, 0.55, pen) * mix(1.0, 0.18, spots);
  col += vec3(1.0, 0.8, 0.5) * fac * 0.25 * (1.0 - mu);
  col *= limb * mix(vec3(1.0, 0.6, 0.3), vec3(1.0), pow(mu, 0.4));
  gl_FragColor = vec4(col * 1.4, 1.0);   // bright enough to bloom, dim enough to keep the granulation visible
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
  float glow = min(pow(1.0 / x, 2.4), 1.0) * edge;
  float st = snoise(vec3(cos(ang) * 2.2, sin(ang) * 2.2, uTime * 0.03)) * 0.5 + 0.5;
  float st2 = snoise(vec3(cos(ang) * 7.0, sin(ang) * 7.0, uTime * 0.05 + 3.0)) * 0.5 + 0.5;
  float rays = pow(st, 2.5) * 0.7 + pow(st2, 4.0) * 0.5;
  float streamers = rays * min(pow(1.0 / x, 1.3), 1.0) * (1.0 - smoothstep(0.25, 1.0, r));
  float halo = exp(-(x - 1.0) * 5.0);
  float far = (1.0 - smoothstep(0.02, 0.15, uDisk));      // starburst glare when seen from afar
  float spikes = pow(abs(cos(ang * 2.0)), 60.0) + pow(abs(sin(ang * 2.0)), 60.0);
  vec3 col = vec3(1.0, 0.72, 0.42) * glow * 0.75 + vec3(1.0, 0.84, 0.62) * streamers * 0.45 + vec3(1.0, 0.82, 0.55) * halo * 0.9;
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

// Asteroids & Kuiper belt objects: Kepler's equation is solved per particle on the GPU.
export const BELT_VS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 aOrbA;   // a (AU), e, inclination, node (rad)
attribute vec4 aOrbB;   // longitude of perihelion, mean longitude at the epoch, mean motion (rad/day), point size
attribute vec4 aFit;    // slow drift of the mean anomaly: coefficients of T, T², T³, T⁴ (T in centuries)
attribute vec3 aCol;
uniform float uDays;    // days since the epoch of the orbits
uniform float uScaleT;
uniform float uCompK;
uniform float uAUTrue;
uniform float uPR;
varying vec3 vCol;
void main() {
  float a = aOrbA.x, e = aOrbA.y, I = aOrbA.z, O = aOrbA.w;
  float w = aOrbB.x - O;
  float T = clamp(uDays / 36525.0, -1.27, 0.74);
  float M = mod(aOrbB.y + aOrbB.z * uDays - aOrbB.x + T * (aFit.x + T * (aFit.y + T * (aFit.z + T * aFit.w))), 6.28318530718);
  float E = M + e * sin(M);
  for (int k = 0; k < 5; k++) E -= (E - e * sin(E) - M) / (1.0 - e * cos(E));
  float xp = a * (cos(E) - e), yp = a * sqrt(1.0 - e * e) * sin(E);
  float cw = cos(w), sw = sin(w), cO = cos(O), sO = sin(O), cI = cos(I), sI = sin(I);
  float x = (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp;
  float y = (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp;
  float z = (sw * sI) * xp + (cw * sI) * yp;
  float s = exp(mix(log(uCompK / sqrt(a)), log(uAUTrue), uScaleT));
  vec4 mv = modelViewMatrix * vec4(vec3(x, z, -y) * s, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aOrbB.w * uPR;
  vCol = aCol;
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
