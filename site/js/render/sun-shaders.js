// The face of the Sun. Two ways to see it, mixed by uEyes:
//   0  as solar telescopes see it: the surface together with the thin layer of hot gas above it, in the colors of their pictures
//   1  as eyes would see it: the plain white surface with its grain and spots
// Cells and spots have their true size. Only their boiling is sped up: a real cell of the grain lives about eight minutes.
import { GLSL_SNOISE } from './painted.js';

// Boiling cells: x = how far inside its cell a point lies (0 on the border), y = how bright that cell is.
// Every cell grows and shrinks at its own pace, so that cells are born between the others and squeezed out again.
const GLSL_CELLS = /* glsl */ `
vec3 hash3(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
vec2 cells(vec3 p, float t) {
  vec3 i = floor(p), f = fract(p);
  float a = 9.0, b = 9.0, own = 0.0;
  // The cell the point is in comes first. Then most of the 26 around it are too far away to change anything.
  for (int x = 0; x < 3; x++)
    for (int y = 0; y < 3; y++)
      for (int z = 0; z < 3; z++) {
        vec3 g = vec3(float(x), float(y), float(z));
        g -= 3.0 * step(1.5, g); // 0, 1, -1
        vec3 least = max(abs(g + 0.5 - f) - 0.34, 0.0);
        if (dot(least, least) >= b) continue;
        vec3 h = hash3(i + g + 71.0);
        vec3 o = g + 0.5 + 0.34 * sin(t * (0.5 + 0.7 * h.zxy) + 6.2832 * h) - f;
        float d = dot(o, o) + 0.28 * (0.5 + 0.5 * sin(t * (0.6 + 0.8 * h.y) + 40.0 * h.x));
        if (d < a) {
          b = a;
          a = d;
          own = h.z;
        } else if (d < b) b = d;
      }
  return vec2(sqrt(b) - sqrt(a), own);
}`;

