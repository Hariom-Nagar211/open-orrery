/* =====================================================================
   PIECES OF SATURN'S RINGS, CLOSE UP. Everything is in meters around the camera: x away from Saturn, y ahead, z north.
   Near pieces are meshes, farther ones round dots with the same light. How bright they are follows from the
   same measurements as the sheet in shaders.js, so that both agree where one turns into the other.
   ===================================================================== */
import { NORM, POWER, SURGE, SURGE_WITHIN } from '../astro/ringlight.js';

const number = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(x));

export const GLSL_LIGHT = /* glsl */ `
uniform vec3 uSun;          // direction to the Sun
uniform float uShine;       // how much of it Saturn leaves
uniform vec3 uIce;          // color × share of light sent back
uniform vec3 uSaturn;       // light from Saturn, which stands at -x
uniform float uAbove;       // height of the camera over the middle of the ring
uniform vec3 uLayer;        // depth of the whole ring, of what casts no shadow by itself, and the spread of heights (m)
uniform sampler2D uShadow;
uniform mat4 uToShadow[2];  // the lower half of the picture: only close by, but sharp; the upper half: farther
float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float noise(vec3 p) {
  vec3 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// Share of the ring on the side of the direction s, as seen from the height z (a bell curve).
float beyond(float z, float s) {
  float x = z * sign(s) / (uLayer.z * 1.414), t = 1.0 / (1.0 + 0.47047 * abs(x));
  float e = t * (0.3480242 + t * (-0.0958798 + t * 0.7478556)) * exp(-x * x);
  return 0.5 * (x > 0.0 ? e : 2.0 - e);
}
// Three by three pixels of the shadow picture, softly weighted
float unshaded(vec3 s, float upper) {
  vec2 size = vec2(textureSize(uShadow, 0)) * vec2(1.0, 0.5), at = s.xy * size - 1.0, f = fract(at);
  ivec2 k = ivec2(at);
  if (upper > 0.5) k.y += int(size.y);
  vec3 wx = vec3(1.0 - f.x, 1.0, f.x), wy = vec3(1.0 - f.y, 1.0, f.y);
  float open = 0.0;
  for (int y = 0; y < 3; y++)
    for (int x = 0; x < 3; x++) open += wx[x] * wy[y] * step(s.z, texelFetch(uShadow, k + ivec2(x, y), 0).r);
  return 0.25 * open;
}
float sunlight(vec3 p, float z) {
  float slant = max(abs(uSun.z), 0.003), over = beyond(z, uSun.z) / slant;
  float far = exp(-uLayer.x * over), near = exp(-uLayer.y * over);
  float open = far;
  for (int half_ = 1; half_ >= 0; half_--) {
    vec3 s = (uToShadow[half_] * vec4(p, 1.0)).xyz;
    float inside = min(min(s.x, 1.0 - s.x), min(s.y, 1.0 - s.y));
    if (inside > 0.0 && s.z < 1.0) open = mix(open, near * unshaded(s, float(half_)), smoothstep(0.0, 0.08, inside));
  }
  return open * uShine;
}
// p: place from the camera; n: which way the surface faces there
vec3 lit(vec3 p, vec3 n, float tone) {
  float z = p.z + uAbove;
  vec3 V = normalize(-p);
  float a = atan(length(cross(uSun, V)), dot(uSun, V));
  float ice = ${number(NORM)} * pow(${number(Math.PI)} - a, ${number(POWER)}) * (1.0 + ${number(SURGE)} * exp(-degrees(a) / ${number(SURGE_WITHIN)}));
  // A matt ball seen from this side would send back 2/3 of this on average; the measured ice sends back its own share.
  float ball = 0.6667 * (sin(a) + (${number(Math.PI)} - a) * cos(a)) * 0.31831;
  float k = min(0.25 * ice / max(ball, 1.0e-4), 2.2);
  float sun = max(dot(n, uSun), 0.0);
  vec3 light = vec3(0.0);
  if (sun > 0.0) light = vec3(k * sun * sunlight(p, z));
  // Saturn is wide: it lights more than half of a ball. Its light comes in slantwise, from above and below.
  float round = 0.5 - 0.5 * n.x, up = exp(-uLayer.x * beyond(z, 1.0) * 3.0), down = exp(-uLayer.x * beyond(z, -1.0) * 3.0);
  light += uSaturn * round * (up * (0.5 + 0.5 * n.z) + down * (0.5 - 0.5 * n.z));
  // Light that went from piece to piece: a rough guess, strongest where the Sun reaches.
  light += 0.13 * uShine * exp(-uLayer.x * beyond(z, uSun.z) * 2.0) * (0.6 + 0.4 * dot(n, uSun)) * min(1.0, uLayer.x * 2.0);
  return uIce * tone * light;
}`;

