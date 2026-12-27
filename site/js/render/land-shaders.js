// The ground under the lander of Apollo 11. East and north are in meters from the landing point.
const SHEETS_GLSL = /* glsl */ `
uniform vec4 uNearAt, uMidAt, uFarAt;     // west, north, width, height of a sheet in meters
uniform float uTile;                      // the piece that repeats is so many meters wide
vec2 onSheet(vec4 s, vec2 p) { return vec2(p.x - s.x, s.y - p.y) / s.zw; }
bool within(vec2 q) { return q.x > 0.001 && q.y > 0.001 && q.x < 0.999 && q.y < 0.999; }`;

export const LAND_VS = /* glsl */ `
${SHEETS_GLSL}
uniform highp sampler2D uNearH, uMidH, uTileH, uFarH;
uniform vec3 uEye;                        // east, up, north
uniform float uFirst, uGrow, uApart;      // radius of the first ring, growth to the last, angle between two spokes
varying vec2 vP; varying vec3 vAt;
float land(vec2 p, float wide) {
  vec2 q = onSheet(uNearAt, p), m = onSheet(uMidAt, p);
  float h;
  if (within(q)) h = textureLod(uNearH, q, log2(max(wide / 0.5, 1.0))).r;
  else if (within(m)) h = textureLod(uMidH, m, log2(max(wide / 2.0, 1.0))).r;
  else h = textureLod(uFarH, onSheet(uFarAt, p), 0.0).r + textureLod(uTileH, vec2(p.x, -p.y) / uTile, log2(max(wide / 3.0, 1.0))).r;
  return h;
}
void main() {
  float r = position.y < 0.0 ? 0.0 : uFirst * exp(position.y * uGrow);
  vec2 p = uEye.xz + r * vec2(sin(position.x), cos(position.x));
  float h = land(p, r * uApart) - dot(p, p) / 3470946.0;   // the Moon curves away
  vP = p;
  vAt = vec3(p.x - uEye.x, h - uEye.y, p.y - uEye.z);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vAt.x, vAt.y, -vAt.z, 1.0);
  gl_Position.z = 0.0;
}`;

