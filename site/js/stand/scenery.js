/* =====================================================================
   THE GROUND AND SKY AROUND A STOP on the Moon or Mars
   Everything lies on a dome that moves with the eye. The ground is drawn after the sky, from far to near, so that
   nearer land covers what is behind it. Directions here are east, up, north (z on the graphics card points south).
   ===================================================================== */
import * as THREE from 'three';
import { AROUND, OUT, readGround, ringRadius, skyline, skylineAt } from '../astro/rings.js';
import { DEG, clamp } from '../core/constants.js';
import { loadGround, loadJSON } from '../core/files.js';
import { byId } from '../core/state.js';
import { starPoints } from '../ground/scenery.js';
import { SAVE_MEMORY } from '../render/maps.js';
import { renderer } from '../render/renderer.js';
import { GROUND_VS, STAND_GROUND_FS, STAND_SHADOW_FS, STAND_SKY_FS, STAND_VS } from '../render/shaders.js';
import { sky } from '../scene/stars.js';

const FULL = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const half = THREE.DataUtils.toHalfFloat;
export function table(data, w, h, format, wrap = false) {
  const t = new THREE.DataTexture(data, w, h, format, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  if (wrap) t.wrapS = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}
// The land as a net of triangles, far to near. Phones take every second line both ways.
function net(heights, eye) {
  const by = SAVE_MEMORY ? 2 : 1,
    W = AROUND / by,
    H = Math.floor((OUT - 1) / by) + 1,
    N = (W + 1) * H, // and one more for each direction, right under the eye
    at = new Float32Array(3 * (N + W)),
    uv = new Float32Array(2 * (N + W)),
    index = new Uint32Array(6 * W * (H - 1) + 3 * W);
  for (let j = 0, k = 0; j < H; j++)
    for (let i = 0; i <= W; i++, k++) {
      const r = j * by,
        a = (i * by) % AROUND,
        d = ringRadius(r),
        az = (a / AROUND) * 2 * Math.PI;
      at.set([d * Math.sin(az), heights[r * AROUND + a] - eye, -d * Math.cos(az)], 3 * k);
      uv.set([(i * by) / AROUND, r / (OUT - 1)], 2 * k);
    }
  let k = 0;
  for (let j = H - 2; j >= 0; j--)
    for (let i = 0; i < W; i++) {
      const a = j * (W + 1) + i,
        b = a + W + 1;
      index.set([b, b + 1, a, a, b + 1, a + 1], k);
      k += 6;
    }
  let foot = 0;
  for (let a = 0; a < AROUND; a++) foot += heights[a] / AROUND;
  for (let i = 0; i < W; i++) {
    at.set([0, foot - eye, 0], 3 * (N + i));
    uv.set([(i + 0.5) / W, 0], 2 * (N + i));
    index.set([i, i + 1, N + i], k);
    k += 3;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}
// How steeply the ground rises toward the east and the north.
function slopes(h) {
  const out = new Uint16Array(2 * AROUND * OUT);
  for (let r = 0; r < OUT; r++) {
    const r0 = Math.max(0, r - 1),
      r1 = Math.min(OUT - 1, r + 1),
      run = ringRadius(r1) - ringRadius(r0),
      round = (8 * Math.PI * ringRadius(r)) / AROUND;
    for (let a = 0; a < AROUND; a++) {
      const i = r * AROUND + a,
        rise = (h[r1 * AROUND + a] - h[r0 * AROUND + a]) / run,
        side = (h[r * AROUND + ((a + 2) % AROUND)] - h[r * AROUND + ((a + AROUND - 2) % AROUND)]) / round,
        s = Math.sin((a / AROUND) * 2 * Math.PI),
        c = Math.cos((a / AROUND) * 2 * Math.PI);
      out[2 * i] = half(rise * s + side * c);
      out[2 * i + 1] = half(rise * c - side * s);
    }
  }
  return out;
}

let marsLight = null; // the table of the Martian sky, once it is needed
async function readMarsSky() {
  const t = await loadJSON('mars-sky.json'),
    phase = new Uint16Array(4 * t.phase[0].length);
  t.phase[0].forEach((_, i) => {
    for (const c of [0, 1, 2]) phase[4 * i + c] = half(Math.min(60000, t.phase[c][i]));
  });
  const n = t.ups * t.sides;
  return { ...t, n, angles: table(phase, t.phase[0].length, 1, THREE.RGBAFormat) };
}
// The light of the sky for a height of the Sun, between the two nearest in the table.
function skyFor(t, alt, key, out) {
  const { suns, n } = t,
    a = clamp(alt, suns[0], suns.at(-1));
  let k = 1;
  while (suns[k] < a) k++;
  const u = (a - suns[k - 1]) / (suns[k] - suns[k - 1]),
    dark = alt < suns[0] ? Math.exp(alt - suns[0]) : 1;
  for (let i = 0; i < n; i++)
    for (const c of [0, 1, 2]) {
      const p = t[key][c][(k - 1) * n + i] + 1e-9,
        q = t[key][c][k * n + i] + 1e-9;
      out[3 * i + c] = p * (q / p) ** u * dark;
    }
  return out;
}

// The stars, and the planets seen from this world.
export function nightSky(stop, root) {
  const up = { value: new THREE.Vector3(0, 1, 0) },
    stars = starPoints(sky.userData.stars.geometry, 0, up);
  stars.renderOrder = -9;
  const wander = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']
      .filter((id) => id !== stop.world && !(stop.world === 'moon' && id === 'earth'))
      .map((id) => byId[id]),
    pg = new THREE.BufferGeometry(),
    tint = wander.flatMap((b) => new THREE.Color(b.color).lerp(new THREE.Color(1, 1, 1), 0.45).toArray());
  pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * wander.length), 3));
  pg.setAttribute('aMag', new THREE.BufferAttribute(new Float32Array(wander.length), 1));
  pg.setAttribute('aTint', new THREE.Float32BufferAttribute(tint, 3));
  const planets = starPoints(pg, 0, up);
  planets.renderOrder = 5;
  root.add(stars, planets);
  return { stars, planets, wander };
}