// ---------- Meshes ----------
export const PIECE_VS = /* glsl */ `
attribute vec4 aPlace;      // from the camera, and radius
attribute vec4 aTurn;
varying vec3 vP;
varying vec3 vN;
varying vec3 vOn;           // on the piece, in meters: small lumps are as large on big pieces as on small ones
varying vec4 vTurn;
vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  vP = aPlace.xyz + turn(aTurn, position) * aPlace.w;
  vN = turn(aTurn, normal);
  vOn = position * aPlace.w + aTurn.xyz * 50.0;
  vTurn = aTurn;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 1.0);
}`;
export const PIECE_FS = /* glsl */ `
varying vec3 vP;
varying vec3 vN;
varying vec3 vOn;
varying vec4 vTurn;
${GLSL_LIGHT}
vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  float d = length(vP), px = length(fwidth(vOn));   // meters per pixel
  vec3 slope = vec3(0.0);
  float tone = 1.0;
  // Lumps of 90, 40, 17, 8, 3 and 1.5 cm, each only while it is wider than a few pixels.
  float size = 0.9, high = 0.16;
  for (int k = 0; k < 6; k++) {
    float show = smoothstep(0.5, 0.15, px / size);
    if (show <= 0.0) break;
    vec3 q = vOn / size;
    float e = 0.08, m = noise(q);
    slope += show * high * vec3(noise(q + vec3(e, 0, 0)) - m, noise(q + vec3(0, e, 0)) - m, noise(q + vec3(0, 0, e)) - m) / e / 0.6;
    tone += show * 0.12 * (m - 0.5);
    size *= 0.44;
    high *= 0.93;
  }
  vec3 n0 = normalize(vN), g = turn(vTurn, slope), n = normalize(n0 - 2.2 * (g - n0 * dot(g, n0)));
  gl_FragColor = vec4(lit(vP, n, tone), 1.0);
}`;