export const LAND_FS = /* glsl */ `
${SHEETS_GLSL}
uniform sampler2D uNearS, uMidS, uTileS, uFarS, uNearL, uMidL, uTileL, uTone;   // slopes (east, north), sunlight, soil
uniform vec3 uSun, uSunLight, uFill, uSoil, uLamp, uLampLight;
uniform float uFine;                      // 1: add ground finer than the photograph
uniform vec4 uCraft;                      // the lander: 1 if it is there, its height, how strongly it blows dust, seconds
varying vec2 vP; varying vec3 vAt;
vec2 hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
// Slopes of small round craters, one at most in each cell. Invented: they are smaller than the photograph shows.
vec2 pits(vec2 p, float cell, float often) {
  vec2 g = vec2(0.0), c = floor(p / cell);
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
    vec2 at = c + vec2(float(i), float(j)), k = hash(at);
    if (hash(at + 71.7).x > often) continue;
    float r = cell * (0.12 + 0.3 * k.x * k.y);
    vec2 d = p - (at + 0.25 + 0.5 * k) * cell;
    float x = length(d) / r;
    if (x < 2.0) g += d / (length(d) + 1e-5) * (x < 1.0 ? 0.42 * x : -0.42 * (2.0 - x) * (x - 0.75) * 1.4) * (0.4 + 0.6 * k.y);
  }
  return g;
}
vec2 grain(vec2 p) {                      // slopes of a bumpy surface
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
  float a = hash(i).x, b = hash(i + vec2(1, 0)).x, c = hash(i + vec2(0, 1)).x, d = hash(i + vec2(1, 1)).x;
  return du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx);
}
float box(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float rod(vec2 p, vec2 a, vec2 b, float r) { vec2 q = p - a, l = b - a; return length(q - l * clamp(dot(q, l) / dot(l, l), 0.0, 1.0)) - r; }
// How much sunlight passes the lander on its way to this point. A plain outline, as wide and high as the real one;
// the edges are soft, because the Sun is not a point.
float past(vec3 at) {
  float far = dot(at, -uSun);
  if (far < 0.0) return 1.0;
  vec3 side = normalize(vec3(uSun.z, 0.0, -uSun.x)), top = cross(uSun, side);
  if (top.y < 0.0) top = -top;
  vec2 q = vec2(abs(dot(at, side)), dot(at, top));           // from the eyes of the crew
  float d = box(q - vec2(0.0, 0.1), vec2(1.0, 1.45)) - 0.45;   // the upper part, rounded, with its small engines and antenna
  d = min(d, box(q - vec2(1.7, 0.1), vec2(0.75, 0.12)));
  d = min(d, rod(q, vec2(0.0, 1.9), vec2(0.0, 2.6), 0.08));
  d = min(d, box(q - vec2(0.0, -2.6), vec2(1.95, 0.8)) - 0.15); // the lower part, and the bell of the engine
  d = min(d, box(q - vec2(0.0, -3.8), vec2(0.55, 0.4)) - 0.1);
  d = min(d, rod(q, vec2(2.0, -2.2), vec2(4.5, -4.7), 0.12));
  d = min(d, rod(q, vec2(2.0, -3.4), vec2(4.3, -4.5), 0.09));
  d = min(d, rod(q, vec2(4.1, -4.85), vec2(4.9, -4.85), 0.1));
  d = min(d, rod(q, vec2(0.0, -3.4), vec2(0.0, -4.8), 0.13));
  float soft = 0.05 + 0.0047 * far;
  return smoothstep(-soft, soft, d);
}
float veil(vec2 p, float h) {              // dust that runs outward along the ground, in streaks
  float r = length(p) + 0.01, a = atan(p.x, p.y), run = log(r) * 3.0 - uCraft.w * 2.6;
  float s = 0.0, w = 0.55;
  for (int i = 0; i < 3; i++) {
    float n = 9.0 * exp2(float(i));
    vec2 q = vec2(a / 6.2831853 * n * 4.0, run * (0.6 + 0.4 * float(i))), c = floor(q), f = fract(q);
    f = f * f * (3.0 - 2.0 * f);
    float k = n * 4.0;
    c.y += 100.0 * float(i);
    s += w * mix(mix(hash(vec2(mod(c.x + 0.0, k), c.y + 0.0)).x, hash(vec2(mod(c.x + 1.0, k), c.y + 0.0)).x, f.x), mix(hash(vec2(mod(c.x + 0.0, k), c.y + 1.0)).x, hash(vec2(mod(c.x + 1.0, k), c.y + 1.0)).x, f.x), f.y);
    w *= 0.55;
  }
  return smoothstep(1.0, 5.0, r) * exp(-r / (25.0 + 2.0 * h)) * smoothstep(0.15, 0.95, s);
}
void main() {
  vec2 dx = dFdx(vP), dy = dFdy(vP), q = onSheet(uNearAt, vP), g;
  vec2 m = onSheet(uMidAt, vP), flip = vec2(1.0, -1.0);
  float lit, tone = 1.0;
  if (within(q)) {
    g = textureGrad(uNearS, q, dx * flip / uNearAt.zw, dy * flip / uNearAt.zw).rg;
    lit = textureGrad(uNearL, q, dx * flip / uNearAt.zw, dy * flip / uNearAt.zw).r;
  } else if (within(m)) {
    g = textureGrad(uMidS, m, dx * flip / uMidAt.zw, dy * flip / uMidAt.zw).rg;
    lit = textureGrad(uMidL, m, dx * flip / uMidAt.zw, dy * flip / uMidAt.zw).r;
  } else {
    vec2 t = vP * flip / uTile;
    g = textureGrad(uTileS, t, dx * flip / uTile, dy * flip / uTile).rg + texture2D(uFarS, onSheet(uFarAt, vP)).rg;
    lit = textureGrad(uTileL, t, dx * flip / uTile, dy * flip / uTile).r;
  }
  if (within(m)) tone = textureGrad(uTone, m, dx * flip / uMidAt.zw, dy * flip / uMidAt.zw).r / 0.50196;
  float size = max(length(dx), length(dy));               // meters to a pixel
  if (uFine > 0.5 && size < 0.5) {
    vec2 f = 0.5 * pits(vP, 2.3, 0.3) * smoothstep(0.4, 0.1, size) + 0.05 * grain(vP * 1.7) * smoothstep(0.4, 0.1, size);
    if (size < 0.15) f += 0.45 * pits(vP + 7.3, 0.8, 0.25) * smoothstep(0.15, 0.03, size) + 0.1 * grain(vP * 6.1) * smoothstep(0.1, 0.02, size);
    if (size < 0.05) f += 0.4 * pits(vP + 3.1, 0.23, 0.25) * smoothstep(0.05, 0.01, size) + 0.16 * grain(vP * 23.0 + 5.0) * smoothstep(0.03, 0.006, size);
    if (size < 0.012) f += 0.17 * grain(vP * 90.0 + 9.0) * smoothstep(0.012, 0.002, size);
    g += f;
  }
  if (uCraft.x > 0.5) lit *= past(vAt);
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y)), e = -normalize(vAt);
  float m0 = max(dot(n, uSun), 0.0), mu = max(dot(n, e), 0.02);
  // Lunar soil sends light back the way it came: no darkening toward the edge, and a glow around your own shadow.
  float turn = acos(clamp(dot(uSun, e), -1.0, 1.0)), back = (1.0 + 0.7 / (1.0 + tan(min(turn, 3.0) * 0.5) / 0.07)) * mix(1.0, 0.45, turn / 3.14159);
  float l0 = max(dot(n, uLamp), 0.0);
  vec3 c = uSoil * tone * (uSunLight * lit * 2.0 * m0 / (m0 + mu) * back + uLampLight * 2.0 * l0 / (l0 + mu) + uFill);
  if (uCraft.z > 0.0) {
    float d = uCraft.z * veil(vAt.xz, uCraft.y);
    c = mix(c, uSoil * (uSunLight * 0.75 * back * mix(1.0, lit, 0.5) + uFill), min(0.92, 1.25 * d));
  }
  c = c / (1.0 + 0.6 * max(c.r, max(c.g, c.b)));
  gl_FragColor = vec4(c, 1.0);
}`;
