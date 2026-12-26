import { BAR, BULGE, DISK, REACH, WARP } from '../astro/galaxy.js';
import { DEG } from '../core/constants.js';

// ---------- The Milky Way from outside ----------
// Follows each line of sight through the galaxy, in kiloparsecs, in the axes of astro/galaxy.js. On the way it adds the
// light of the stars and takes away what the dust in front of them absorbs.
export const GALAXY_VS = /* glsl */ `
varying vec2 vAt;
void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const float = (x) => (Number.isInteger(x) ? `${x}.0` : `${x}`), // as the shader language wants it
  sin = (angle) => Math.sin(angle * DEG).toFixed(5),
  cos = (angle) => Math.cos(angle * DEG).toFixed(5);
export const GALAXY_FS = /* glsl */ `
varying vec2 vAt;
uniform sampler2D uMap;
uniform vec3 uCam, uRight, uUp, uAhead;
uniform float uOpacity, uGain, uLift;
const float REACH = ${float(REACH)}, TOP = 5.0;
const vec3 OLD = vec3(1.0, 0.80, 0.58), YOUNG = vec3(0.46, 0.68, 1.0), GAS = vec3(1.0, 0.30, 0.42);
// A thin layer seen with coarse steps: made thicker and thinner in number alike, so that nothing gets lost.
float layer(float z, float height, float blur) { float h = max(height, blur); return height / h * exp(-abs(z) / h); }
void main() {
  vec3 dir = normalize(uAhead + vAt.x * uRight + vAt.y * uUp);
  // Where the line of sight enters and leaves a flat cylinder around the galaxy.
  float a = dot(dir.xy, dir.xy), b = dot(uCam.xy, dir.xy), c = dot(uCam.xy, uCam.xy) - REACH * REACH, q = b * b - a * c;
  if (q <= 0.0) discard;
  q = sqrt(q);
  float up = abs(dir.z) < 1.0e-5 ? 1.0e-5 : dir.z;
  vec2 flatPart = vec2(-TOP - uCam.z, TOP - uCam.z) / up;
  float from = max(max((-b - q) / a, min(flatPart.x, flatPart.y)), 0.0), to = min((-b + q) / a, max(flatPart.x, flatPart.y));
  if (to <= from) discard;
  // The steps are short where the line of sight crosses the thin disk, or around the camera when that is inside it.
  float middle = clamp(-uCam.z / up, from, to), half0 = middle > from + 0.02 ? 0.5 : 0.0;
  float gather = half0 > 0.0 ? 0.9 * smoothstep(0.06, 0.35, abs(dir.z)) : 0.75;
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 light = vec3(0.0), left = vec3(1.0);
  float t0 = from;
  for (int i = 0; i < STEPS; i++) {
    float k = (float(i) + 1.0) / float(STEPS), w = k <= half0 ? (k - half0) / half0 : (k - half0) / (1.0 - half0);
    w = mix(w, w * w * w, gather);
    float t1 = middle + w * (w < 0.0 ? middle - from : to - middle), dt = max(t1 - t0, 0.0);
    vec3 p = uCam + dir * (t0 + dt * noise);
    t0 = t1;
    float R = length(p.xy);
    if (R > REACH) continue;
    float beyond = max(R - ${float(WARP.from)}, 0.0),
      z = p.z - ${float(WARP.rise)} * beyond * beyond * (p.x * ${cos(WARP.node)} - p.y * ${sin(WARP.node)}) / max(R, 0.1), blur = 0.4 * abs(dir.z) * dt;
    vec4 map = texture2D(uMap, p.xy / (2.0 * REACH) + 0.5);
    float rim = 1.0 - smoothstep(11.0, REACH, R); // no sharp edge has been found
    rim *= rim;
    // Along the bar, across it.
    vec2 s = vec2(p.x * ${sin(BAR.angle)} + p.y * ${cos(BAR.angle)}, p.x * ${cos(BAR.angle)} - p.y * ${sin(BAR.angle)});
    vec3 e = vec3(s / vec2(${float(BULGE.along)}, ${float(BULGE.across)}), z / max(${float(BULGE.height)}, blur));
    float old = ${float(DISK.thin)} * exp(-R / ${float(DISK.length)}) * layer(z, ${float(DISK.height)}, blur) * map.a * 2.0 * rim
      + ${float(DISK.thick)} * exp(-R / ${float(DISK.thickLength)}) * layer(z, ${float(DISK.thickHeight)}, blur) * rim
      + ${float(BULGE.density)} * exp(-length(e)) * ${float(BULGE.height)} / max(${float(BULGE.height)}, blur)
      + ${float(BAR.density)} * layer(z, ${float(BAR.height)}, blur) * exp(-2.0 * s.y * s.y) * (1.0 - smoothstep(${float(BAR.half - 1)}, ${float(BAR.half + 0.2)}, abs(s.x)));
    float young = 0.62 * exp(-R / 3.1) * layer(z, 0.08, blur) * rim;
    vec3 shine = OLD * old * 0.35 + YOUNG * young * map.r + GAS * young * 1.2 * map.b;
    // About one magnitude for each kiloparsec near the Sun; blue light suffers more than red.
    float dust = (0.45 + 4.5 * map.g) * exp(-(R - 8.15) / 4.5) * layer(z, 0.1, blur) * rim * smoothstep(0.0, 3.5, R);
    vec3 dim = exp(-dust * dt * vec3(0.75, 1.0, 1.32));
    light += left * shine * dt * (0.5 + 0.5 * dim);
    left *= dim;
  }
  // uLift 0: as it is. More: like a long exposure, faint parts lifted and the bright middle held back.
  float L = dot(light, vec3(0.3, 0.6, 0.1));
  gl_FragColor = vec4(light * uOpacity * uGain * pow(max(L, 1.0e-7), -uLift), 1.0);
}`;
// Points of light sprinkled over it, as dense as the map. Each of them is invented.
export const GALAXY_POINT_VS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 aCol;
uniform vec3 uNorth; // of the galaxy, in the axes of the scene
uniform vec3 uFrom; // the camera, in kiloparsecs from the Sun, in the axes of the scene
uniform float uPR, uOpacity;
varying vec3 vCol;
void main() {
  vec3 d = position - uFrom;
  float kpc = max(length(d), 1.0e-4);
  float bright = clamp(9.0 / kpc, 0.10, 0.8) * smoothstep(0.02, 0.3, kpc);
  bright *= exp(-0.8 * min(kpc, 0.15 / max(abs(dot(d, uNorth)) / kpc, 0.01))); // behind the dust of the disk
  vCol = aCol * bright * uOpacity;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(d / kpc * 5.0e6, 1.0);
  #include <logdepthbuf_vertex>
  gl_PointSize = uPR * clamp(1.0 + 6.0 / kpc, 1.1, 2.6);
}`;
