// ---------- The web of galaxies ----------
// Each point is one measured galaxy or quasar. Positions in Mpc from home, in the axes of the scene. Everything is drawn
// on the sky around the camera: at such distances only directions matter, and small numbers stay exact.
export const WEB_VS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aSize; // radius in kiloparsecs
uniform vec3 uCam; // Mpc from home
uniform vec3 uColor;
uniform float uPR, uOpacity, uPixels; // uPixels: size of one radian on the screen
uniform float uReach; // Mpc: how far away such a point still stands out
varying vec3 vCol;
varying float vSize;
void main() {
  vec3 d = position - uCam;
  float mpc = max(length(d), 1.0e-6);
  float size = 0.0035 * aSize / mpc * uPixels; // twice the measured radius to each side, where the light fades out
  float seen = clamp(pow(uReach / mpc, 0.8), 0.0, 1.0);
  vCol = uColor * uOpacity * seen * smoothstep(0.02, 0.2, mpc);
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * (d / mpc * 5.0e6), 1.0);
  #include <logdepthbuf_vertex>
  vSize = clamp(size, 1.3 + 0.9 * seen, 40.0);
  gl_PointSize = uPR * vSize;
}`;

// A small bright middle in a faint cloud, as most galaxies look from far away.
export const WEB_FS = /* glsl */ `
#include <logdepthbuf_pars_fragment>
varying vec3 vCol;
varying float vSize;
void main() {
  #include <logdepthbuf_fragment>
  float r = length(gl_PointCoord - 0.5) * 2.0;
  if (r > 1.0) discard;
  float point = 1.0 - smoothstep(0.3, 1.0, r), cloud = (exp(-5.0 * r) * 1.5 + 0.12) * (1.0 - r);
  gl_FragColor = vec4(vCol * mix(point, cloud, smoothstep(3.0, 7.0, vSize)), 1.0);
}`;

// ---------- The galaxies next door ----------
// A square facing the camera for each of them, in which the line of sight is followed through its disk.
export const NEAR_GALAXY_VS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 aPlace, aNormal, aAlong; // Mpc from home, unit vectors, all in the axes of the scene
attribute vec3 aTint;
attribute vec4 aKind; // radius in Mpc, type (-6 to 10), brightness of its surface, a number of its own
uniform vec3 uCam;
uniform float uPixels, uOpacity;
varying vec3 vAt, vRay, vTint;
varying vec4 vKind;
varying float vPx, vShow;
const float REACH = 1.35;
void main() {
  vec3 d = aPlace - uCam;
  float mpc = max(length(d), 1.0e-6), r = aKind.x;
  vec3 ahead = d / mpc, right = normalize(cross(ahead, abs(ahead.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), up = cross(right, ahead);
  vPx = r / mpc * uPixels; // its radius on the screen
  float grow = max(1.0, 2.2 / vPx); // never smaller than a point of light
  vec3 at = (right * position.x + up * position.y) * REACH; // on the plane through its middle, in radii
  vec3 dir = ahead + at * grow * r / mpc;
  mat3 own = mat3(aAlong, cross(aNormal, aAlong), aNormal);
  vAt = at * own;
  vRay = (at + d / r) * own;
  vTint = aTint;
  vKind = aKind;
  vShow = uOpacity * smoothstep(1.0, 2.5, mpc / r) / mix(1.0, grow, 0.75);
  gl_Position = vShow <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * vec4(mat3(viewMatrix) * (dir * 5.0e6), 1.0);
  #include <logdepthbuf_vertex>
}`;
export const NEAR_GALAXY_FS = /* glsl */ `
#include <common>
varying vec3 vAt, vRay, vTint;
varying vec4 vKind;
varying float vPx, vShow;
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec2 k = vec2(127.1, 311.7);
  #define H(v) fract(sin(dot(v, k)) * 43758.5453)
  return mix(mix(H(i), H(i + vec2(1, 0)), f.x), mix(H(i + vec2(0, 1)), H(i + vec2(1, 1)), f.x), f.y);
}
float clouds(vec2 p) { return 0.55 * noise(p) + 0.3 * noise(p * 2.3 + 7.0) + 0.15 * noise(p * 5.1 + 3.0); }
void main() {
  vec3 dir = normalize(vRay);
  float type = vKind.y, own = vKind.w, b = length(cross(vAt, dir));
  float edge = 1.0 - smoothstep(0.7, 1.3, b);
  if (edge <= 0.0) discard;
  float detail = smoothstep(6.0, 40.0, vPx), close = smoothstep(80.0, 300.0, vPx); // too small for its arms: keep the average
  vec3 light = vec3(0.0);
  float isDisk = smoothstep(-4.5, -2.5, type), round = 1.0 - isDisk;
  // The old stars around the middle: a flattened ball, large in early types and small in late ones.
  float flat_ = mix(0.55, 0.8, round), size = mix(mix(0.11, 0.035, smoothstep(0.0, 7.0, type)), 0.17, round);
  vec3 squash = vec3(1.0, 1.0, 1.0 / flat_), a = vAt * squash, v = normalize(dir * squash);
  float ball = length(cross(a, v)), bulge = mix(mix(1.5, 0.35, smoothstep(0.0, 7.0, type)), 2.4, round) * exp(-pow(ball / size, 0.62) * mix(1.25, 2.1, round)) * step(type, 8.5);
  // The disk.
  float up = abs(dir.z) < 1.0e-4 ? 1.0e-4 : dir.z, dusty = 0.0, cross_ = -vAt.z / up;
  if (isDisk > 0.0) {
    float far = sqrt(max(1.69 - b * b, 0.0)), middle = -dot(vAt, dir), slab = 0.12 / abs(up);
    float from = max(middle - far, cross_ - slab), to = min(middle + far, cross_ + slab), dt = max(to - from, 0.0) / float(STEPS);
    float wind = 1.0 / tan(radians(mix(9.0, 24.0, clamp(type / 8.0, 0.0, 1.0)))), blur = 0.5 * abs(up) * dt;
    float strong = detail * smoothstep(0.0, 2.0, type) * (1.0 - 0.75 * smoothstep(8.0, 9.5, type)), wild = smoothstep(7.0, 9.5, type);
    float left = 1.0, shake = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    for (int i = 0; i < STEPS; i++) {
      vec3 p = vAt + dir * (from + (float(i) + shake) * dt);
      float R = length(p.xy);
      if (R > 1.3) continue;
      vec2 q = p.xy + 0.05 * (vec2(noise(p.xy * 5.0 + own), noise(p.xy * 5.0 - own)) - 0.5);
      float turn = atan(q.y, q.x) - log(max(length(q), 0.02)) * wind + own;
      float arm = pow(0.5 + 0.5 * cos(2.0 * turn), 2.0) + 0.35 * pow(0.5 + 0.5 * cos(3.0 * turn + 1.7 * own), 3.0);
      float lumps = clouds(q * 9.0 + own * 3.0), fine = mix(0.5, clouds(q * 42.0 - own), close);
      float height = 0.022, h = max(height, blur), layer = height / h * exp(-abs(p.z) / h);
      float shine = exp(-R / 0.27) * layer * (1.0 - smoothstep(0.85, 1.3, R));
      float young = mix(0.55, arm * (0.25 + 1.1 * lumps + 1.6 * fine * fine), strong) * mix(1.0, 0.3 + 2.2 * lumps * lumps, wild * detail);
      float lane = smoothstep(-0.5, 1.0, type) * (1.0 - 0.7 * wild) * exp(-R / 0.5) * layer * mix(0.7, 0.25 + 1.6 * pow(0.5 + 0.5 * cos(2.0 * turn - 0.9), 3.0) * (0.2 + 0.8 * lumps + 1.4 * fine * fine), strong);
      float dim = exp(-26.0 * lane * dt);
      light += left * dt * shine * (vTint * vec3(1.0, 0.9, 0.78) * 9.0 + mix(vTint, vec3(0.55, 0.75, 1.0), 0.6) * 16.0 * young * smoothstep(-1.0, 3.0, type));
      left *= dim;
    }
    dusty = 1.0 - left;
  }
  // The part of the middle that lies behind the dust of the disk.
  float behind = smoothstep(-0.1, 0.1, -dot(vAt, dir) - cross_);
  light += bulge * mix(vec3(1.0, 0.84, 0.64), vTint, 0.4) * (1.0 - behind * dusty * 0.9);
  // Like a long exposure: faint parts lifted, the bright middle held back.
  float L = dot(light, vec3(0.3, 0.6, 0.1));
  gl_FragColor = vec4(light * pow(max(L, 1.0e-6), -0.3) * 0.42 * vKind.z * edge * vShow, 1.0);
}`;