export const SUN_FS = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float uTime;
uniform float uGlow;
uniform float uEyes;
uniform vec3 uCamRel;
uniform sampler2D uField;     // how strong the measured field is, by longitude and latitude
uniform vec4 uSpots[SPOTS];   // direction, radius
uniform vec4 uTurn[SPOTS];    // which way the group runs, and a number of its own
uniform int uSpotN;
uniform vec4 uFlare[FLARES];   // direction, how bright just now
uniform vec3 uFlareRun[FLARES];
varying vec3 vObj;
varying vec3 vN;
varying vec3 vRel;
${GLSL_SNOISE}
${GLSL_CELLS}
// From dark red through orange and yellow to white, brighter than the screen can show at the top.
vec3 heat(float x) {
  vec3 c = mix(vec3(0.018, 0.002, 0.001), vec3(0.3, 0.022, 0.003), smoothstep(0.0, 0.25, x));
  c = mix(c, vec3(0.92, 0.15, 0.01), smoothstep(0.2, 0.48, x));
  c = mix(c, vec3(1.55, 0.52, 0.05), smoothstep(0.44, 0.74, x));
  c = mix(c, vec3(2.4, 1.45, 0.42), smoothstep(0.72, 1.0, x));
  return mix(c, vec3(4.6, 3.9, 2.6), smoothstep(0.98, 1.45, x));
}
void main() {
  #include <logdepthbuf_fragment>
  vec3 p = normalize(vObj);
  float mu = clamp(dot(normalize(vN), normalize(uCamRel - vRel)), 0.0, 1.0);
  float px = length(fwidth(vObj)); // one pixel, in solar radii: patterns finer than that are left out

  // The grain, cells about 1,300 km wide (Sun = 695,700 km), and the larger cells of about 6,000 and 32,000 km.
  float fine = 1.0 - smoothstep(0.0007, 0.0021, px), middle = 1.0 - smoothstep(0.004, 0.011, px);
  float grain = 0.0, meso = 0.0;
  if (fine > 0.0) {
    vec2 c = cells(p * 530.0, uTime * 1.1);
    grain = fine * (smoothstep(0.02, 0.4, c.x) * (0.85 + 0.45 * c.y) - 0.62);
  }
  if (middle > 0.0) {
    vec2 c = cells(p * 116.0 + 9.0, uTime * 0.4);
    meso = middle * (smoothstep(0.0, 0.6, c.x) * (0.7 + 0.6 * c.y) - 0.45);
  }
  vec3 bent = p + 0.012 * vec3(snoise(p * 17.0), snoise(p * 17.0 + 31.0), snoise(p * 17.0 + 67.0));
  vec2 large = cells(bent * 21.0 + 3.0, uTime * 0.09);
  float net = 1.0 - smoothstep(0.0, 0.34, large.x);

  // Spots. e: distance from the middle, 1 at the outer edge of the threads.
  float umbra = 0.0, penumbra = 0.0, ring = 0.0, busy = 0.0, threads = 0.0, dots = 0.0;
  for (int i = 0; i < SPOTS; i++) {
    if (i >= uSpotN) break;
    vec4 s = uSpots[i];
    vec3 away = p - s.xyz;
    float d = length(away);
    if (d > s.w * 9.0 + 0.02) continue;
    busy = max(busy, exp(-d * d / (s.w * s.w * 11.0 + 0.0009)));
    if (d > s.w * 1.9) continue;
    vec3 q = away / s.w, side = q / max(length(q), 1e-4);
    float own = uTurn[i].w, along = dot(q, uTurn[i].xyz);
    // Uneven outlines: large spots are ragged, small ones round.
    float ragged = smoothstep(0.004, 0.03, s.w);
    float e = length(q - 0.12 * along * uTurn[i].xyz) + (0.1 + 0.16 * ragged) * snoise(q * 1.3 + own * 40.0) + 0.05 * snoise(q * 3.7 + own * 17.0);
    // Threads: long and thin, pointing outward, streaming slowly.
    float r = d / s.w;
    float th = snoise(vec3(side * 15.0 + own * 9.0 + vec3(0.35 * snoise(q * 2.0)))) * 0.6 + snoise(side * 34.0 + vec3(r * 1.6 - uTime * 0.05) + own) * 0.55;
    float has = smoothstep(0.0025, 0.007, s.w); // the smallest spots are bare dark pores
    float core = mix(0.72, 0.43, has);
    float u = 1.0 - smoothstep(core - 0.05, core + 0.05, e + 0.075 * th);
    float edge = 1.0 - smoothstep(0.93, 1.0, e + 0.075 * th);
    // Bright bridges cut through the core of large ones.
    float bridge = ragged * (1.0 - smoothstep(0.0, 0.05, abs(snoise(q * 1.1 + own * 23.0) + 0.12))) * smoothstep(0.1, 0.3, e);
    u *= 1.0 - 0.75 * bridge;
    if (edge > penumbra) threads = th;
    umbra = max(umbra, u);
    penumbra = max(penumbra, edge);
    ring = max(ring, exp(-pow((e - 1.1) * 7.0, 2.0)));
    dots = max(dots, u * smoothstep(0.62, 0.95, snoise(q * 15.0 + own + vec3(uTime * 0.03))));
  }
  float quiet = 1.0 - penumbra;
  float field = texture2D(uField, vec2(atan(-p.z, p.x) / 6.28318531, 0.5 + asin(clamp(p.y, -1.0, 1.0)) / 3.14159265)).r;
  busy = max(0.75 * busy, smoothstep(0.16, 0.8, field + 0.1 * snoise(bent * 21.0)));

  // ---- As eyes see it. Darkening toward the edge as measured, stronger in blue than in red.
  vec3 limb = 1.0 - vec3(0.5, 0.62, 0.78) * (1.0 - mu);
  float face = 1.0 + quiet * (0.6 * grain * (0.35 + 0.65 * mu) + 0.14 * meso) + 0.05 * ring;
  // Around spots and between the large cells the surface is brighter, which shows near the edge.
  float flecks = smoothstep(0.1, 0.75, busy + 0.25 * net + 0.3 * meso) * busy + 0.12 * net;
  face += quiet * flecks * (1.0 - mu) * (1.0 - mu) * 0.7;
  float gray = mix(1.0, 0.5 + 0.2 * threads, penumbra), dark = 0.05 + 0.07 * dots; // darker than measured: a screen cannot be as bright as the rest
  vec3 eyes = vec3(1.22, 1.16, 1.08) * limb * face * mix(vec3(gray), vec3(dark, dark * 0.72, dark * 0.5), umbra);

  vec3 seen = vec3(0.0);
  if (uEyes < 1.0) {
    // ---- As telescopes see it: threads of gas, a bright net along the borders of the large cells, bright fields around spots.
    float t = 0.12 * uTime;
    float wide = 0.6 * snoise(p * 2.7 + 11.0) + 0.4 * snoise(p * 6.3 + t * 0.02);      // whole regions a little hotter or cooler
    vec3 w = bent * 9.0 + 0.7 * vec3(snoise(p * 7.0 + t * 0.07), snoise(p.yzx * 7.0 + 5.0), snoise(p.zxy * 7.0 - t * 0.07));
    float gas = 0.45 * snoise(w + t * 0.05) + 0.32 * snoise(w * 2.6 - t * 0.09) + 0.23 * snoise(w * 6.1 + t * 0.14);
    // Fine threads that follow the flow of the gas, in two sizes.
    float hair = 0.0, near = 1.0 - smoothstep(0.0012, 0.005, px), far = 1.0 - smoothstep(0.003, 0.012, px);
    if (far > 0.0) hair += far * (0.55 - abs(snoise(w * vec3(17.0, 9.0, 13.0) + 1.5 * gas + t * 0.2)));
    if (near > 0.0) hair += 0.45 * near * (0.5 - abs(snoise(w * vec3(41.0, 23.0, 31.0) + 2.5 * gas - t * 0.3)));
    float mesh = net * smoothstep(-0.5, 0.6, gas + 0.8 * wide);
    float x = 0.46 + 0.1 * wide + 0.2 * gas + 0.13 * mesh + 0.13 * hair + 0.13 * grain + 0.1 * meso;
    x += busy * (0.17 + 0.42 * gas + 0.28 * hair + 0.14 * net);
    x *= mix(1.0, 0.66 + 0.24 * threads, penumbra);
    x = mix(x, 0.07 + 0.1 * dots, umbra);
    x += 0.07 * ring * quiet;
    x *= 0.36 + 0.64 * pow(mu, 0.6); // darker and redder toward the edge
    seen = heat(x);
    seen += vec3(0.75, 0.1, 0.01) * pow(1.0 - mu, 6.0) * (1.0 + 0.6 * gas); // the thin red rim of hydrogen
  }

  // ---- Flares: two bright ribbons that move apart, in the light of the flash around them.
  vec3 flash = vec3(0.0);
  for (int i = 0; i < FLARES; i++) {
    float power = uFlare[i].w;
    if (power <= 0.003) continue;
    vec3 away = p - uFlare[i].xyz;
    float d = length(away);
    if (d > 0.6) continue;
    float along = dot(away, uFlareRun[i]), across = dot(away, cross(uFlare[i].xyz, uFlareRun[i]));
    along += 0.02 * snoise(p * 19.0);
    across += 0.013 * snoise(p * 26.0 + 4.0) + 0.3 * along;
    float reach = 0.035 + 0.05 * power, apart = 0.012 + 0.014 * power;
    float ribbon = exp(-pow((abs(across) - apart) / (0.0045 + 0.004 * power), 2.0)) * exp(-pow(along / reach, 4.0));
    ribbon *= 0.7 + 0.5 * snoise(p * 90.0 + vec3(uTime));
    flash += power * (vec3(7.0, 6.0, 4.6) * max(ribbon, 0.0) + vec3(1.6, 0.85, 0.32) * exp(-d * d / (0.0012 + 0.002 * power)) + vec3(0.3, 0.08, 0.015) * exp(-d * 11.0));
  }
  gl_FragColor = vec4((mix(seen, eyes, uEyes) + flash) * uGlow, 1.0);
}`;

// ---------- Loops ----------
// Each field line is a ribbon that faces the camera, with a few strands of glowing gas in it.
export const LOOP_VS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 aAlong;  // direction of the line here
attribute vec4 aLine;   // place along it 0..1, side -1 or 1, strength of the field at its foot 0..1, a number of its own
attribute vec2 aKind;   // 1 = open, length
uniform vec4 uFlare[FLARES]; // direction, how bright just now
uniform float uTime;
uniform float uPixel;   // size of a pixel at distance 1
varying vec4 vLine;
varying vec3 vLight;    // open, how thick in pixels, heat from a flare
varying float vHigh;
void main() {
  float s = aLine.x, own = aLine.w;
  vec3 at = position;
  float r = length(at), free = min(1.0, (r - 1.0) * 14.0);
  at += free * 0.0016 * vec3(sin(uTime * 0.6 + own * 40.0 + s * 5.0), sin(uTime * 0.5 + own * 70.0), cos(uTime * 0.7 + own * 90.0 + s * 4.0));
  vec4 mv = modelViewMatrix * vec4(at, 1.0);
  float R = length(modelViewMatrix[0].xyz), far = -mv.z;
  vec3 along = normalize(mat3(modelViewMatrix) * aAlong), side = normalize(cross(along, normalize(mv.xyz)));
  float wide = (0.0022 + 0.002 * aLine.z + 0.0042 * free * sin(3.1416 * s) * (1.0 - aKind.x)) * R, least = 1.1 * uPixel * far;
  float drawn = max(wide, least);
  mv.xyz += side * aLine.y * drawn;
  gl_Position = projectionMatrix * mv;
  float hot = 0.0;
  for (int i = 0; i < FLARES; i++) hot += uFlare[i].w * exp(-dot(at - uFlare[i].xyz, at - uFlare[i].xyz) * 70.0);
  vLine = aLine;
  vLight = vec3(aKind.x, wide / drawn, hot);
  vHigh = r - 1.0;
  #include <logdepthbuf_vertex>
}`;
export const LOOP_FS = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float uTime;
uniform float uFade;
varying vec4 vLine;
varying vec3 vLight;
varying float vHigh;
void main() {
  #include <logdepthbuf_fragment>
  float s = vLine.x, v = vLine.y, own = vLine.w * 60.0, open = vLight.x;
  // Three strands, wandering a little, that meet again at the feet.
  float loose = sin(3.1416 * clamp(s, 0.0, 1.0)) * (1.0 - open), glow = 0.0;
  for (int i = 0; i < 3; i++) {
    float k = float(i), mid = loose * 0.62 * sin(own + k * 2.3 + s * (2.0 + k)), d = (v - mid) * mix(3.4, 6.5, loose);
    // Gas streaming along the strand, brighter and fainter.
    float gas = 0.55 + 0.45 * sin(own * 3.0 + k * 5.0 + s * (9.0 + 4.0 * k) - uTime * (0.7 + 0.5 * fract(own + k * 0.37)));
    glow += exp(-d * d) * gas;
  }
  glow *= vLight.y * mix(1.0, 0.4, loose * (1.0 - vLight.y));
  float feet = 1.0 + 0.9 * (exp(-s * 14.0) + (1.0 - open) * exp(-(1.0 - s) * 14.0));
  float bright = mix(0.07 + 0.3 * vLine.z, 0.09 * pow(1.0 - s, 2.0), open) * feet * (0.25 + 0.75 * exp(-vHigh * 7.0)) * 0.8 + 1.1 * vLight.z;
  vec3 col = mix(vec3(1.0, 0.36, 0.07), vec3(1.0, 0.74, 0.34), clamp(vLine.z * 1.2 + vLight.z, 0.0, 1.0));
  col = mix(col, vec3(1.0, 0.95, 0.85), clamp(vLight.z * 0.8, 0.0, 1.0));
  gl_FragColor = vec4(col * glow * bright * uFade, 1.0);
}`;

// ---------- Prominences ----------
// Cool gas hanging in the field. In front of the Sun it takes light away, a dark thread; against the black sky it glows red.
export const PROMINENCE_VS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 aSheet;   // along 0..1, up 0..1, height, a number of its own
uniform float uTime;
uniform vec3 uEye;       // the camera in the Sun's frame
varying vec4 vSheet;
varying float vFront;    // 1 = the Sun's face lies behind it
varying vec3 vAt;
void main() {
  float s = aSheet.x, up = aSheet.y, own = aSheet.w;
  float arch = pow(sin(3.1416 * s), 0.45) * (0.72 + 0.28 * sin(s * 11.0 + own * 50.0));
  vec3 dir = normalize(position), at = dir * (1.0 + aSheet.z * arch * up);
  at += aSheet.z * up * 0.16 * vec3(sin(s * 17.0 + own * 9.0 + uTime * 0.11), sin(s * 13.0 + uTime * 0.09), cos(s * 15.0 + own * 5.0 - uTime * 0.1));
  vec3 ray = normalize(at - uEye);
  float near = -dot(at, ray), miss = length(at + ray * near); // how close the line of sight passes to the middle
  vFront = near > 0.0 ? 1.0 - smoothstep(0.985, 1.001, miss) : 0.0;
  vSheet = aSheet;
  vAt = at;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 1.0);
  #include <logdepthbuf_vertex>
}`;
export const PROMINENCE_FS = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float uTime;
uniform float uFade;
varying vec4 vSheet;
varying float vFront;
varying vec3 vAt;
${GLSL_SNOISE}
void main() {
  #include <logdepthbuf_fragment>
  float s = vSheet.x, up = vSheet.y, own = vSheet.w * 37.0;
  // Threads: fine, mostly upright near the feet and bending over along the top, with gas raining down in them.
  float bend = snoise(vec3(s * 5.0, up * 1.5, own + uTime * 0.02));
  float thread = snoise(vec3(s * 46.0 + bend * 5.0 + up * 4.0, up * 3.0 + uTime * 0.16, own)) * 0.6 + snoise(vec3(s * 105.0 + bend * 9.0, up * 5.0 + uTime * 0.25, own + 7.0)) * 0.4;
  float cloud = snoise(vec3(s * 7.0, up * 2.2 - uTime * 0.02, own + 3.0));
  // It stands on a few feet, with openings between them.
  float feet = 0.5 + 0.5 * sin(s * 19.0 + own + bend);
  float body = smoothstep(0.0, 0.3, up - 0.42 * feet * (1.0 - smoothstep(0.3, 0.6, up)) + 0.12) * (1.0 - smoothstep(0.6, 1.0, up + 0.22 * cloud));
  body *= smoothstep(0.0, 0.08, s) * smoothstep(0.0, 0.08, 1.0 - s);
  float gas = body * clamp(0.5 + 0.75 * thread + 0.35 * cloud, 0.0, 1.0) * uFade;
  vec3 glow = mix(vec3(0.85, 0.09, 0.015), vec3(1.45, 0.27, 0.045), clamp(gas * gas * 1.3, 0.0, 1.0)) * gas * 1.5;
  vec3 col = mix(glow, vec3(0.09, 0.01, 0.002) * gas, vFront);
  gl_FragColor = vec4(col, gas * mix(0.25, 0.72, vFront));
}`;

// ---------- Corona ----------
// A square through the Sun's middle that faces the camera. For every pixel the line of sight is followed through the thin gas
// around the Sun. How dense it is falls off with height as measured at eclipses (Baumbach 1937); where it is dense follows from
// the field: bright where lines close, dark above open ones, and long streamers above the borders between the two polarities.
export const CORONA_VS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
uniform vec3 uRight;  // the square's directions in the Sun's own frame, half its size long, in solar radii
uniform vec3 uUp;
varying vec2 vSpot;
varying vec3 vPlace;
void main() {
  vSpot = position.xy * 2.0;
  vPlace = uRight * vSpot.x + uUp * vSpot.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}`;