export async function buildStand(stop) {
  const mars = stop.world === 'mars',
    [{ heights: packed, picture }] = await Promise.all([
      loadGround(stop.id),
      mars && !marsLight ? readMarsSky().then((t) => (marsLight = t)) : null,
    ]),
    [heights, image] = await Promise.all([readGround(packed), createImageBitmap(picture)]);
  const line = skyline(heights, stop.eye);
  let top = 0;
  for (const h of heights) if (h > top) top = h;
  const ratio = new Uint16Array(AROUND * OUT);
  for (let i = 0; i < ratio.length; i++) ratio[i] = half(heights[i] / ringRadius(Math.floor(i / AROUND)));
  const high = table(ratio, AROUND, OUT, THREE.RedFormat, true),
    steep = table(slopes(heights), AROUND, OUT, THREE.RGFormat, true),
    tone = new THREE.Texture(image);
  tone.flipY = false;
  tone.wrapS = THREE.RepeatWrapping;
  tone.minFilter = THREE.LinearMipmapLinearFilter;
  tone.anisotropy = 8;
  tone.needsUpdate = true;

  const small = SAVE_MEMORY ? 2 : 1,
    lit = new THREE.WebGLRenderTarget(AROUND / small, OUT / small, { depthBuffer: false, wrapS: THREE.RepeatWrapping }),
    sun = { value: new THREE.Vector3(0, 1, 0) };
  const shade = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      vertexShader: FULL,
      fragmentShader: STAND_SHADOW_FS,
      depthTest: false,
      depthWrite: false,
      uniforms: { uHeights: { value: high }, uSun: sun, uWide: { value: 0.0047 }, uTop: { value: top } },
    }),
  );
  shade.frustumCulled = false;
  const shadeScene = new THREE.Scene(),
    shadeCam = new THREE.Camera();
  shadeScene.add(shade);

  const root = new THREE.Group(),
    land = new THREE.Group(), // turned so that x is east, y up, z south
    over = { depthTest: false, depthWrite: false, transparent: true, toneMapped: false };
  root.add(land);
  const n = mars ? marsLight.n : 0,
    side = mars ? marsLight.sides : 0,
    sheets = mars && ['once', 'more'].map(() => table(new Uint16Array(4 * n), side, side, THREE.RGBAFormat)),
    skyUniforms = mars && {
      uOnce: { value: sheets[0] },
      uMore: { value: sheets[1] },
      uPhase: { value: marsLight.angles },
      uSkyGain: { value: 1 },
    };
  let air = null;
  if (mars) {
    air = new THREE.Mesh(
      new THREE.SphereGeometry(100, 48, 32),
      new THREE.ShaderMaterial({
        ...over,
        side: THREE.BackSide,
        vertexShader: GROUND_VS,
        fragmentShader: STAND_SKY_FS,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.SrcAlphaFactor, // what is behind shows through as far as the dust lets it
        uniforms: { ...skyUniforms, uSun: sun, uDepth: { value: marsLight.depth[1] }, uWide: { value: 0.003 } },
      }),
    );
    air.renderOrder = 30;
    air.frustumCulled = false;
    land.add(air);
  }
  const ground = new THREE.Mesh(
    net(heights, stop.eye),
    new THREE.ShaderMaterial({
      ...over,
      side: THREE.DoubleSide,
      defines: mars ? { MARS: 1 } : {},
      vertexShader: STAND_VS,
      fragmentShader: STAND_GROUND_FS,
      blending: THREE.NoBlending,
      uniforms: {
        ...(skyUniforms || {}),
        uSun: sun,
        uSlopes: { value: steep },
        uLit: { value: lit.texture },
        uTone: { value: tone },
        uSunLight: { value: new THREE.Color() },
        uFill: { value: new THREE.Color() },
        uSoil: { value: mars ? new THREE.Color(0.24, 0.13, 0.07) : new THREE.Color(0.125, 0.115, 0.1) },
        uLamp: { value: new THREE.Vector3(0, 1, 0) },
        uLampLight: { value: new THREE.Color() },
        uDust: { value: mars ? marsLight.depth[1] / 11100 : 0 },
      },
    }),
  );
  ground.renderOrder = 40;
  ground.frustumCulled = false;
  land.add(ground);
  const { stars, planets, wander } = nightSky(stop, root);

  let shadeFor = null,
    skyAlt = 99,
    now = null;
  const values = new Float32Array(3 * n);
  return {
    stop,
    root,
    stars,
    planets,
    wander,
    skyline: line,
    behind: (alt, az) => alt < skylineAt(line, az),
    // north, east and up are directions in the scene; s is the Sun in east, up, north.
    turn(north, east, up) {
      land.matrixAutoUpdate = false;
      land.matrix.makeBasis(east, up, north.clone().negate());
    },
    light({ s, alt, wide, share, lamp, lampLight, dim }) {
      sun.value.copy(s);
      const g = ground.material.uniforms;
      if (!shadeFor || shadeFor.angleTo(s) > 0.05 * DEG) {
        shadeFor = s.clone();
        shade.material.uniforms.uWide.value = wide;
        const was = renderer.getRenderTarget();
        renderer.setRenderTarget(lit);
        renderer.render(shadeScene, shadeCam);
        renderer.setRenderTarget(was);
      }
      if (!mars) {
        // Light from the Sun; during an eclipse only the red ring of Earth's air is left. The eye gets used to the dark.
        const open = 1 - share;
        g.uSunLight.value.setRGB(open + 0.02, open + 0.006, open + 0.0025).multiplyScalar(2.6);
        g.uFill.value.setScalar(alt > -1 ? 0.03 * open + 0.004 : 0.05);
        g.uLamp.value.copy(lamp);
        g.uLampLight.value.setRGB(0.8, 0.92, 1.15).multiplyScalar(alt > -1 ? 0 : lampLight * 0.9);
        return;
      }
      if (Math.abs(alt - skyAlt) > 0.01) {
        skyAlt = alt;
        const sum = [0, 0, 0]; // light from the whole sky
        ['once', 'more'].forEach((key, q) => {
          skyFor(marsLight, alt, key, values);
          const { data } = sheets[q].image;
          for (let i = 0; i < n; i++) {
            const e = Math.floor(i / side) / (side - 1),
              z = (i % side) / (side - 1),
              el = e * e * 90 * DEG,
              // One direction of the sky, and how much of it falls on level ground.
              m = Math.cos(el) * Math.cos(z * z * Math.PI) * Math.cos(alt * DEG) + Math.sin(el) * Math.sin(alt * DEG),
              turn = Math.max(10, Math.round((Math.acos(clamp(m, -1, 1)) / Math.PI) * 360)), // the peak at the Sun is far narrower than a step
              weight = (4 * Math.PI ** 2 * e * z * Math.cos(el) * Math.sin(el)) / (side - 1) ** 2;
            for (const c of [0, 1, 2]) {
              const v = values[3 * i + c];
              data[4 * i + c] = half(v * 1000);
              sum[c] += v * weight * (q ? 1 : marsLight.phase[c][turn]);
            }
          }
          sheets[q].needsUpdate = true;
        });
        const x = 1 / (Math.sin(Math.max(alt, 0) * DEG) + 0.50572 * Math.max(alt + 6.07995, 0.5) ** -1.6364),
          direct = marsLight.depth.map((d) => Math.exp(-d * Math.min(x, 24))),
          all = sum[1] + direct[1] * Math.max(0, Math.sin(alt * DEG)),
          gain = 4.1 / (all + 0.012) ** 0.25; // eyes adapt, but not fully
        now = {
          sky: (gain * Math.PI) / 1000,
          sun: direct.map((d) => (alt > -1.2 ? d * gain : 0)),
          fill: sum.map((v) => v * gain + 0.02),
        };
      }
      const k = dim * (1 - share);
      air.material.uniforms.uWide.value = wide;
      g.uSkyGain.value = air.material.uniforms.uSkyGain.value = now.sky * k;
      g.uSunLight.value.setRGB(...now.sun).multiplyScalar(k);
      g.uFill.value.setRGB(...now.fill).multiplyScalar(k);
    },
    dispose() {
      for (const o of [ground, air, shade, stars, planets]) {
        if (!o) continue;
        if (o !== stars) o.geometry.dispose();
        o.material.dispose();
      }
      for (const t of [high, steep, tone, lit, ...(sheets || [])]) t.dispose();
      image.close();
      root.removeFromParent();
    },
  };
}
