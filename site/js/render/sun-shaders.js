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
  for (int x = -1; x <= 1; x++)
    for (int y = -1; y <= 1; y++)
      for (int z = -1; z <= 1; z++) {
        vec3 g = vec3(float(x), float(y), float(z)), h = hash3(i + g + 71.0);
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
uniform vec4 uSpots[SPOTS];   // direction, radius
uniform vec4 uTurn[SPOTS];    // which way the group runs, and a number of its own
uniform int uSpotN;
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

  // ---- As eyes see it. Darkening toward the edge as measured, stronger in blue than in red.
  vec3 limb = 1.0 - vec3(0.5, 0.62, 0.78) * (1.0 - mu);
  float face = 1.0 + quiet * (0.34 * grain * (0.35 + 0.65 * mu) + 0.1 * meso) + 0.05 * ring;
  // Around spots and between the large cells the surface is brighter, which shows near the edge.
  float flecks = smoothstep(0.1, 0.75, busy + 0.25 * net + 0.3 * meso) * busy + 0.12 * net;
  face += quiet * flecks * (1.0 - mu) * (1.0 - mu) * 0.7;
  float gray = mix(1.0, 0.5 + 0.2 * threads, penumbra), dark = 0.05 + 0.07 * dots; // darker than measured: a screen cannot be as bright as the rest
  vec3 eyes = vec3(1.22, 1.16, 1.08) * limb * face * mix(vec3(gray), vec3(dark, dark * 0.72, dark * 0.5), umbra);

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
  x += busy * (0.26 + 0.42 * gas + 0.26 * hair + 0.16 * net);
  x *= mix(1.0, 0.66 + 0.24 * threads, penumbra);
  x = mix(x, 0.07 + 0.1 * dots, umbra);
  x += 0.07 * ring * quiet;
  x *= 0.36 + 0.64 * pow(mu, 0.6); // darker and redder toward the edge
  vec3 seen = heat(x);
  seen += vec3(0.75, 0.1, 0.01) * pow(1.0 - mu, 6.0) * (1.0 + 0.6 * gas); // the thin red rim of hydrogen

  gl_FragColor = vec4(mix(seen, eyes, uEyes) * uGlow, 1.0);
}`;