// ---------- Dots ----------
// The patch and its copies: each instance is one copy.
export const DOTS_VS = /* glsl */ `
attribute vec4 aFrom;       // place in the patch and radius, one step ago
attribute vec3 aTo;         // and now
attribute vec3 aCopy;       // where the middle of this copy is, from the camera
uniform float uMix;
uniform float uPx;          // pixels per radian
uniform float uMesh;        // from this radius in pixels on, a mesh is drawn instead
uniform float uFar;         // no pieces beyond (meters)
varying vec3 vP;
varying float vR;
varying float vSeed;
void main() {
  vP = mix(aFrom.xyz, aTo, uMix) + aCopy;
  vR = aFrom.w;
  vSeed = fract(aFrom.w * 971.3 + float(gl_VertexID) * 0.618);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 1.0);
  float d = length(vP), px = vR * uPx / d;
  gl_PointSize = 2.0 * max(px, 0.6);
  // Smaller than a pixel: only as many as cover the same share of the picture.
  bool gone = px >= uMesh || vSeed > min(1.0, px * px / 0.36) * (1.0 - smoothstep(0.6 * uFar, uFar, d));
  if (gone) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
// Grains too small for the simulation: they follow their own orbits, without touching anything.
export const GRAINS_VS = /* glsl */ `
attribute vec4 aGrain;      // place in a tile and radius
attribute vec2 aPhase;      // where it is on its way up and down
attribute vec2 aTile;
uniform vec3 uEye;          // the camera in the patch
uniform vec4 uDrift;        // side of a tile, how far 1 m farther out falls behind (within a tile), sine and cosine of the time
uniform float uPx;
varying vec3 vP;
varying float vR;
varying float vSeed;
void main() {
  float L = uDrift.x;
  vR = aGrain.w;
  vSeed = aPhase.x * 0.5 + 0.5;
  float x = aGrain.x + L * (floor((uEye.x - aGrain.x) / L + 0.5) + aTile.x);
  float y = aGrain.y - x * uDrift.y - uEye.y;
  y = mod(y + 0.5 * L, L) - 0.5 * L + L * aTile.y;
  float z = aGrain.z * (aPhase.x * uDrift.w - aPhase.y * uDrift.z);
  vP = vec3(x - uEye.x, y, z - uEye.z);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 1.0);
  float d = length(vP), px = vR * uPx / d;
  gl_PointSize = 2.0 * max(px, 0.6);
  if (d < 1.2 || vSeed > min(1.0, px * px / 0.36) * smoothstep(1.4 * L, 1.1 * L, d)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
export const DOTS_FS = /* glsl */ `
varying vec3 vP;
varying float vR;
varying float vSeed;
uniform mat3 uBack;         // from the screen to the ring
uniform float uPx;
${GLSL_LIGHT}
void main() {
  vec2 u = gl_PointCoord * 2.0 - 1.0;
  float px = vR * uPx / length(vP), r2 = dot(u, u);
  if (px > 1.2) {
    // Not quite round, as far as that can be seen
    float a = atan(u.y, u.x), edge = 1.0 - 0.13 * (0.5 + 0.5 * sin(3.0 * a + vSeed * 40.0)) - 0.07 * (0.5 + 0.5 * sin(5.0 * a + vSeed * 90.0));
    if (r2 > edge * edge) discard;
    r2 /= edge * edge;
  } else r2 *= 0.45;
  vec3 n = uBack * normalize(vec3(u.x, -u.y, sqrt(max(1.0 - r2, 0.0)) + 0.05));
  if (px > 3.0) {
    vec3 q = n * 2.3 + vSeed * 60.0;
    n = normalize(n + 0.75 * (vec3(noise(q), noise(q + 17.0), noise(q + 31.0)) - 0.5));
  }
  gl_FragColor = vec4(lit(vP + n * vR, n, 1.0), 1.0);
}`;

// ---------- Shadows ----------
// Seen from the Sun, every piece is a disk through its middle. So its own bright side is never in its shadow.
export const SHADOW_VS = /* glsl */ `
attribute vec4 aFrom;
attribute vec3 aTo;
attribute vec3 aCopy;
uniform float uMix;
uniform mat4 uSunView;
uniform float uTexels;      // per meter
varying float vSeed;
void main() {
  gl_Position = uSunView * vec4(mix(aFrom.xyz, aTo, uMix) + aCopy, 1.0);
  gl_PointSize = max(1.0, 1.95 * aFrom.w * uTexels);
  vSeed = fract(aFrom.w * 971.3 + float(gl_VertexID) * 0.618);
}`;
export const SHADOW_FS = /* glsl */ `
varying float vSeed;
void main() {
  vec2 u = gl_PointCoord * 2.0 - 1.0;
  float a = atan(u.y, u.x), edge = 1.0 - 0.13 * (0.5 + 0.5 * sin(3.0 * a + vSeed * 40.0)) - 0.07 * (0.5 + 0.5 * sin(5.0 * a + vSeed * 90.0));
  if (dot(u, u) > edge * edge) discard;
  gl_FragColor = vec4(1.0);
}`;