// ---------- The oldest light ----------
// A ball around home, as large as the part of the universe that can be seen, with the map of that light on it. Lengths in
// radii of the ball, in the axes of the scene.
export const EDGE_VS = /* glsl */ `
varying vec2 vAt;
void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
export const EDGE_FS = /* glsl */ `
varying vec2 vAt;
uniform sampler2D uMap;
uniform vec3 uCam, uRight, uUp, uAhead;
uniform float uOpacity;
vec3 light(vec3 p) {
  float lon = atan(-p.z, p.x) / 6.2831853, lat = asin(clamp(p.y, -1.0, 1.0)) / 3.14159265; // ecliptic, see eclToThree
  float t = clamp((textureLod(uMap, vec2(fract(lon), 0.5 + lat), 0.0).r - 0.5) * 3.4, -1.0, 1.0);
  // Colder is blue, warmer is orange. The colors are chosen; in truth all of it glows alike, in microwaves.
  vec3 middle = vec3(0.10, 0.075, 0.13);
  return t < 0.0 ? mix(middle, vec3(0.06, 0.15, 0.42), pow(-t, 0.9)) : mix(middle, vec3(0.72, 0.36, 0.16), pow(t, 1.1));
}
void main() {
  vec3 dir = normalize(uAhead + vAt.x * uRight + vAt.y * uUp);
  float b = dot(uCam, dir), q = b * b - dot(uCam, uCam) + 1.0;
  float soft = clamp(q / max(fwidth(q), 1.0e-6), 0.0, 1.0);
  if (q <= 0.0) discard;
  float s = sqrt(q), near = -b - s, far = -b + s;
  if (far <= 0.0) discard;
  vec3 c = light(uCam + dir * far) * 0.24;
  if (near > 0.0) c = c * 0.8 + light(uCam + dir * near) * (0.07 + 0.4 * pow(1.0 - s, 3.0));
  gl_FragColor = vec4(c * soft * uOpacity, 1.0);
}`;