export const CORONA_FS = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float uTime;
uniform float uDisk;       // solar radius in units of the square's half-size
uniform float uEyes;       // 1 = only the glare that eyes see
uniform float uPearl;      // 1 = white, as at an eclipse
uniform float uExposure;   // less when the Sun fills the view
uniform float uKnown;      // 1 = the field has been worked out
uniform vec3 uEye;         // the camera in the Sun's frame, solar radii
uniform sampler2D uShape;  // by direction: strong field low down, open lines, polarity at 1.4 and at 2.5 radii
uniform sampler2D uRays;   // fine rays
uniform vec4 uBlast[BLASTS]; // clouds thrown out by flares: direction, height of the front
uniform float uForce[BLASTS];
varying vec2 vSpot;
varying vec3 vPlace;
void main() {
  #include <logdepthbuf_fragment>
  float r = length(vSpot);
  if (r > 1.0) discard;
  float x = max(r / uDisk, 1.0), ang = atan(vSpot.y, vSpot.x), rim = 1.0 - smoothstep(0.45, 1.0, r);
  vec3 col = vec3(0.0);
  float large = smoothstep(0.02, 0.15, uDisk);
  if (large > 0.0) {
    vec3 ray = normalize(vPlace - uEye), near = vPlace - ray * dot(vPlace, ray);
    if (dot(near, near) < 0.99) discard; // behind the disk
    float b = max(length(near), 1.0), top = 1.0 / uDisk, wide = acos(min(b / top, 1.0));
    near = normalize(near) * b;
    float sum = 0.0, plain = 0.0, cloud = 0.0, swing = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    for (int i = 0; i < STEPS; i++) {
      float f = wide * (2.0 * (float(i) + 0.3 + 0.4 * swing) / float(STEPS) - 1.0), c = cos(f), h = b / c;
      vec3 at = near + ray * (b * f / max(abs(f), 1e-4) * sqrt(max(1.0 / (c * c) - 1.0, 0.0)));
      vec3 dir = at / h;
      float path = b / (c * c) * 2.0 * wide / float(STEPS);
      float thin = 0.036 * pow(h, -1.5) + 1.55 * pow(h, -6.0) + 2.99 * pow(h, -16.0);
      vec2 uv = vec2(atan(-dir.z, dir.x) / 6.28318531, 0.5 + asin(clamp(dir.y, -1.0, 1.0)) / 3.14159265);
      vec4 s = textureLod(uShape, uv, 0.0);
      float ray1 = textureLod(uRays, uv + vec2(0.0004 * uTime, 0.0), 0.0).r, ray2 = textureLod(uRays, uv * vec2(3.0, 2.0) + vec2(-0.0007 * uTime, 0.3), 0.0).g;
      float sign = mix(s.b, s.a, smoothstep(1.25, 2.3, h)) * 4.0 - 2.0, narrow = mix(1.1, 0.34, smoothstep(1.1, 2.6, h));
      float streamer = exp(-sign * sign / (narrow * narrow));
      float dense = mix(0.35 + 1.5 * s.r, 1.0, smoothstep(1.02, 1.7, h)) * (1.0 - 0.75 * s.g * (1.0 - smoothstep(1.3, 2.4, h)));
      dense *= mix(1.0, 0.16 + 2.5 * streamer, smoothstep(1.03, 1.55, h));
      dense *= 0.45 + 0.75 * ray1 + 0.45 * ray2;
      // Gas on its way out, in faint waves.
      dense *= 1.0 + 0.18 * sin(h * 9.0 - uTime * 0.5 + ray1 * 20.0);
      sum += thin * mix(1.0, dense, uKnown) * path;
      plain += thin * path;
      for (int k = 0; k < BLASTS; k++) {
        if (uForce[k] <= 0.0) continue;
        // A bubble that grows as it leaves: bright front, dark hollow, bright core.
        float front = uBlast[k].w, size = 0.42 * (front - 1.0) + 0.02;
        float d = length(at - uBlast[k].xyz * (front - size)) / size;
        float shell = exp(-pow((d - 0.93 + 0.12 * (ray2 - 0.5)) * 9.0, 2.0)) + 0.8 * exp(-pow((d - 0.25) * 5.0, 2.0)) * ray1;
        cloud += uForce[k] * shell * path / size * (0.4 + ray1) / (front * front);
      }
    }
    // The real corona fades a thousandfold over a few radii. Here the steps are made smaller, as in pictures of eclipses.
    float light = pow(sum * 0.16, 0.68) * uExposure, out1 = smoothstep(1.02, 1.3, x), out2 = smoothstep(1.3, 2.4, x);
    vec3 warm = mix(mix(vec3(1.25, 0.42, 0.1), vec3(1.1, 0.66, 0.34), out1), vec3(0.7, 0.72, 0.86), out2);
    col = light * mix(warm, vec3(0.93, 0.96, 1.0), uPearl) * (1.0 - smoothstep(0.55, 1.0, r)) * (1.0 - uEyes) * large;
    col += min(cloud, 2.5) * 0.9 * mix(vec3(1.0, 0.62, 0.36), vec3(1.0), uPearl) * rim * (1.0 - uEyes);
    // To eyes there is only glare.
    col += uEyes * large * vec3(1.0, 0.95, 0.86) * (0.4 * exp(-(x - 1.0) * 6.0) + 0.3 * pow(x, -3.0)) * rim;
  }
  // From far away, a brilliant star.
  float spikes = pow(abs(cos(ang * 2.0)), 60.0) + pow(abs(sin(ang * 2.0)), 60.0);
  col += (1.0 - large) * vec3(1.0, 0.9, 0.75) * (exp(-r * 9.0) * 1.2 + spikes * exp(-r * 4.0) * 0.35 + 0.42 * pow(1.0 / x, 3.2) * rim);
  gl_FragColor = vec4(col, 1.0);
}`;

// ---------- Eruption ----------
// A rope of gas torn loose by a strong flare: an arch that rises and stretches until it dissolves.
export const ROPE_VS = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
uniform vec3 uFrom;   // where the flare is, a direction
uniform vec3 uRun;    // along the group of spots
uniform float uHigh;  // height of the arch, solar radii
uniform float uTime;
uniform float uPixel;
varying vec2 vRope;
void main() {
  float s = position.x, a = 3.14159265 * s, wide = 0.05 + 0.42 * uHigh;
  vec3 side = cross(uFrom, uRun);
  vec3 at = uFrom * (0.99 + uHigh * pow(sin(a), 0.8)) - uRun * cos(a) * wide * (0.55 + 0.45 * sin(a));
  at += side * uHigh * 0.18 * sin(a * 2.0 + uTime * 0.4);
  at += uHigh * 0.05 * sin(a) * vec3(sin(s * 21.0 + uTime), sin(s * 17.0 + 2.0 - uTime * 0.8), cos(s * 19.0 + uTime * 0.7));
  float e = 0.01, b = 3.14159265 * (s + e);
  vec3 ahead = uFrom * (0.99 + uHigh * pow(max(sin(b), 0.0), 0.8)) - uRun * cos(b) * wide * (0.55 + 0.45 * sin(b));
  vec4 mv = modelViewMatrix * vec4(at, 1.0);
  float R = length(modelViewMatrix[0].xyz);
  vec3 along = normalize(mat3(modelViewMatrix) * (ahead - at)), across = normalize(cross(along, normalize(mv.xyz)));
  mv.xyz += across * position.y * max((0.006 + 0.055 * uHigh * sin(a)) * R, 1.5 * uPixel * -mv.z);
  vRope = vec2(s, position.y);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`;
export const ROPE_FS = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float uTime;
uniform float uHigh;
uniform float uBright;
varying vec2 vRope;
${GLSL_SNOISE}
void main() {
  #include <logdepthbuf_fragment>
  float s = vRope.x, v = vRope.y;
  // Threads wound around each other.
  float turn = s * 9.0 + 0.6 * uTime, gas = 0.0;
  for (int i = 0; i < 3; i++) {
    float d = (v - 0.55 * sin(turn + float(i) * 2.094)) * 3.6;
    gas += exp(-d * d);
  }
  gas *= 0.55 + 0.6 * snoise(vec3(s * 14.0 - uTime * 0.25, v * 1.6, uTime * 0.12)) + 0.35 * snoise(vec3(s * 40.0, v * 3.0, 3.0 + uTime * 0.2));
  gas = max(gas, 0.0) * (1.0 - v * v);
  vec3 col = mix(vec3(1.0, 0.16, 0.03), vec3(2.0, 1.0, 0.4), clamp(gas * 0.8, 0.0, 1.0));
  gl_FragColor = vec4(col * gas * uBright, 1.0);
}`;
